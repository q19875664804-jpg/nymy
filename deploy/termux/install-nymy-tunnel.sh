#!/data/data/com.termux/files/usr/bin/bash
# nymy Termux + Cloudflare Tunnel 一键部署（自检重试版）
# 服务器跑在本机 Termux，cloudflared 把域名转到本地 8787。
# 2D 共享世界版：直接运行 Cloudflare 部署的 Worker 构建产物（scripts/termux-2d-server.mjs 垫片），
# 存档为 $DATA_DIR 下 SQLite 文件；玩家不在时 alarm 离线 tick 继续推进世界。
#
# 自检原则（2026-12-30 加入，针对当晚三次假报完成）：
#   1. 优先复用本机已有凭据的隧道，绝不每次新建；DNS 指向哪条隧道就跑哪条。
#   2. route dns 必须 --overwrite-dns，并用 DoH 回读校验 CNAME 指向当前隧道；
#      对不上且 DNS 指向的隧道本机有凭据 -> 自动改 config 采用 DNS 那条。
#   3. 本地健康 + 公网健康都 200 才算部署完成；不通自动轮换
#      协议(http2/quic) x 边缘IP组/默认发现，循环重试到上限，进度全程打印。
#   4. git 拉代码带重试；失败明确报告卡在哪一步，绝不假报完成。
set -u

HOSTNAME_FQDN="${NYMY_HOSTNAME:-nymy.fuyongjian.ccwu.cc}"
TUNNEL_NAME="${NYMY_TUNNEL_NAME:-nymy-termux}"
BRANCH="${NYMY_BRANCH:-muse-termux-2d-20261230}"
REPO_URL="https://github.com/q19875664804-jpg/nymy.git"
APP_DIR="$HOME/nymy-server"
DATA_DIR="$HOME/nymy-data"
PORT="${NYMY_PORT:-8787}"
CF_DIR="$HOME/.cloudflared"

log() { echo "[$(date +%H:%M:%S)] $*"; }
die() { echo "" >&2; echo "❌ 部署未完成：$*" >&2; exit 1; }

# ---------- 通用重试 ----------
retry() { # retry <次数> <间隔秒> <说明> <命令...>
  local tries="$1" wait_s="$2" what="$3"; shift 3
  local i
  for i in $(seq 1 "$tries"); do
    if "$@"; then return 0; fi
    log "    $what 失败（第 $i/$tries 次），${wait_s}s 后重试…"
    sleep "$wait_s"
  done
  return 1
}

echo "==> [1/6] 检查依赖 (nodejs git cloudflared curl)"
# 快速路径: 依赖齐全直接跳过 pkg（pkg 每次都要查源，慢且无意义）
if command -v node >/dev/null && command -v git >/dev/null && command -v cloudflared >/dev/null && command -v curl >/dev/null; then
  log "    依赖已齐全，跳过 pkg install"
else
  retry 3 5 "pkg install" pkg install -y nodejs git cloudflared curl \
    || die "依赖安装失败（pkg 源连不上？检查网络后重跑本脚本）"
fi

echo "==> [2/6] 拉取代码 ($BRANCH，带重试)"
mkdir -p "$DATA_DIR"
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR" || die "进不去 $APP_DIR"
  # 快速路径: 更新命令刚 fetch+reset 过（FETCH_HEAD 10 分钟内且 HEAD 已对齐）就不重复拉
  FETCH_AGE=99999
  [ -f .git/FETCH_HEAD ] && FETCH_AGE=$(( $(date +%s) - $(stat -c %Y .git/FETCH_HEAD 2>/dev/null || echo 0) ))
  if [ "$FETCH_AGE" -lt 600 ] && [ "$(git rev-parse HEAD 2>/dev/null)" = "$(git rev-parse "origin/$BRANCH" 2>/dev/null)" ]; then
    log "    代码刚拉取过且已是最新，跳过重复 git fetch"
  else
    retry 20 3 "git fetch" git fetch origin "$BRANCH" \
      || die "git fetch 20 次都失败：github.com 连不上（大陆网络重置）。换个网络/WiFi 再重跑，存档和凭据不受影响"
    git checkout -B "$BRANCH" "origin/$BRANCH" || die "git checkout $BRANCH 失败"
    git reset --hard "origin/$BRANCH" >/dev/null || die "git reset 到 origin/$BRANCH 失败"
  fi
else
  rm -rf "$APP_DIR"
  clone_once() { rm -rf "$APP_DIR"; git clone -b "$BRANCH" "$REPO_URL" "$APP_DIR"; }
  retry 20 3 "git clone" clone_once \
    || die "git clone 20 次都失败：github.com 连不上。换个网络/WiFi 再重跑"
  cd "$APP_DIR" || die "进不去 $APP_DIR"
fi
log "    代码就绪: $(git log --oneline -1 2>/dev/null || echo '?')"

echo "==> [3/6] 准备数据目录（2D 版零 npm 依赖，前端已预构建）"
mkdir -p "$DATA_DIR"
# 管理员密码：环境变量 ADMIN_PASSWORD 优先；未设置时服务器首次启动自动生成
# 并保存到 $DATA_DIR/admin-password.txt（权限 600），之后重启复用。

echo "==> [4/6] Cloudflare Tunnel（复用已有凭据，DNS 与 config 必须一致）"
# Termux 默认 DNS 在大陆网络下 SRV 查询会被干扰，换国内公共 DNS。
[ -n "${PREFIX:-}" ] && printf 'nameserver 223.5.5.5\nnameserver 119.29.29.29\n' > "$PREFIX/etc/resolv.conf" 2>/dev/null || true
mkdir -p "$CF_DIR"
if [ ! -f "$CF_DIR/cert.pem" ]; then
  echo "    接下来会打印一个授权链接，复制到浏览器打开，登录 Cloudflare 并选择域名授权。"
  cloudflared tunnel login || die "cloudflared tunnel login 失败"
fi

# DoH 回读 DNS 当前指向的隧道 ID（CNAME <id>.cfargotunnel.com）；查不到输出空
dns_tunnel_id() {
  curl -s --max-time 3 -H 'accept: application/dns-json' \
    "https://cloudflare-dns.com/dns-query?name=$HOSTNAME_FQDN&type=CNAME" 2>/dev/null \
    | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.cfargotunnel\.com' \
    | head -1 | sed 's/\.cfargotunnel\.com//'
}
config_tunnel_id() {
  [ -f "$CF_DIR/config.yml" ] && awk '/^tunnel:/{print $2; exit}' "$CF_DIR/config.yml" || true
}
TUNNEL_LIST_CACHE=""
tunnel_list() {
  [ -z "$TUNNEL_LIST_CACHE" ] && TUNNEL_LIST_CACHE="$(cloudflared tunnel list 2>/dev/null)"
  printf '%s\n' "$TUNNEL_LIST_CACHE"
}
tunnel_name_of() { # id -> name（账号里查不到输出空）
  tunnel_list | awk -v id="$1" '$1==id {print $2; exit}'
}

DNS_ID="$(dns_tunnel_id)"
CFG_ID="$(config_tunnel_id)"
TUNNEL_ID=""

# 选隧道优先级：DNS 指向且本机有凭据 > config 里且本机有凭据 >
# 本机任意有凭据且账号里存在的隧道 > 同名隧道有凭据 > 新建
if [ -n "$DNS_ID" ] && [ -f "$CF_DIR/$DNS_ID.json" ]; then
  TUNNEL_ID="$DNS_ID"; log "    复用 DNS 指向的隧道 $TUNNEL_ID（本机有凭据）"
elif [ -n "$CFG_ID" ] && [ -f "$CF_DIR/$CFG_ID.json" ]; then
  TUNNEL_ID="$CFG_ID"; log "    复用 config.yml 里的隧道 $TUNNEL_ID（本机有凭据）"
else
  for f in "$CF_DIR"/*.json; do
    [ -f "$f" ] || continue
    cand="$(basename "$f" .json)"
    if [ -n "$(tunnel_name_of "$cand")" ]; then
      TUNNEL_ID="$cand"; log "    复用本机已有凭据的隧道 $TUNNEL_ID"; break
    fi
  done
fi

if [ -z "$TUNNEL_ID" ]; then
  EXISTING_ID="$(tunnel_list | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
  if [ -n "$EXISTING_ID" ] && [ -f "$CF_DIR/$EXISTING_ID.json" ]; then
    TUNNEL_ID="$EXISTING_ID"; log "    复用同名隧道 $TUNNEL_NAME"
  else
    # 换手机：旧隧道凭据在旧设备上，只能新建；DNS 必须覆盖指向新隧道（下面校验）
    [ -n "$EXISTING_ID" ] && TUNNEL_NAME="${TUNNEL_NAME}-$(date +%m%d%H%M)"
    log "    本机无可复用凭据，新建隧道 $TUNNEL_NAME"
    retry 5 3 "cloudflared tunnel create" cloudflared tunnel create "$TUNNEL_NAME" \
      || die "新建隧道失败（Cloudflare API 连不上？）"
    TUNNEL_LIST_CACHE=""; TUNNEL_ID="$(tunnel_list | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
    [ -n "$TUNNEL_ID" ] || die "新建后查不到隧道 $TUNNEL_NAME 的 ID，运行 cloudflared tunnel list 检查"
  fi
fi
FOUND_NAME="$(tunnel_name_of "$TUNNEL_ID")"
[ -n "$FOUND_NAME" ] && TUNNEL_NAME="$FOUND_NAME"
[ -f "$CF_DIR/$TUNNEL_ID.json" ] || die "隧道 $TUNNEL_ID 的凭据文件不在本机（$CF_DIR/$TUNNEL_ID.json 缺失）"

# DNS 路由：强制覆盖 + DoH 回读校验；对不上就重试，再对不上且 DNS 那条有凭据就采用 DNS 那条
route_and_verify() {
  local i now
  # 快速路径: DNS 已指向当前隧道，不再 route + 回读干等
  if [ -n "$DNS_ID" ] && [ "$DNS_ID" = "$TUNNEL_ID" ]; then
    log "    DNS 已指向当前隧道，跳过路由覆盖与回读 ✅"; return 0
  fi
  for i in 1 2 3; do
    cloudflared tunnel route dns --overwrite-dns "$TUNNEL_NAME" "$HOSTNAME_FQDN" >/dev/null 2>&1 \
      || cloudflared tunnel route dns "$TUNNEL_ID" "$HOSTNAME_FQDN" >/dev/null 2>&1 || true
    sleep 1
    now="$(dns_tunnel_id)"
    if [ -z "$now" ]; then
      log "    DNS 回读查不到 CNAME（DoH 可能被拦），第 $i/3 次，继续重试路由…"
    elif [ "$now" = "$TUNNEL_ID" ]; then
      log "    DNS 已确认指向当前隧道 $TUNNEL_ID ✅"; return 0
    else
      log "    DNS 仍指向旧隧道 $now（目标 $TUNNEL_ID），第 $i/3 次覆盖重试…"
    fi
    sleep 1
  done
  now="$(dns_tunnel_id)"
  if [ -n "$now" ] && [ "$now" != "$TUNNEL_ID" ] && [ -f "$CF_DIR/$now.json" ]; then
    log "    DNS 改不动，但它指向的隧道本机有凭据，改跑 DNS 那条：$now"
    TUNNEL_ID="$now"
    FOUND_NAME="$(tunnel_name_of "$TUNNEL_ID")"; [ -n "$FOUND_NAME" ] && TUNNEL_NAME="$FOUND_NAME"
    return 0
  fi
  if [ -z "$now" ]; then
    log "    ⚠️ DNS 回读一直查不到，无法确认指向；继续启动并靠公网健康检查判定"
    return 0
  fi
  return 1
}
route_and_verify || die "DNS 指向旧隧道 $(dns_tunnel_id)，覆盖 5 次没改过来且本机没有那条隧道的凭据。去 Cloudflare 后台把 $HOSTNAME_FQDN 的 CNAME 改成 $TUNNEL_ID.cfargotunnel.com 后重跑"

cat > "$CF_DIR/config.yml" <<YAML
tunnel: $TUNNEL_ID
credentials-file: $CF_DIR/$TUNNEL_ID.json
ingress:
  - hostname: $HOSTNAME_FQDN
    service: http://127.0.0.1:$PORT
  - service: http_status:404
YAML
cloudflared tunnel ingress validate >/dev/null 2>&1 || log "    ⚠️ ingress validate 未通过（继续，靠公网检查判定）"
log "    config.yml 已对齐: tunnel=$TUNNEL_ID credentials=$TUNNEL_ID.json"

# 供 start/status 脚本读取的运行参数
cat > "$DATA_DIR/nymy.env" <<EOF
NYMY_HOSTNAME=$HOSTNAME_FQDN
NYMY_PORT=$PORT
NYMY_TUNNEL_NAME=$TUNNEL_NAME
NYMY_TUNNEL_ID=$TUNNEL_ID
NYMY_BRANCH=$BRANCH
EOF

echo "==> [5/6] 写入 start/stop/status/update 脚本（start 内含连通性重试矩阵）"
cat > "$APP_DIR/start-nymy.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
# nymy 启动 + 连通性自检重试：本地健康 + 公网健康都 200 才算成功。
# 不通自动轮换 协议(http2/quic) x 边缘IP组/默认发现，循环到上限，
# 每轮打印进度；到上限仍不通明确报告卡点并 exit 1，绝不假报启动成功。
set -u
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA_DIR="$HOME/nymy-data"
CF_DIR="$HOME/.cloudflared"
mkdir -p "$DATA_DIR"
[ -f "$DATA_DIR/nymy.env" ] && . "$DATA_DIR/nymy.env"
HOSTNAME_FQDN="${NYMY_HOSTNAME:-nymy.fuyongjian.ccwu.cc}"
PORT="${NYMY_PORT:-8787}"
TUNNEL_NAME="${NYMY_TUNNEL_NAME:-nymy-termux}"
CONNECT_TIMEOUT="${NYMY_CONNECT_TIMEOUT_SEC:-1800}"   # 总上限默认 30 分钟
ATTEMPT_WAIT="${NYMY_ATTEMPT_WAIT_SEC:-50}"           # 每种组合最多等多久
cd "$APP_DIR" || exit 1
termux-wake-lock 2>/dev/null || true

log() { echo "[$(date +%H:%M:%S)] $*"; }
local_ok()  { curl -s --max-time 5 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"ok":true'; }
public_code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "https://$HOSTNAME_FQDN/api/health" 2>/dev/null || echo 000; }
public_ok() { curl -s --max-time 10 "https://$HOSTNAME_FQDN/api/health" 2>/dev/null | grep -q '"ok":true'; }
kill_pidfile() { [ -f "$1" ] && kill "$(cat "$1")" 2>/dev/null; sleep 1; kill -9 "$(cat "$1" 2>/dev/null)" 2>/dev/null; true; }
dns_tunnel_id() {
  curl -s --max-time 3 -H 'accept: application/dns-json' \
    "https://cloudflare-dns.com/dns-query?name=$HOSTNAME_FQDN&type=CNAME" 2>/dev/null \
    | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.cfargotunnel\.com' \
    | head -1 | sed 's/\.cfargotunnel\.com//'
}
config_tunnel_id() { [ -f "$CF_DIR/config.yml" ] && awk '/^tunnel:/{print $2; exit}' "$CF_DIR/config.yml" || true; }

# DNS 与 config 对不上且 DNS 那条本机有凭据 -> 自动改 config 采用 DNS 那条
align_config_with_dns() {
  local dns_id cfg_id
  dns_id="$(dns_tunnel_id)"; cfg_id="$(config_tunnel_id)"
  [ -z "$dns_id" ] && return 0
  [ "$dns_id" = "$cfg_id" ] && return 0
  if [ -f "$CF_DIR/$dns_id.json" ]; then
    log "DNS 指向 $dns_id，config 是 $cfg_id，本机有 DNS 那条的凭据，自动改 config 对齐"
    cp "$CF_DIR/config.yml" "$CF_DIR/config.yml.bak-$(date +%H%M%S)" 2>/dev/null || true
    cat > "$CF_DIR/config.yml" <<YAML
tunnel: $dns_id
credentials-file: $CF_DIR/$dns_id.json
ingress:
  - hostname: $HOSTNAME_FQDN
    service: http://127.0.0.1:$PORT
  - service: http_status:404
YAML
  else
    log "⚠️ DNS 指向 $dns_id，config 是 $cfg_id，本机没有 DNS 那条的凭据，尝试覆盖路由…"
    cloudflared tunnel route dns --overwrite-dns "$TUNNEL_NAME" "$HOSTNAME_FQDN" >/dev/null 2>&1 || true
  fi
}

start_server() {
  kill_pidfile "$DATA_DIR/server.pid"
  PORT=$PORT HOST=127.0.0.1 NYMY_DATA_DIR="$DATA_DIR" NYMY_OFFLINE_TICK=1 NYMY_TURBO="${NYMY_TURBO:-1}" \
    nohup node scripts/termux-2d-server.mjs > "$DATA_DIR/server.log" 2>&1 &
  echo $! > "$DATA_DIR/server.pid"
  local i
  for i in $(seq 1 60); do local_ok && return 0; sleep 0.5; done
  return 1
}

# 重试矩阵：协议 x 边缘。固定 IP 绕大陆 DNS 的 SRV 发现故障；
# 默认发现作为兜底组合。顺序：先 http2 固定IP（历史成功率最高），再轮换。
COMBOS=(
  "http2|198.41.192.67,198.41.200.233"
  "quic|198.41.192.67,198.41.200.233"
  "http2|198.41.192.7,198.41.200.13"
  "quic|198.41.192.7,198.41.200.13"
  "http2|198.41.192.167,198.41.200.167"
  "quic|198.41.192.167,198.41.200.167"
  "http2|198.41.192.107,198.41.200.107"
  "quic|198.41.192.107,198.41.200.107"
  "http2|default"
  "quic|default"
  "auto|198.41.192.67,198.41.200.233"
  "auto|default"
)
# 上次成功的组合排最前
if [ -f "$DATA_DIR/tunnel-combo.txt" ]; then
  LAST="$(cat "$DATA_DIR/tunnel-combo.txt")"
  ORDERED=("$LAST")
  for c in "${COMBOS[@]}"; do [ "$c" != "$LAST" ] && ORDERED+=("$c"); done
  COMBOS=("${ORDERED[@]}")
fi

try_combo() { # $1=轮次 $2=组合序号 $3=组合
  local round="$1" idx="$2" combo="$3" proto edges edge_args="" ip waited=0
  proto="${combo%%|*}"; edges="${combo#*|}"
  if [ "$edges" != "default" ]; then
    for ip in $(echo "$edges" | tr ',' ' '); do edge_args="$edge_args --edge $ip:7844"; done
  fi
  log "第 $round 轮 组合 $idx/${#COMBOS[@]}: protocol=$proto edge=$edges"
  kill_pidfile "$DATA_DIR/tunnel.pid"
  # shellcheck disable=SC2086
  nohup cloudflared tunnel --config "$CF_DIR/config.yml" --protocol "$proto" $edge_args run \
    > "$DATA_DIR/tunnel.log" 2>&1 &
  echo $! > "$DATA_DIR/tunnel.pid"
  while [ "$waited" -lt "$ATTEMPT_WAIT" ]; do
    sleep 2; waited=$((waited+2))
    if public_ok; then
      echo "$combo" > "$DATA_DIR/tunnel-combo.txt"
      log "  ✅ 公网通了（protocol=$proto edge=$edges，等了 ${waited}s）"
      return 0
    fi
    if ! kill -0 "$(cat "$DATA_DIR/tunnel.pid")" 2>/dev/null; then
      log "  cloudflared 进程退出，换下一组合。日志尾: $(tail -n 1 "$DATA_DIR/tunnel.log" 2>/dev/null)"
      return 1
    fi
    if grep -q "Registered tunnel connection" "$DATA_DIR/tunnel.log" 2>/dev/null; then
      log "  隧道已 Registered，等公网生效…（公网状态码 $(public_code)）"
    fi
  done
  log "  ❌ ${ATTEMPT_WAIT}s 内公网未通（状态码 $(public_code)；$(grep -E 'ERR|Registered' "$DATA_DIR/tunnel.log" 2>/dev/null | tail -n 1)）"
  return 1
}

log "启动本地服务器…"
if ! start_server; then
  log "本地服务器 30s 内没起来，重试一次…"
  start_server || { echo "❌ 本地服务器起不来，卡在本地服务。日志:" >&2; tail -n 30 "$DATA_DIR/server.log" >&2; exit 1; }
fi
log "本地健康 ✅ http://127.0.0.1:$PORT/api/health"

if public_ok; then
  log "公网已经通了 ✅ https://$HOSTNAME_FQDN（现有隧道保持不动）"
  exit 0
fi

DEADLINE=$(( $(date +%s) + CONNECT_TIMEOUT ))
ROUND=0
while [ "$(date +%s)" -lt "$DEADLINE" ]; do
  ROUND=$((ROUND+1))
  align_config_with_dns
  local_ok || { log "本地服务器掉了，重启…"; start_server || log "⚠️ 本地重启失败，继续试隧道"; }
  IDX=0
  for combo in "${COMBOS[@]}"; do
    IDX=$((IDX+1))
    [ "$(date +%s)" -ge "$DEADLINE" ] && break
    if try_combo "$ROUND" "$IDX" "$combo"; then
      echo ""
      echo "nymy 已启动并公网验证通过 ✅ https://$HOSTNAME_FQDN"
      echo "（第 $ROUND 轮组合 $IDX 成功: $combo，下次优先用这个组合）"
      exit 0
    fi
  done
  log "第 $ROUND 轮 ${#COMBOS[@]} 种组合全试完仍不通，10s 后下一轮（总上限 $((CONNECT_TIMEOUT/60)) 分钟）…"
  sleep 10
done

echo "" >&2
echo "❌ $((CONNECT_TIMEOUT/60)) 分钟内所有组合都试过，公网仍不通。卡点诊断：" >&2
echo "  本地健康: $(local_ok && echo OK || echo 不通)  公网状态码: $(public_code)（530=隧道没连上，502=隧道通但本地服务异常）" >&2
echo "  DNS 指向隧道: $(dns_tunnel_id || echo 查不到)  config 隧道: $(config_tunnel_id)" >&2
echo "  tunnel.log 最后 5 行:" >&2; tail -n 5 "$DATA_DIR/tunnel.log" >&2
echo "  常见原因: 当前 WiFi/网络拦截 7844 端口(TCP+UDP)。换个 WiFi 或用流量再跑 bash ~/nymy-server/start-nymy.sh" >&2
exit 1
EOS

cat > "$APP_DIR/stop-nymy.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
DATA_DIR="$HOME/nymy-data"
[ -f "$DATA_DIR/server.pid" ] && kill "$(cat "$DATA_DIR/server.pid")" 2>/dev/null || true
[ -f "$DATA_DIR/tunnel.pid" ] && kill "$(cat "$DATA_DIR/tunnel.pid")" 2>/dev/null || true
termux-wake-unlock 2>/dev/null || true
echo "nymy 已停止（存档保留在 $DATA_DIR）"
EOS

cat > "$APP_DIR/status-nymy.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
DATA_DIR="$HOME/nymy-data"; CF_DIR="$HOME/.cloudflared"
[ -f "$DATA_DIR/nymy.env" ] && . "$DATA_DIR/nymy.env"
HOSTNAME_FQDN="${NYMY_HOSTNAME:-nymy.fuyongjian.ccwu.cc}"; PORT="${NYMY_PORT:-8787}"
echo "本地健康: $(curl -s --max-time 5 http://127.0.0.1:$PORT/api/health || echo 没响应)"
echo "公网健康: $(curl -s --max-time 10 https://$HOSTNAME_FQDN/api/health || echo 没响应)  状态码 $(curl -s -o /dev/null -w '%{http_code}' --max-time 10 https://$HOSTNAME_FQDN/api/health)"
echo "config 隧道: $(awk '/^tunnel:/{print $2; exit}' $CF_DIR/config.yml 2>/dev/null)"
echo "DNS 指向隧道: $(curl -s --max-time 3 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$HOSTNAME_FQDN&type=CNAME" | grep -oE '[0-9a-f-]{36}\.cfargotunnel\.com' | head -1)"
echo "上次成功组合: $(cat $DATA_DIR/tunnel-combo.txt 2>/dev/null || echo 无)"
echo "存档文件:"; ls -lh "$DATA_DIR"/*.sqlite 2>/dev/null || echo "  还没有存档"
EOS

cat > "$APP_DIR/update-nymy.sh" <<'EOS'
#!/data/data/com.termux/files/usr/bin/bash
# 更新 = 备份存档 + git 拉取(重试) + 重跑 install（内含连通性自检重试矩阵）
set -u
APP_DIR="$(cd "$(dirname "$0")" && pwd)"; DATA_DIR="$HOME/nymy-data"
[ -f "$DATA_DIR/nymy.env" ] && . "$DATA_DIR/nymy.env"
BRANCH="${NYMY_BRANCH:-muse-termux-2d-20261230}"
mkdir -p "$HOME/nymy-backups"
tar --warning=no-file-changed -czf "$HOME/nymy-backups/backup-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$HOME" nymy-data 2>/dev/null || true
cd "$APP_DIR" || exit 1
for i in $(seq 1 20); do git fetch origin "$BRANCH" && break; echo "git fetch 重试 $i/20…"; sleep 3; done
git checkout -B "$BRANCH" "origin/$BRANCH" && git reset --hard "origin/$BRANCH" >/dev/null
bash "$APP_DIR/deploy/termux/install-nymy-tunnel.sh"
EOS
chmod +x "$APP_DIR/start-nymy.sh" "$APP_DIR/stop-nymy.sh" "$APP_DIR/status-nymy.sh" "$APP_DIR/update-nymy.sh"

# 终端实时状态面板启动器（家目录一条命令打开，Ctrl+C 退出）
cat > "$HOME/status-live-nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
# nymy 实时状态面板：每秒刷新 tick/CPU/内存/WS流量/强平队列/隧道状态
[ -f "\$HOME/nymy-data/nymy.env" ] && . "\$HOME/nymy-data/nymy.env"
export NYMY_DATA_DIR="\${NYMY_DATA_DIR:-\$HOME/nymy-data}"
exec node "$APP_DIR/scripts/status-live.mjs" "\$@"
EOS
cp "$HOME/status-live-nymy.sh" "$APP_DIR/status-live-nymy.sh"
chmod +x "$HOME/status-live-nymy.sh" "$APP_DIR/status-live-nymy.sh"

mkdir -p "$HOME/.termux/boot"
cat > "$HOME/.termux/boot/nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock
sleep 10
bash "$APP_DIR/start-nymy.sh"
EOS
chmod +x "$HOME/.termux/boot/nymy.sh"

echo "==> [6/6] 启动服务并自动检测连通（不通自动轮换协议/边缘IP重试）"
if bash "$APP_DIR/start-nymy.sh"; then
  cat <<EOF

部署完成 ✅（本地 + 公网健康检查均已验证通过）
公网地址: https://$HOSTNAME_FQDN
常用命令:
  bash ~/status-live-nymy.sh          # 实时状态面板（每秒刷新，Ctrl+C 退出）
  bash ~/nymy-server/status-nymy.sh   # 看状态（一次性）
  bash ~/nymy-server/stop-nymy.sh     # 停止
  bash ~/nymy-server/start-nymy.sh    # 启动/重启（自动自检重试）
  bash ~/nymy-server/update-nymy.sh   # 更新代码（自动备份存档+自检）
存档目录: $DATA_DIR（别删；换手机时整个拷走）
保活提醒: 给 Termux 关电池优化、允许后台运行，手机插电常驻效果最好。
EOF
else
  die "服务启动后公网自检未通过（上面有卡点诊断）。存档与凭据完好，换个网络后跑 bash ~/nymy-server/start-nymy.sh 即可继续自动重试"
fi

#!/data/data/com.termux/files/usr/bin/bash
# nymy Termux + Cloudflare Tunnel 一键部署
# 服务器跑在本机 Termux，cloudflared 把 nymy.fuyongjian.ccwu.cc 转到本地 8787。
# 2D 共享世界版：直接运行 Cloudflare 部署的 Worker 构建产物（scripts/termux-2d-server.mjs 垫片），
# 存档为 $DATA_DIR 下 SQLite 文件；玩家不在时 alarm 离线 tick 继续推进世界。
set -e

HOSTNAME_FQDN="${NYMY_HOSTNAME:-nymy.fuyongjian.ccwu.cc}"
TUNNEL_NAME="${NYMY_TUNNEL_NAME:-nymy-termux}"
BRANCH="${NYMY_BRANCH:-muse-termux-2d-20261230}"
REPO_URL="https://github.com/q19875664804-jpg/nymy.git"
APP_DIR="$HOME/nymy-server"
DATA_DIR="$HOME/nymy-data"
PORT="${NYMY_PORT:-8787}"

echo "==> [1/6] 安装依赖 (nodejs git cloudflared curl)"
pkg install -y nodejs git cloudflared curl

echo "==> [2/6] 拉取代码 ($BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR"
  git fetch origin "$BRANCH"
  git checkout "$BRANCH"
  git pull --ff-only origin "$BRANCH"
else
  git clone -b "$BRANCH" "$REPO_URL" "$APP_DIR"
  cd "$APP_DIR"
fi

echo "==> [3/6] 准备数据目录（2D 版零 npm 依赖，前端已预构建，无需 npm install/build）"
mkdir -p "$DATA_DIR"
# 管理员密码：环境变量 ADMIN_PASSWORD 优先；未设置时服务器首次启动自动生成
# 并保存到 $DATA_DIR/admin-password.txt（权限 600），之后重启复用。

echo "==> [4/6] Cloudflare Tunnel 授权与创建"
# Termux 默认 DNS 是 8.8.8.8/8.8.4.4，大陆网络下 SRV 查询会被干扰，
# cloudflared 查不到边缘节点直接退出。换成国内公共 DNS。
printf 'nameserver 223.5.5.5\nnameserver 119.29.29.29\n' > "$PREFIX/etc/resolv.conf"
mkdir -p "$HOME/.cloudflared"
if [ ! -f "$HOME/.cloudflared/cert.pem" ]; then
  echo "    接下来会打印一个授权链接，复制到浏览器打开，登录 Cloudflare 并选择 fuyongjian.ccwu.cc 授权。"
  cloudflared tunnel login
fi
EXISTING_ID="$(cloudflared tunnel list 2>/dev/null | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
if [ -n "$EXISTING_ID" ] && [ -f "$HOME/.cloudflared/$EXISTING_ID.json" ]; then
  echo "    隧道 $TUNNEL_NAME 已存在且本机有凭据，复用"
elif [ -n "$EXISTING_ID" ]; then
  # 换手机部署：隧道在账号里但凭据文件在旧手机上，无法复用。
  # 新建一条带时间后缀的隧道，DNS 会覆盖指向新隧道。
  TUNNEL_NAME="${TUNNEL_NAME}-$(date +%m%d%H%M)"
  echo "    旧隧道凭据不在本机，新建隧道 $TUNNEL_NAME"
  cloudflared tunnel create "$TUNNEL_NAME"
else
  cloudflared tunnel create "$TUNNEL_NAME"
fi
TUNNEL_ID="$(cloudflared tunnel list | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
if [ -z "$TUNNEL_ID" ]; then
  echo "错误：找不到隧道 $TUNNEL_NAME 的 ID，请运行 cloudflared tunnel list 检查" >&2
  exit 1
fi
cloudflared tunnel route dns --overwrite-dns "$TUNNEL_NAME" "$HOSTNAME_FQDN" || \
  cloudflared tunnel route dns "$TUNNEL_NAME" "$HOSTNAME_FQDN"

cat > "$HOME/.cloudflared/config.yml" <<YAML
tunnel: $TUNNEL_ID
credentials-file: $HOME/.cloudflared/$TUNNEL_ID.json
ingress:
  - hostname: $HOSTNAME_FQDN
    service: http://127.0.0.1:$PORT
  - service: http_status:404
YAML
cloudflared tunnel ingress validate

echo "==> [5/6] 写入 start/stop/status/update 脚本"
cat > "$APP_DIR/start-nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
cd "$APP_DIR"
termux-wake-lock 2>/dev/null || true
# 停掉旧进程（只杀本服务的）
[ -f "$DATA_DIR/server.pid" ] && kill "\$(cat "$DATA_DIR/server.pid")" 2>/dev/null || true
[ -f "$DATA_DIR/tunnel.pid" ] && kill "\$(cat "$DATA_DIR/tunnel.pid")" 2>/dev/null || true
sleep 1
PORT=$PORT HOST=127.0.0.1 NYMY_DATA_DIR="$DATA_DIR" NYMY_OFFLINE_TICK=1 \\
  nohup node scripts/termux-2d-server.mjs > "$DATA_DIR/server.log" 2>&1 &
echo \$! > "$DATA_DIR/server.pid"
# http2 (TCP) survives mainland networks better than QUIC (UDP 7844)
# --edge pins known anycast edge IPs: SRV discovery (_v2-origintunneld)
# fails on mainland DNS (compressed SRV records Go rejects).
nohup cloudflared tunnel --protocol http2 --edge 198.41.192.67:7844 --edge 198.41.200.233:7844 run "$TUNNEL_NAME" > "$DATA_DIR/tunnel.log" 2>&1 &
echo \$! > "$DATA_DIR/tunnel.pid"
for i in \$(seq 1 30); do
  if curl -s "http://127.0.0.1:$PORT/api/health" | grep -q '"ok":true'; then
    echo "nymy 已启动: https://$HOSTNAME_FQDN"
    exit 0
  fi
  sleep 1
done
echo "启动超时，看日志: tail -n 50 $DATA_DIR/server.log $DATA_DIR/tunnel.log" >&2
exit 1
EOS

cat > "$APP_DIR/stop-nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
[ -f "$DATA_DIR/server.pid" ] && kill "\$(cat "$DATA_DIR/server.pid")" 2>/dev/null || true
[ -f "$DATA_DIR/tunnel.pid" ] && kill "\$(cat "$DATA_DIR/tunnel.pid")" 2>/dev/null || true
termux-wake-unlock 2>/dev/null || true
echo "nymy 已停止（存档保留在 $DATA_DIR）"
EOS

cat > "$APP_DIR/status-nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
echo "本地健康检查:"; curl -s "http://127.0.0.1:$PORT/api/health" || echo "  服务器没响应"
echo; echo "公网健康检查:"; curl -s "https://$HOSTNAME_FQDN/api/health" || echo "  公网没响应（隧道或 DNS 未生效）"
echo; echo "存档文件:"; ls -lh "$DATA_DIR"/*.sqlite "$DATA_DIR"/*.json 2>/dev/null || echo "  还没有存档"
EOS

cat > "$APP_DIR/update-nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$APP_DIR"
# 更新前备份存档
mkdir -p "$HOME/nymy-backups"
tar --warning=no-file-changed -czf "$HOME/nymy-backups/backup-\$(date +%Y%m%d-%H%M%S).tar.gz" -C "$HOME" nymy-data || true
git pull --ff-only origin "$BRANCH"
bash "$APP_DIR/start-nymy.sh"
EOS
chmod +x "$APP_DIR/start-nymy.sh" "$APP_DIR/stop-nymy.sh" "$APP_DIR/status-nymy.sh" "$APP_DIR/update-nymy.sh"

# Termux:Boot 开机自启（装了 Termux:Boot 才生效）
mkdir -p "$HOME/.termux/boot"
cat > "$HOME/.termux/boot/nymy.sh" <<EOS
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock
sleep 10
bash "$APP_DIR/start-nymy.sh"
EOS
chmod +x "$HOME/.termux/boot/nymy.sh"

echo "==> [6/6] 启动服务"
bash "$APP_DIR/start-nymy.sh"

cat <<EOF

部署完成 ✅
公网地址: https://$HOSTNAME_FQDN
常用命令:
  bash ~/nymy-server/status-nymy.sh   # 看状态
  bash ~/nymy-server/stop-nymy.sh     # 停止
  bash ~/nymy-server/start-nymy.sh    # 启动/重启
  bash ~/nymy-server/update-nymy.sh   # 更新代码（自动备份存档）
存档目录: $DATA_DIR（别删；换手机时整个拷走）
保活提醒: 给 Termux 关电池优化、允许后台运行，手机插电常驻效果最好。
EOF

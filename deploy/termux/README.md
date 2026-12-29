# nymy Termux + Cloudflare Tunnel 部署

服务器跑在安卓手机 Termux 里，`cloudflared` 把公网域名转到本地端口。
玩家不在时农场/市场继续运行（离线 tick），空闲时零网络流量，不占
Cloudflare Workers / Durable Objects 额度。

## 一键安装（Termux 里执行）

```bash
curl -fsSL https://raw.githubusercontent.com/q19875664804-jpg/nymy/muse-termux-tunnel-20261229/deploy/termux/install-nymy-tunnel.sh -o install-nymy.sh
bash install-nymy.sh
```

中途会打印一个 Cloudflare 授权链接，复制到浏览器打开，登录并选择
`fuyongjian.ccwu.cc` 授权一次即可。完成后公网地址：
`https://nymy.fuyongjian.ccwu.cc`

## 常用命令

```bash
bash ~/nymy-server/status-nymy.sh   # 本地+公网健康检查、存档列表
bash ~/nymy-server/start-nymy.sh    # 启动/重启
bash ~/nymy-server/stop-nymy.sh     # 停止
bash ~/nymy-server/update-nymy.sh   # 更新代码（先自动备份存档）
```

## 说明

- 存档与账号在 `~/nymy-data/`，每分钟脏数据落盘一次；换手机时整个目录拷走。
- 这是独立新服，与 Cloudflare Workers 版账号/存档不互通。
- 保活：给 Termux 关闭电池优化、允许后台运行；装 Termux:Boot 后开机自动启动
  （脚本已写好 `~/.termux/boot/nymy.sh`）。手机关机/断网期间游戏下线，
  重新开机后离线结算补推进（上限 5 个游戏天）。
- 隧道凭据在 `~/.cloudflared/`，不要外传或截图。
- 可用环境变量改域名/端口：`NYMY_HOSTNAME`、`NYMY_PORT`、`NYMY_TUNNEL_NAME`。

## v7.1.0 本地极速模式 + 基差套利（默认开启）

本地部署不考虑 Cloudflare 免费额度，`NYMY_TURBO=1`（install 脚本默认开，
设 `NYMY_TURBO=0` 可关）时垫片在加载时对 2D 构建产物做定向补丁
（匹配数不对会拒绝启动，不会静默跑未补丁版）：

- 主循环 1000ms → 200ms（游戏时间步长同步缩放，游戏速度不变），
  市场引擎门限 450ms → 120ms，报价维护 650ms → 200ms，风险扫描 350ms → 200ms
- 行情 ticker 推送 1100ms → 200ms（5Hz），时钟推送 2000ms → 500ms
- 存档落盘 12s/15s → 3s（本地 SQLite），离线 alarm 5s → 1s
- 静态资源内存缓存 + gzip，带哈希的 JS/CSS 长缓存 immutable
- 状态查看：`GET /api/turbo/status`（套利扫描/成交统计）

基差套利扫描（每市场 tick 全品种扫描，按价差排序处理前 8 个）：
现货价按含运费+手续费的有效价比较。期货溢价时 NPC 买最便宜现货 +
空期货；期货折价时持货 NPC 卖最贵现货 + 多期货（无货时小量折价做多）；
另有跨市场现货搬砖。参与人数（1–12）、资金比例（6%–25%）、单量上限
（40–250）都随价差单调递增；0.4% 死区保留正常基差。全部走真实订单簿，
受资金/库存/保证金/手续费约束，现货腿限价保护防扫穿，每品种冷却
300–900ms，每 tick 订单预算 48 单。

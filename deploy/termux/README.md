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

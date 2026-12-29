# Cloudflare 部署版本快照（2D 版）

- 来源：Cloudflare Worker `nymy-3d-cloud` 当前部署版本（第 15 版，2026-12-29 21:32 Asia/Shanghai 部署），2026-12-30 拉取。
- 前端标题：《农业模拟 PRO 2D · 全球同服文字种植与深度交易终端》，确认是 2D 版。
- 内容：`dist/` 为线上静态资源构建产物（index.html + assets JS/CSS），`dist-worker/worker.js` 为 Cloudflare API 拉取的打包后 Worker 脚本，`wrangler.jsonc` 按线上绑定还原（ASSETS、FARM_DO/FarmRoomDO、APP_ENV=production、compatibility_date 2026-12-25）。
- 限制：这是构建产物快照，不是原始源码；`src/` 等源码目录仍是 main 分支继承的 3D 版源码，未被 2D 源码替换（原始 2D 源码无法从部署产物还原）。
- 安全处理：Worker 里硬编码的管理员密码已替换为占位符 `__REPLACE_WITH_ADMIN_PASSWORD__`，重新部署前必须改回自己的密码（建议改用环境变量/secret，不要再硬编码进仓库）。source map 因内嵌源码与该密码未入库。
- 旧的 3D 哈希静态资源文件可能仍残留在 `dist/assets/`（快照推送不删除文件），以 `dist/index.html` 引用的文件为准。

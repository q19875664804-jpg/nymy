# 农业模拟 PRO 3D · 第一人称云端种植与深度交易终端 (`v6.0.0`)

本项目已从原 2D 网页版完整重做为 **3D 第一人称农业种植 + 真实交易所级 50 档 CLOB 交易模拟游戏**，保留原版 **100% 全部玩法与数值**，并部署在 **Cloudflare Workers + SQLite Durable Objects** 云端动态服务器上，内置 **WebSocket Hibernation + 低频增量 Δ-Sync 架构**（闲置时 0 字节推流，单次农田操作仅发送单块差分数据，流量节省 >95%）。

- 原版 2D 静态档案已保留于 `legacy/` 目录。
- 所有植物、种子袋、农具、深加工成品、农场建筑与自动化工人都配备了 **真实二进制 glTF 2.0 `.glb` PBR 模型**（共 **132 个 `.glb` 文件**，含程序化 PBR PNG 纹理，可第一人称手持、在 3D 农场生长、也可在 UI 内拖拽旋转 3D 检视！）。

## 在线访问

- Cloudflare 云端动态版：`https://nymy-3d-cloud.q19875664804.workers.dev`

## 保留的全部核心玩法

- **第一人称 3D 农场与 1,000 块良田（21 分区 × 48 块/区）**：
  - `WASD`/方向键移动、`Shift` 冲刺、`Space` 跳跃、指针锁定/拖拽环视、`[M]` 一键鸟瞰总览。
  - 9 格快捷栏手持真实 3D GLB 工具与种子袋，带挥动/浇水动画与 3D 粒子效果。
  - 动态 24 小时昼夜光照、5 种天气（晴朗/多云/阴雨/暴雨闪电/干旱）、旋转风车、实时工坊烟囱烟雾、冷库/温室解锁后 3D 实景显现、14 名自动化工人 3D 机器人巡田动画。
- **17 种作物 × 4 生长阶段（68 个专属 GLB 模型）**：
  - 小麦、玉米、番茄、草莓、土豆、水稻、大豆、胡萝卜、黄瓜、洋葱、卷心菜、南瓜、苹果、葡萄、棉花、辣椒、茶叶；保留轮作肥力修正、过熟护理分衰变、杂草/虫害/水分/肥力/季节/温室机制。
- **19 种深加工配方 + 4 种农资 + 17 种良种 + 立体仓库/冷库 + 14 期扩建**：
  - 全部配备独立 3D GLB 模型，支持加工厂 Lv.1–8、产线扩建、冷库（衰减 -75%）、每日仓储费、12 大客户商贸直供订单、Lv/XP、3 项每日任务、6 项永久成就、密码 `715202` 管理员调试台。
- **160 位具名真实账户交易者 + 50 档现货/期货 CLOB 撮合引擎**：
  - 现货保留每日 ±10% 涨跌停板与区域运费（`0%/5%/15%/4%`），期货取消单日涨跌幅限制、支持 `2x–33x` 杠杆、`7/14/30` 天强制到期实物交割、`0.50%` 日内强平费与 `5.00%` 交割违约强平费。
  - 完整支持 `MARKET`、`LIMIT`（`GTC/IOC/FOK/POST_ONLY`）、`STOP_MARKET`、`STOP_LIMIT`、STP 自成交防范、跨市场套利雷达、K线图（`1s/5s/10s/day` + MA5/MA15/量能/十字光标）、160 人生态查询面板（搜索/排序/角色筛选/分页）。

## 低频增量同步架构（Cloudflare Durable Objects）

- 每个玩家拥有独立 `farmId` 对应的 **SQLite 持久化 Durable Object (`FarmRoomDO`)**，所有时间、生长、工人、撮合、强平、交割逻辑全部运行在云端。
- **WebSocket Hibernation + `setWebSocketAutoResponse('ping','pong')`**：心跳零唤醒，无玩家在线自动休眠并设置 Alarm 托管。
- **按需订阅与差分合并 (`Δ-Sync`)**：
  - 在 3D 农田漫游时 **不推送** 50 档订单簿与 K 线高频数据，仅推送实际发生变化的地块、工人任务换标与提示。
  - 单次操作仅同步脏切片与脏地块（实测节省 >95% 流量）；160 人生态榜、历史日志/快讯、40 项定价因子均按需 RPC 查询。
  - 顶部 HUD 实时显示 `☁️ Δ-Sync · rev · B/s · 省XX%` 遥测指标。

## 目录结构

```text
nymy/
├── cloudflare.config.ts        # cf CLI Worker + SQLite DO + Static Assets 配置
├── scripts/
│   ├── glb-writer.mjs          # 纯 Node glTF 2.0 二进制与 PNG PBR 纹理生成器
│   ├── generate-glbs.mjs       # 生成全部 132 个 3D GLB 模型
│   ├── validate-glbs.mjs       # GLB 2.0 规范校验器
│   └── build-worker.mjs        # esbuild 打包 Cloudflare Worker
├── public/assets/models/       # 132 个 GLB 模型 + manifest.json
├── src/
│   ├── shared/                 # 配置、低频 Δ-Sync 协议、无 DOM 权威核心引擎
│   ├── worker/                 # Cloudflare Worker 入口 + SQLite FarmRoomDO
│   └── client/                 # Three.js 第一人称世界、控制器、GLB 加载/检视器、8 大模块终端 UI
├── js/matching-engine.js       # 原版 50 档 CLOB 撮合引擎（云端复用）
├── tests/                      # 26 项撮合测试 + 7 项云端核心与 Δ-Sync 测试
└── legacy/                     # 原版 2D HTML5 存档
```

## 本地开发与校验

```bash
npm install
npm run generate:glbs      # 重新生成 132 个 3D GLB 模型
npm run validate:glbs      # 校验全部 GLB 文件头/块/Bounds/三角形
npm run typecheck          # 客户端与 Worker 双重 TypeScript 严格校验
npm run build:all          # 构建前端 dist/ 与 Worker dist-worker/worker.js
npm test                   # 运行全部 33 项自动化测试
```

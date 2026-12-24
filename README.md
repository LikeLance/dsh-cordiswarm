# dsh-cordiswarm · CordiSwarm 2.0 蜂群工作台 for DeepSeek Harness

把 [CordiSwarm 2.0](https://github.com/LikeLance/CordiSwarm-2.0) 的界面与使用体验移植为 DeepSeek Harness 插件：沿用原版深空蓝视觉令牌（`#080e1b` 底、`#43d7ef` 强调色、探索者 `#59cbff` / 执行者 `#af96ff` / 验证者 `#54d5ad`），并接入 Harness 的真实会话服务，可以直接在面板里对话、查看轨迹、上下文与协作网络。

![CordiSwarm 工作台首页](docs/preview-home.png)

| 真实对话 | 协作网络 |
| --- | --- |
| ![真实对话](docs/preview-chat.png) | ![协作网络](docs/preview-network.png) |

![会话画布](docs/preview-canvas.png)

| 步骤展开 / 收合 | 模型与四档思考强度 |
| --- | --- |
| ![步骤展开与收合](docs/preview-steps.png) | ![模型与思考强度](docs/preview-models.png) |

## 安装

```powershell
# 从本地 tgz 安装并自动启用到 desktop profile
dsh plugin --profile desktop add .\dsh-cordiswarm-2.2.1.tgz

# 核对激活情况
dsh --profile desktop --dump-config
```

安装后重启 DeepSeek Harness，左侧边栏会出现 **蜂群工作台** 入口，点击即可进入。

卸载：

```powershell
dsh plugin --profile desktop remove dsh-cordiswarm
```

## 功能

- **三栏工作台**：左侧品牌 / 新会话 / 历史会话（搜索、置顶、收藏、状态筛选、按工作区折叠分组、行内置顶与收藏）/ 任务・成果・网络・设置入口；中间顶栏（全局搜索、活动任务、通知、监控）与主视图；右侧「实时监控 / 插件」栏（扫描环仪表盘、计数、活动任务、最新动态，或插件卡片）。
- **首页**：蜂群 Emblem、欢迎语、工作区选择、日常 Work / 科研 Work 两张模式卡、Composer（真实发送，选择模型与思考强度）、示例任务与元信息行。
- **真实对话**：点击「新会话」后发送内容，会通过 Harness `sessionController` 在 `.dsh/cordiswarm/workspace` 下创建真实会话；支持继续对话、停止生成、复制、思考折叠、工具调用折叠、Markdown / 代码块 / 表格渲染。
- **步骤展开 / 收合**：对话右上角「展开步骤 / 收合步骤」可一次展开或收合当前会话里全部「已思考」与工具执行行，单条步骤仍可独立点开。
- **思考过程可隐藏**：对话右上角「思考」按钮一键显示 / 隐藏助手回复中的思考过程，状态持久化到 `localStorage`；也可在「设置 → 外观 → 对话中的思考过程」或 `Ctrl+K` 命令面板切换。
- **模型与思考强度**：模型完全跟随 DeepSeek Harness（实时读取 Harness 模型目录与会话投影，Composer 只显示当前会话的真实模型，面板不会切换或改写模型）；点击模型菜单只调整当前模型的思考强度，按从高到低显示「元婴（极高）、金丹（高）、筑基（中）、炼气（低）」，切换后立即写入当前会话并记住选择。不同模型按自身支持的 reasoning efforts 动态映射（当前 `off / low / high / max` 依次对应 max / high / low / off）。
- **七段会话视图**：对话、轨迹、实验结果、上下文、集群协同、会话画布、记忆系统。
- **会话画布**：把每轮会话按「用户提问 → 思考 / 工具调用 / 状态 → 助手回复」排成可拖拽、可缩放的会话地图。支持节点拖动、画布平移、`Ctrl+滚轮` 缩放、适应视口、双击重置视野、点击节点在底部抽屉查看完整正文 / 工具参数与结果，以及「画布 / 时间线」双视图切换。
- **协作网络**：SVG 蜂群拓扑（队长、探索者、执行者、验证者、关联任务），节点可点击查看详情，运行中的链路带流动动画。
- **并行任务**：任务队列与并发槽位（默认 2，可调 1–8）；按「优先级 → 到达顺序」排队，自动 / 手动推进、阻塞、恢复、取消、重开；可关联会话。
- **实验成果**：记录指标（值、单位、基线、数据集、划分、备注），自动计算相对基线差值，草稿 / 已验证状态。
- **设置**：外观（深色 / 浅色 / 跟随系统、蜂群粒子开关、主页工作模式、对话中的思考过程）、调度（并发槽位、自动推进、队列统计）、数据（存储路径、清空活动日志）、关于。
- **其他**：Ctrl+K 全局搜索 / 活动任务 / 任务通知命令面板，Ctrl+Shift+O 新建会话；浅色与深色主题；容器查询自适应窄面板。

## 数据

- 会话列表、消息、思考、工具调用与模型目录全部来自 DeepSeek Harness 的真实会话与模型服务（`modelController.catalog()` / `sessionController`），本插件不复制、不改写会话日志。
- 并行任务、成果、设置、角色标注与活动日志由宿主侧保存在 `$DSH_HOME/cordiswarm/store.json`（`DSH_HOME` 默认 `~/.dsh`），原子写入。
- HTTP API 挂载在 `/api/cordiswarm`（同源前缀路由），并校验 Origin，拒绝跨站页面驱动本机数据。

### API 摘要

```text
GET  /api/cordiswarm/state
GET  /api/cordiswarm/chat/list
GET  /api/cordiswarm/chat/models
GET  /api/cordiswarm/chat/session?sessionId=
GET  /api/cordiswarm/chat/digest?sessionId=
POST /api/cordiswarm/chat/send          { sessionId?, text, model? }
POST /api/cordiswarm/chat/cancel        { sessionId }
POST /api/cordiswarm/chat/model         { sessionId, reasoningEffort }  # 仅调整当前模型的思考强度，模型不会被改写
POST /api/cordiswarm/tasks              { title, role, priority, sessionId?, notes? }
POST /api/cordiswarm/tasks/update       { id, action: start|complete|block|resume|reopen|cancel|delete|update, patch? }
POST /api/cordiswarm/tasks/schedule     {}
POST /api/cordiswarm/results            { name, value, unit, baseline?, dataset?, split?, note? }
POST /api/cordiswarm/results/update     { id, action: verify|draft|delete }
POST /api/cordiswarm/settings           { maxConcurrent?, autoSchedule?, effects? }
POST /api/cordiswarm/role               { sessionId, role }
POST /api/cordiswarm/activity/clear     {}
```

## 调度契约（沿用 CordiSwarm 2.0）

- 同一时间最多推进 `maxConcurrent`（默认 2）个获批运行，其余任务按优先级（高 → 普通 → 低）与到达顺序排队。
- 某个运行完成、取消或被阻塞时，空出的槽位自动交给下一个排队任务（关闭「自动推进」后需手动开始）。
- 人工阻塞的任务不会自动重试，必须点「恢复」重新排队；等待队列的任务被临时失败打断时保留原排队顺序，不连续重试。

## 视觉令牌

来源：CordiSwarm 2.0 `web/src/workbench-v2.css` 与 `WorkbenchShell.vue` 等组件样式。

- 深色主题：`--color-bg:#080e1b`、surface `#0a1120 / #0f1b31`，文字 `#eef4ff / #b6c4e0 / #8294b7 / #5b6d91`，强调色 `#43d7ef`。
- 角色色：探索者 `#59cbff`、执行者 `#af96ff`、验证者 `#54d5ad`，成功 `#54d5ad`、警告 `#f0b35e`、危险 `#ff7288`。
- 字体栈 `MiSans → Noto Sans SC → PingFang SC → Microsoft YaHei`，等宽 `JetBrains Mono`。
- 首页 Emblem 直接移植自原版 `WorkbenchShell.vue`；蜂群粒子背景移植自 `web/src/components/ui/SwarmParticles.vue`（角色色粒子 + 近距连线 + 鼠标轻推，`prefers-reduced-motion` 下渲染静态帧）。

## 目录

```text
dsh-cordiswarm/
├─ package.json        # dsh.bundle / dsh.client 声明
├─ cordis.patch.yml    # 向 profile 插入 cordiswarm 行
├─ index.js            # 宿主半身：HTTP API + 会话桥接 + JSON 存储 + 自动调度
├─ client.js           # 浏览器半身：sidebar.panellist + main 面板 + 全部视图
├─ icon.svg            # 蜂群徽标
└─ README.md
```

## 许可

MIT。视觉与交互概念致敬 CordiSwarm 2.0。
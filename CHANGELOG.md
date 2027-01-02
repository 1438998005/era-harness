# Changelog

本文件记录 era harness（Cline Chinese 减法改造版）的版本变更。
上游 Cline / Cline Chinese 的历史变更见其各自仓库。

## 3.112.0 — 2027-01-02

> 驱动语义增强版：借鉴 emuera-tty（MIT，未复制代码）落地 WAIT 连过、状态尾巴、
> 答案序列与 fsync 安全写；并修复代码审查发现的 4 处缺陷。

### 新增 · 驱动与自测语义（emuera-tty 借鉴）

- **WAIT 连过**：动作后若停在「纯 WAIT」（`isWaitInput=true`、无输入类型、无按钮），自动按 Enter
  连过至多 20 个并计入 `waits_passed`（emuera-tty `MAX_AUTO_WAITS` 的保守取值）。
  `era_verify` 的 `smoke`/`fuzz` 默认开启；`era_drive` 新增 `pass_waits` 参数显式开启（默认 false）。
  每一轮 Enter 都必须换来引擎的新 wait 事件才计入并继续——没换来就如实报告「连过停止」，
  不在无响应的引擎上盲按烧满上限。
- **状态尾巴**：`era_drive` 的 act 结果固定附「下一步等待」块（waiting for 一句话 + buttons 清单 +
  读数时刻），sync 结果附 waiting 一句话——不必再调一次 `state` 才知道下一步怎么给；
  缺 `isWaitInput` 字段的读数如实说，不当作已等待。
- **答案序列**：`era_verify` smoke/fuzz 的结果新增 `answers`（每步 `describeAction` 动作文本，不含连过步骤），
  报告新增「## 答案序列」段——BUG 报告把 seed（fuzz）与它一起附上，同引擎同游戏版本按序重发即等价重放本场景。
- **MCP `instructions`**：核心库 MCP server 的 initialize 响应携带八工具一句话用法与两个环境变量
  （`ERA_HARNESS_MCP_ROOTS` / `ERA_HARNESS_REFERENCE_ONLINE`）说明，任意 MCP 宿主开箱即会选工具。
- **fsync 安全写**（待修复清单 #316 销项）：全仓 9 文件 11 处「写临时文件 → rename」在 rename 前对句柄
  `fsync`（`storage/disk.ts`、更新器 `apply.ts`×3/`manifest.ts`、任务历史重建、vsix 下载器、
  `ClineFileStorage` 同步链、核心库 `gamekb/store.ts`×3 走新 `writeFileDurable`）——断电窗口不留
  「名字已换、内容还在页缓存里」的半截文件；配 `safe-write-fsync.spec.ts` 结构闸 + 行为闸双层防回归。

### 新增 · 测试闸

- `locales-keys.spec.ts`：双 locale 的 `common.json`/`common-misc.json`/`settings.json` 键路径集合相等闸（漏译/多键在这里红）。

### 修复 · 代码审查 4 处缺陷

- 连过判据收紧：`settled` 的 `state.isWaitInput` 兜底不能当连过依据（引擎卡住时会把
  20×settle 上限烧满、变相架空总时长预算），改为以「新 wait 事件」为准（见上）；
- `formatWaitingDescription` 对缺 `isWaitInput` 字段的读数不再误报为 WAIT；
- `era_drive` `pass_waits` 提示词改为「状态尾巴无论开关都附带」（原文案写成开关附带，与行为不符）；
- act 尾巴 buttons 补读数时刻 `buttonsAtMs`（读数纪律）。

### 重构

- `driver-session.ts` 超 20KB 源码闸 → 拆出引擎适配层 `driver-engine.ts`
  （`DriverEngine`/`sessionEngine`/事件领取与回放/跨调用记忆），主文件回到 18.6KB。

### 验证

- 插件 `test:update` 1,478/1,478 过（新增 `emuera-tty-44.spec.ts` 10 例、`locales-keys.spec.ts`、
  `safe-write-fsync.spec.ts` 8 例）；核心库 279 例 = 273 过/6 跳过/0 败（新增 `mcp-instructions.test.ts`）；
  `npm run gate` / `lint` / `check-types` 全绿。改动与数字以 gate 输出为准。

## 3.111.0 — 2027-01-02

> 交互驱动版：借鉴 agent-play-plugin（WTFPL，未复制代码）落地 `era_drive` 跨调用驱动会话、
> `era_verify` 的 `smoke`/`fuzz` 自测、启动观察终态复核、隐藏引擎窗口、共享读数措辞与输出预算/增量日志；
> 并修复代码审查发现的 7 处缺陷。

### 新增 · `era_drive` 跨调用驱动会话

- 新工具 `era_drive`（`action=start|act|sync|stop|status`，`act op=key|input|click|log`）：
  通过 `--CliDebug` 启动并保持引擎会话，动作后自动实时 `state` 复核并报告 `moved`/`settled`
  （未稳定标 `settled=false`，不当作成功回合），状态与画面双未变时按丢键重试一次；
  `sync` 只读不消耗回合；`log` 只返回自上次之后的差量。
- 会话按任务属主登记（每属主上限 2、全局上限 4），启动失败即放弃，任务中止/扩展卸载时清理；
  与 `run_game`/`era_verify` 经 `findBlockingRun` 双向互斥；子代理禁用；
  autoApprove 双函数硬闸（在 yolo 早退之前），审批卡片复用 `runGame` 的 `drive` 动作分支与中英文案。

### 新增 · `era_verify` 四模式与隐藏窗口

- `era_verify` 扩为 `parse | boot | smoke | fuzz`：
  - `boot` 取完 `log` 后再发一次实时 `state` 做终态复核，报告写「此刻状态 + 是否已移动」，
    未稳定按实时读措辞并提示先再读一次；`log` 读数单独记取回时刻。
  - `smoke` 到输入等待后按按钮/`inputType` 发一步动作；`fuzz` 按 `seed`（`mulberry32`）
    随机执行 `steps` 步（1–200，默认 12）。两者必须显式 `allow_progress=true`（会推进剧情并可能写 sav），
    审批文案写明；`timeout_seconds` 作为整次自测总时长预算，到点不再开新步骤并记 `time-budget` FAIL。
- 隐藏引擎窗口（`window.ts`）：按 PID 用 `EnumWindows` 枚举并隐藏全部可见顶层窗口（不依赖
  `MainWindowHandle`），`powershell.exe`→`pwsh.exe` 回退、`-EncodedCommand` UTF-16LE；
  隐藏失败只如实标注不影响结果；`parse`/`boot`/`smoke`/`fuzz`/`era_drive start` 均接入
  （`runHideWindow` 吞掉异常，避免跳过会话清理）。

### 新增 · 读数纪律、输出预算与增量日志

- 共享读数三件套（`reading-stamp.ts`）：非本次实时产生的读数必须注明来源、产生时刻与年龄，
  超过 15 秒判旧并显式警告；`Analysis.log`/`debug/console.log`/`run_game` 日志/`log_diagnose` 已接入。
- 输出预算（`output-budget.ts`）常量化画面/日志/note/输出尾上限，截断时如实标注省略的字符数与行数。
- 增量日志（`log-incremental.ts`）：`log_diagnose` 新增 `offset` 参数，与 `run_game` 日志段共用
  按字节 offset 的增量读（文件重写/缩短时自动从头读），并对齐 UTF-8 字符边界避免切开多字节字符。
- `NOTICE/NOTICE-agent-play.md`（WTFPL，来源与 commit 注明，未复制代码），`sync:notices`/`gate`/打包校验同步为五份声明；
  12 个提示词变体、`toolParamNames` 与领域提示同步登记 `era_drive`、smoke/fuzz 参数与读数纪律。

### 修复 · 代码审查 7 处缺陷

- `smoke`/`fuzz` 的 `timeout_seconds` 原先只约束启动等待，现以 `totalTimeoutMs` 约束全程；
- 隐藏窗口异常路径原先会跳过 `dispose` 或在启动后留下孤儿驱动会话，现统一走 `runHideWindow` 降级；
- 按字节 offset 增量读日志时可能切开 UTF-8 多字节字符并产生替换符，现回退到字符边界；
- `era_verify`/`era_drive` 互斥文案按底层会话区分（驱动会话不会自动关闭）；
- `boot` 报告 `log` 读数时刻不再借用终态复核时间；动作报告画面读数时刻独立于 `state`；
- `log_diagnose` 的 `offset` 只接受纯数字（不再被 `parseInt` 静默放宽）。

### 验证

- `npm run test:update` 1,457/1,457 过（75 suites，新增 6 个 agent-play 相关 spec）；
  `npm run gate` 全绿（核心库 277 例 = 271 过 / 6 跳过 / 0 败、工具登记 12 变体、5 份 NOTICE）；
  `npm run lint`、`npm run check-types` 0 错。

## 3.110.2 — 2027-01-01

> 数据增强版：内置指令手册多签名表解析（KB 08 #331）与 era-core snake 方言差集词表（KB 08 #332），
> `era_reference` 的签名与参数行覆盖面显著扩大。

### 内置指令手册

- 修复一页含多张签名表时只解析首张的问题（上游 `MATH_EXTENSION` 有 3 张表、`STRFORM` 有 2 张）：
  解析器新增 `parseSignatureTables` 收集全部签名表区间，正文剔除全部表区间；快照重生成后
  可检索名字 **731 → 740**、签名行 **575**，`SIN`/`COS`/`TAN`/`ASIN`/`ACOS`/`ATAN`/`FLOOR`/`CEIL`/`ROUND`
  与 `STRFORMCHECK` 的签名均可查到，`MATH_EXTENSION` 页正文与结构化字段一致。
- 解析器对「两张签名表紧贴（中间无空行）」加防御：第二张按新表解析，表头不再被当作数据行挂成重载
  （审查批补充，365 个上游缓存页实扫 0 例）。

### ERB 词表与 era_reference 参数行

- 词表扩为 **377 = Kotera 主表 332 + era-core snake 方言差集 45**（来源 `LaoBro/era-core@38a0ec9`，
  参数个数从引擎源码 `argumentTypeArrayEx` 推导）；12 条方言指令并入语句名表（`isOpcodeName` 可识别
  `CALLSTR`/`SETIMAGELAYER`/`TONEINPUTNF` 族等）。`era_reference` 的「参数个数（引擎词表）」行覆盖
  **170 → 183 条**（唯一名 297 → 341），`MATH_EXTENSION` 全部 13 个签名与 `STRFORMCHECK` 均开始出参数行。
- 新增生成器 `scripts/build-era-core-dialect.ts` 与生成物 `src/erb/tables/era-core-snake.generated.ts`：
  含 106 个方言键快照（85 函数 + 21 指令），测试钉 106 键全覆盖、与主词表不相交、抽样参数与源码一致；
  生成器重放零漂移（fresh clone 重跑逐字节一致）。
- 新增 `NOTICE-era-core-dialect.md`（Emuera 式宽松许可原文随包，许可引文与上游逐字一致）；
  `sync:notices` / `gate` / 打包校验同步为四份声明。

## 3.110.1 — 2026-12-27

> 修复版：全主题可见性彻查。修复设置页下拉选中项文字几乎不可见的问题，并补齐三套皮肤与「跟随编辑器」
> 模式下缺失的语义变量，覆盖下拉菜单、弹窗、提示、校验、横幅、diff、状态徽标等组件的文字/背景配对。

### 修复 · 全主题可见性

- 修复 `Select` 下拉选中项在朱红/金色高亮底上使用暗色边框色（`text-input`）作文字色导致几乎不可见的
  问题；选中/高亮态统一改用 `bg-list-hover text-foreground`，同时覆盖 `focus` 与 `data-[highlighted]`。
- `eraSkin.css` 新增共享派生块，把 shadcn 变量与 `--vscode-dropdown-*`、`--vscode-quickInput*`、
  widget/panel 边框、error/charts 状态色、`inputValidation`、`banner`、`debugTokenExpression`、
  `diffEditor` 等别名到皮肤已覆盖的变量，避免深色皮肤搭配浅色宿主时串用宿主色（白底白字/黑底黑字）。
- 三套皮肤显式补齐 `--vscode-errorForeground`、`--vscode-editorWarning-foreground`、
  `--vscode-charts-{blue,green,yellow,purple}`、`--vscode-inputValidation-*`、`--vscode-banner-*`；
  `theme.css` 的 `:root` shadcn 默认值改为跟随宿主 `--vscode-*` 并保留浅色兜底，新增
  `--color-cline-foreground`。
- `--accent` 回归品牌强调色语义（朱/朱/金），`ExpandHandle` 的浅色胶囊改走独立变量
  `--era-expand-bg`，不再与强调色耦合。
- 修正 `Popover`、`Alert`、`Badge`、`Button`、`Dialog`、`Slider`、`Switch`、`HoverCard`、
  `DiffEditRow`、`ReportBugPreview`、`HistoryView`、`ChatRow`、`ChatTextArea`、`ChatView`、
  `FocusChain`、`ActionButtons`、`FeatureSettingsSection` 等组件的错误 token、硬编码色与不匹配的
  前景/背景组合。
- 测试：`eraSkin.test.ts` 新增共享派生块断言、三皮肤 13 组前景/背景 WCAG 对比度 ≥ 4.5 校验与
  源码守卫。

### 验证

- `npm run check-types`、`npm run lint`、`npm run test:ui`（35 文件 209 例）全绿；三套皮肤
  30 组前景/背景对比度均 ≥ 4.5。

## 3.110.0 — 2026-12-26

> 功能版：全新东方 Project 主题界面。默认启用「博丽·朱夜」皮肤（另有「博丽·本殿白」「魔理沙·星夜」
> 与「跟随编辑器」），顶部常驻品牌栏，欢迎页纹章与副标题随皮肤切换；宿主右上角命令图标、活动栏
> 图标与侧栏内工具/设置图标整套换成东方纹章与朱/纸/金配色造型，同时保留原有功能轮廓与无障碍
> 标签。同批完成前端全面审查，修复深色皮肤下辅助文字对比度不足、展开把手与悬停态隐形等问题。

### 新增 · 东方 Project 皮肤系统

- 新增三套角色皮肤与「跟随编辑器」模式：默认 **博丽·朱夜**（暖墨梅黑 + 朱红）、**博丽·本殿白**
  （神社白 + 朱红）、**魔理沙·星夜**（女巫帽黑 + 星金）；选择结果写入本地存储，下次启动自动恢复。
- 皮肤样式独立到 `webview-ui/src/eraSkin.css`，覆盖 webview 内 `--vscode-*` 表面/按钮/链接/菜单与
  在用 shadcn 变量；切换时同步 `documentElement` 与 `body` 并派发 `era:skin-changed` 事件。
- 顶部新增 34px 常驻品牌栏（`EraBrandBar`）：品牌图标 +「era harness」+ 当前角色标签 + 换肤菜单；
  窄侧栏（≤320px）自动隐藏重复角色标签，防止溢出。设置、历史、Worktrees、MCP 配置等全屏子视图
  统一从品牌栏下方开始，避免遮挡重叠。
- 按钮默认前景色改用 `--vscode-button-foreground` token，修复浅色皮肤下按钮白字不可读。

### 新增 · 东方纹章与图标体系

- `TouhouMotifs.tsx`：按官方立绘造型重绘博丽灵梦纹章（白褶双翼红蝴蝶结、双飘带、多股「之」字
  纸垂御币、扇形御札、太极阴阳玉）与雾雨魔理沙纹章（软塌弯尖黑帽、白褶帽带、大白色蝴蝶结、
  白滚边帽檐、八卦炉与五角星弹）；另提供 `GoheiIcon`、`YinYangOrbIcon` 等通用纹样。
- 欢迎页 `EraLogo` 与 `HomeHeader` 副标题随皮肤切换（灵梦 / 魔理沙 / 通用文案），不再写死角色名。
- 宿主右上角 `view/title` 7 个命令图标改为固定彩色 SVG（`assets/icons/nav/`：新任务、MCP、历史、
  更新游戏、运行、调试运行、设置）；活动栏 `icon.svg` 改为单色灵梦蝴蝶结剪影（alpha mask）。
- `TouhouUiIcons.tsx`：新建朱/纸/金配色界面图标集，接入输入框（发送、增强提示词、`@`、`+`、润色）、
  工具卡片与工具组、命令输出、设置页 9 个页签与首页引导；保留原功能轮廓与 `data-testid` 等锚点。
- 欢迎页引导卡改朱红左条符纸样式；公告轮播默认折叠，改为手动展开或查看更新日志；价格徽章、
  IdentityBar 状态点与视图标题层级跟随皮肤 token；`CodeBlock` 补齐 `--era-hl-*` 语法高亮色表，
  行内代码色改走 `--color-preformat`。

### 修复 · 前端全面审查

- 深色皮肤下 `text-muted-foreground` 实际取到默认灰（对比度最低 3.13），改为各皮肤高对比辅助色。
- `--accent` 被覆盖成深底导致 `ExpandHandle` 黑三角与 `ghost/outline` 悬停、描边在深皮隐形；
  改回浅色语义并配深色前景。
- 品牌栏角色标签对比度 4.29 不足，新增 `--era-tag-fg` 变量（实测 5.2+）。
- 外部调用换肤时 `SkinPresetMenu` 的色球、名称与勾选状态过期，补 `era:skin-changed` 监听。
- 修「跟随编辑器」下品牌栏左侧空心灰圈；纹章渐变 ID 改 `useId()` 防多实例串色；命令执行卡片
  头部残留的灰色终端图标换为主题图标；`SuggestedTasks` 无效类 `text-gray` 改 `text-description`。
- 增强提示词按钮加载前后尺寸统一为 18×18，避免发送按钮抖动；发送按钮补 `role`、`tabIndex`、
  `aria-disabled`、`aria-label`（新增 `chat.sendMessage` 中英文键）与 Enter/Space 键盘发送。

### 测试

- 新增 `EraSkinComponents.test.tsx` 并扩充 `eraSkin.test.ts`：覆盖皮肤 CSS 关键变量静态闸门、
  外部切肤同步、换肤菜单点选/Esc、多实例纹章渐变 ID 隔离。

## 3.109.0 — 2026-12-23

> 功能版：设置 → 新手引导新增「插件功能导览」36 条，逐个说明 era harness 自己的按钮、开关与页面；
> 所有教程词条（入门文章、功能导览、内置知识、指令手册）新增「我还是听不懂，请你详细解释」
> 按钮，点击后跳回聊天页并把针对该词条的问题预填到输入框（不自动发送）。同批修复代码审查
> 发现的 ActionButtons 全局 Esc 误取消、价格断言时段依赖，以及 deepseek-flash 畸形 DSML
> 参数导致的 `requires_approval` 缺参重试提示。

### 新增 · 插件功能导览（36 条）

- 设置 → 新手引导新增「插件功能导览」标签：按侧栏右上角、空对话首页、输入框周围、对话里的
  按钮、设置页各标签、编辑器快捷入口分组讲解每个按钮/开关/页面的位置、作用、效果与使用时机，
  并支持搜索与分组筛选。
- 文案按纯小白口径撰写，标出「先不用管」项；导览数据独立成 `uiTourData.ts` 并带自动校验测试。

### 新增 · 教程词条「我还是听不懂，请你详细解释」

- 入门文章、插件功能导览、内置知识条目、指令手册导读的每张词条卡片末尾新增按钮：点击后
  切回聊天页，并通过 `pendingChatInput` 通道把该词条专属问题预填到输入框，由用户自行确认发送。
- 预填文案由 `explainPrompt.ts` 统一生成（含词条标题、所在位置与解释要求），不自动发送、
  不改文件；折叠卡片需先展开再点击。

### 修复 · 代码审查与本轮问题

- `ActionButtons` 的全局 Esc 监听改为仅在焦点位于组件内时生效，避免在其他输入框/弹窗按 Esc
  误触发取消任务；补 `ActionButtons.test.tsx` 4 例。
- `ModelQuickSwitchMenu` 价格断言改为 `within` 限定到对应来源行，消除 DeepSeek 峰价时段
  与静态价撞车导致的时红时绿。
- DSML 解析容错：支持漏写 `parameter name=`、漏写 `parameter`、只剩 `|name>` 片段三种畸形开参数
  （带白名单与 `openParam` 守卫），修复模型已给 `requires_approval=false` 却报「without value for
  required parameter 'requires_approval'. Retrying...」的问题。
- `ExecuteCommandToolHandler` 不再因缺少 `requires_approval` 参数报错重试；仅显式 `false` 视为
  无需批准，缺失或畸形一律按需要批准继续（安全默认）。
- 回归：`test/toolcall/fixtures.json` 新增 4 例畸形参数回放，`test/update/ai-approval.spec.ts`
  新增源码守卫。

### 验证

- 双端 `tsc` 0 错；`webview-ui` 33 文件 199 用例全绿；`test:update` 1346 例、`test:free` 72 例、
  `test:toolcall` 70 例全绿；`npm run package` 与 `npm run vsix` 成功产出
  `era-harness-3.109.0.vsix`。

## 3.108.0 — 2026-12-23

> 功能版：纯小白向中文新手引导（5 步首启 + 倒计时关闭确认）、设置页「新手引导」标签
> （内置知识条目 8 条 / 指令手册导读 27 条 / 入门与口上 / 术语表，专属知识库联动）、
> 聊天侧空对话起手卡与无工作区发送门控；落地后代码审查修复 8 项（校验首帧竞态、
> 关闭按钮 inert、引导身份与自动批准联动、引导后重复弹身份框、完成态保存失败提示等）。

### 新增 · 首启新手引导（面向不懂 AI / 代码的口上作者）

- `EraOnboardingView` 扩为 5 步：认识它 → 工作区目录 → 权限与边界 → 选择身份 → 配置模型；
  首次启动自动出现（沿用 `welcomeViewCompleted` 生命周期，不新增持久化字段）。
- 右上角醒目关闭按钮；点击弹 10 秒倒计时确认（默认聚焦「继续看完（推荐）」，倒计时结束前
  「确认关闭引导」不可点）；每步底部与关闭确认框都写明以后重开路径：
  设置（era harness 面板右上角齿轮）→「新手引导」→「重新打开新手引导」。
- 配置校验结果同步推导，未填密钥时不会闪出「已有可用的模型配置，直接进入」；保存完成态失败
  时在引导页给出可读提示。
- 身份步骤选「权限全开」与聊天身份选择器共用同一套自动批准逻辑（切回普通身份恢复原档位）；
  引导里选过身份后，进入空对话不再重复弹身份选择框（`sessionStorage` 一次性标记）。

### 新增 · 设置 → 新手引导与内容浏览

- 新标签「新手引导」：重新打开引导、当前工作区状态与「选择游戏文件夹…」、专属知识库只读
  列表（状态徽标 + 刷新 + 跳转「专属知识库」标签）。
- 三类原创中文浏览：入门与口上（基础必读 / 口上入门 / 术语表）、8 条内置知识条目白话版、
  27 条 `tutorial/*` 指令手册导读（支持搜索与分组筛选）。
- 所有内容为原创中文摘要，以 2026-12 开发工程与内置手册为基准并逐条写核验说明；示例角色号
  与台词占位脱敏。

### 新增 · 聊天侧工作区门控与起手卡

- 空对话欢迎页新增 `BeginnerQuickStart` 起手卡（三步说明 + 示例句 + 打开引导入口）。
- 未打开工作区文件夹时：输入框占位改为提示并锁定发送（`InputSection`），
  `useMessageHandlers.handleSendMessage` 增加第二道门控，`WorkspaceGateBanner` 提供
  「选择游戏文件夹…」与「查看新手引导」按钮。

### 修复 · 代码审查（8 项）

- 引导首帧校验竞态、关闭按钮位于 `inert` 容器外、引导选身份未联动自动批准、引导后重复弹
  身份框、完成态写入失败静默、设置入口文案位置不准、列表 key 可能为 `undefined`、
  `WorkspaceGateBanner` 误用 `role="status"`（改 `role="region"`）。
- 顺带修正：`FeatureTip` 里已不存在的 `/compact` 改为 `/smol`（中英两份 `common.json`）。

### 验证

- 双端 `tsc` 0 错；`webview-ui` 全量测试 29 文件 185 用例全绿（新增 `identity` /
  `useIdentity` / `CloseOnboardingConfirm` / `GuideSection` / `workspaceGate` /
  `useMessageHandlers` 测试，重写 `EraOnboardingView` 测试）；`npm run lint` 全过；
  `npm run package` 与 `npm run vsix` 成功产出 `era-harness-3.108.0.vsix`。

## 3.107.0 — 2026-12-21

> 功能版：免费渠道 2026-12-21 复核同步（#326）——Muse Ember 1.1（限时免费到期）与 Beam 1.0
> 出池，Solar Mini 4.5 入池第 7 位、INTELLECT-4 入池第 9 位；OpenRouter `:free` 快照 11 → 14。
> 无新增设置项；池仍 24（OVH 15 + Kilo 9），带图链 4 → 3。落地后代码审查订正（#327）只改
> 注释 / 测试口径与知识库索引。同日项目自有代码与 A 类知识条目转为 MITNC-1.0（上游
> Apache-2.0 / MIT 与 CC BY-NC 4.0 数据许可保持不变，见 `LICENSE` / `LICENSE-APACHE` 与 `NOTICE/`）。

### 变更 · 免费池 2026-12-21 同步（#326）

- 移除已失效的 Muse Ember 1.1（限时免费 12-15 到期：Kilo 免费行整行消失 + POST 404，
  OpenRouter `:free` 同步消失，只剩付费行）与 Beam 1.0（`reflection/beam-contributor`：
  Kilo 免费行整行消失 + POST 401 `PAID_MODEL_AUTH_REQUIRED`，付费行更名
  `reflection/beam-1.0-501b-a23b`，OpenRouter 端点 404）。
- Solar Mini 4.5（`upstage/solar-mini-4-5-free`）入池接第 7 位、INTELLECT-4
  （`prime-intellect/intellect-4:free`）入池接第 9 位（2026-12-21 用户裁定，暂算合成分
  76.5 / 74.8，均零实弹）；池规模保持 24（OVH 15 + Kilo 9），带图链 4 → 3。
- OpenRouter `:free` 快照 11 → 14（Muse Ember 出；INTELLECT-4、Toolcall Fast（CDM 不收）、
  GLM 5.3、GLM Latest 别名入）。
- 回归：test:free 期望表 / 死项清单 / 带图链 / 快照断言全套同步，test:update 快照 14 项；
  `free-router.ts` 输出上限注释不再引用已出池的 Muse Ember。

### 变更 · 许可证转为 MITNC-1.0（2026-12-21）

- 项目自有代码与 A 类知识条目改为 **MITNC-1.0（MIT + NO CLAUDE，source-available，非 OSI 开源）**：
  根 `LICENSE` 换成 MITNC-1.0 全文并附许可范围声明，`package.json` / 核心库 `package.json` 及
  两份 lockfile 根条目的 `license` 改为 `SEE LICENSE IN LICENSE`。
- 上游 Cline / Cline Chinese 派生部分仍按 **Apache-2.0** 授权，原根 `LICENSE` 完整保留为
  `LICENSE-APACHE`；`src/erb/` 上游移植代码与词表仍为 MIT（本库修改按 MITNC-1.0 发布），
  内置指令数据与 B 类知识条目仍为 CC BY-NC 4.0。
- 根 `NOTICE/` 三份声明与核心库同源声明、根 / 核心库 `README.md`、`CONTRIBUTING.md` 同步更新，
  明确 MITNC-1.0 不追溯撤销历史版本已授出的 Apache-2.0 权利。

## 3.106.1 — 2026-12-13

> 修补版：**`era_reference` 查询输出补「参数个数（引擎词表）」行**；**修复 UTF-32 文件被误判编码**
> （含写回路径会按「原编码 CP932」误写的隐患）；**发布卫生**（安装包不再携带死链与 webview 构建
> 配置）。核心库新增引擎口径的 ERB 解析地基（未接线，对既有工具行为零影响）。

### 新增 · era_reference 参数个数行

- 指令查询（插件 `era_reference` 与 MCP `lookup_reference` 共用同一实现）在签名之后补一行
  权威的参数个数：`参数个数（引擎词表）：NAME：N 个／N–无上限 个（变长）`。数据来自引擎口径
  词表（emuera-lsp / Kotera，MIT；新增 `NOTICE/NOTICE-emuera-lsp-port.md` 声明随包）。
- 该行**只认条目签名表里的名字**——交叉引用别名（如 SAVEDATA 页挂的 GETTIME）不会把别的
  函数的参数个数印到无关页面；404 条手册条目里 170 条带行。
- 词表与手册确有出入的 3 个名字（POWER / RESUMETEXTBOX / SAVENOS）不输出该行，宁缺勿错。

### 修复 · UTF-32 编码判别

- 带 `FF FE 00 00`（UTF-32LE）BOM 的文件此前按 UTF-16 截断、再落 CP932 兜底，读出乱码；
  带 `00 00 FE FF`（UTF-32BE）BOM 的会被误判成 `cp932`，**更新器按「原编码 CP932」写回**。
- 现在 BOM 探测按引擎口径区分全部四种 UTF-16/UTF-32 形态，逐码位解码（非标量落替换符并如实
  标记）、截断按 4 字节对齐；聊天侧读取同步支持 UTF-32LE/BE。落盘编码集合不变（仍只有
  UTF-8 / CP932），不新增 UTF-16/32 写出。

### 修复 · 发布卫生（#315）

- 指令手册快照不再携带死链：教程条目里有 13 处指向文档作者本机的 `file:` 协议绝对链接
  （3.106.1 首次出包时随 bundle 带了出去），解析层现在把这类链接剥成纯文字；在线取回的页面
  走同一入口，一并生效。生成器 `--offline` 重渲染时的「抓取时间」改为继承上次 meta
  （原先写成运行时刻，等于谎报）。
- 安装包不再混入 webview 构建配置：`tsconfig*.json` / `tailwind.config.mjs` / `components.json` /
  `update-center.html`（源码入口，非运行时读取的 `build/` 产物）共 6 个文件排除出包；
  webview 运行时只读 `build/`，两份入口产物有反向保护不得误排。
- README 补「分发边界」声明（不携带任何游戏内容）；知识条目声明的 A 类许可补标 Apache-2.0
  （与代码同许可，2026-12-13 项目所有者裁定），B 类仍 CC BY-NC 4.0；许可表补知识条目行
  （A 类 Apache-2.0 ／ B 类 CC BY-NC 4.0），代码行的例外括注写明指令数据与知识条目两个目录。
- 出包链路加了三道闸：手册数据逐字段不得含 `file:` 死链（核心库测试）、`dist/extension.js`
  产物扫描（死链 / 本机路径 / 私有片段，含 `\uXXXX` 转义形态）、`.vscodeignore` 分发边界
  （webview-ui 根目录每个文件必须被排除）。脏产物从此出不了 `npm run package`。

## 3.106.0 — 2026-12-13

> 功能版：**解析验证（era_verify mode=parse）改读完整诊断源并加入基线比对**。此前它只读
> `Analysis.log` 的最后约 9999 条，对主树 `ERB/` 的改动是盲的（#312）；现在诊断来自引擎输出流与
> `debug/console.log` 完整转储，默认 `baseline=auto`：首次运行记录基线，之后只报相对基线新增 /
> 消失的警告。落地后自查审查修复了基线可靠性（#317–#320）。核心库警告分类补两类（#313）；
> 引擎会话输出缓冲加上限（#314）。新增工具参数：`era_verify` 的 `baseline`（auto / record / off，
> 仅 parse 模式）。基线文件写在扩展全局存储的 `verify-baselines/` 下，不进游戏目录。

### 新增 · 解析验证（era_verify mode=parse）

- 完整诊断源（#312）：诊断取自引擎输出流（边到边聚合）或 `debug/console.log` 完整控制台转储，
  `Analysis.log` 降为兜底并在报告里标注「不完整，只有尾部窗口」。过期转储按修改时间识别，
  强杀 / 崩溃留下的上一次转储不会被当成本次结果。
- 基线比对（#312）：新增 `baseline` 参数。`auto`（默认）首次记录基线、之后只报新增 / 消失；
  `record` 强制重建；`off` 不比对、回显全量警告池。身份 = 分类 + 级别 + 归一文件 + 归一消息，
  消息里内嵌的行号一并归一——被引用文件上方插一行不会批量误报。报告新增诊断段（来源、规模、
  级别分布、条数最多的类别）、基线段（新增 / 消失 / 未变与样本）和结论行。
- 警告分类补两类（#313）：`%%中的表达式结果不是字符串` 与 `case…selectcase` 不再落入「未归类」，
  真实工程的未归类占比由 90% 降到约 43%。
- 引擎会话输出缓冲加上限（#314）：文本 2 万行 / 4MB、事件 1 万条，超限淘汰最旧并在输出开头标注；
  等待输入 / 对话框 / 状态这类行为事件不淘汰。

### 修复 · 基线可靠性（#317–#320）

- 解析没跑完（超时 / 崩溃 / 被中止）时不再把残缺结果记入基线或用于比对（#317）：此前一次被
  中止的运行会污染基线，之后每次完整运行都误报大量「新增」，且不会自愈。
- 基线读写失败不再让整次验证报错（#318）：诊断照常返回，报告注明原因。
- 基线文件「读不出来」与「内容损坏」区分处理（#319）：读不出来（被占用 / 无权限）时跳过比对、
  不覆盖；内容损坏才自动重建。
- 报告新增结论行（通过 / 未通过 / 无法判定）；审批卡片如实区分「首次记录 / 比对 / 重建 / 关闭」
  并注明会写基线文件（#320）。

## 3.105.1 — 2026-12-12

> 修复版：外部审查报告核查后的加固批（#304–#309），以及第二轮自查（#311 R1–R10）。
> 无新功能；对外行为只朝「少丢数据、少误判、少误写」方向变化。版本号仍按仓库惯例走补丁位。
> 发布流程：市场发布段停用（README 声明不上架，过去仍会推送且缺密钥会让 Release 失败），
> GitHub Release 仍附 `.vsix`。

### 修复 · 任务历史

- 读取 / 备份 / 修复三分离（#304）：纯读取只回四态且绝不写盘；修复前按原始字节备份并回读校验，
  备份失败即中止；一条都重建不出来时不写盘，不再用空索引覆盖原件。
- 写入改为意图合并（#306）：所有写操作声明 upsert / patch / delete / keepOnly / dropNonFavorites，
  在跨进程文件锁内重新读盘再合并，两个窗口不再互相覆盖；索引损坏时拒写。
- 重建保留元数据（#311 R5）：沿用旧索引的 ULID 与收藏位，不再每次重建都换新 ULID、取消全部收藏。
- 锁加固（#311 R7）：陈旧阈值 10s → 60s，锁内写入持有者 token，释放前比对，避免回收慢盘上的
  活锁或删掉别人重建的锁。
- 重建命令源码格式修正（#311 R10）。

### 修复 · 编码与读取

- UTF-16 截断按 code unit 对齐，代理对整对丢弃；UTF-8 正好切在字符边界时不再白丢 1 字节并误标有损
  （#311 R8）。三入口（核心库 / 更新器 / 聊天读取）判码保持单源（#304）。

### 修复 · 上下文预算

- 预算估算按码点计：CJK 1 token/字、ASCII 4 字符/token、其他 2 字符/token，替换原先统一 2 字符/token
  的 CJK 低估（#311 R3）。
- 系统提示与工具定义本身已占满预算时不再截断历史并持久化 `deletedRange`，只记录 `skipped`（#311 R4）。

### 修复 · 任务生命周期

- 取消后注销消息状态：清掉 800ms 合并窗口里挂起的写，避免迟到写把已删任务的 `ui_messages.json`
  和历史条目写回（#311 R6，限本窗口）。

### 修复 · 其他

- A1 三入口统一判码、`readTextFile` 截断不再把整段开头解成 CP932 乱码（#304）。
- G4 按最终计划评估：接受上游删除函数时不再静默漏报（#311 R1）。
- 标签扫描判据只认 `.erb` / `.erh`，CSV 变短不再触发整树扫描（#311 R2）。
- 首启按当前 provider 校验凭据（#307）；模型元数据转换单源（#308）；通用工具清单单源；
  NOTICE 随包分发（根 `NOTICE/` 副本 + gate 校验，避开 `.vscodeignore` 对 `packages/**` 的排除）。
- 多根工作区知识库按各自的根比对版本（#308）；取消流程逐项清理，单项失败不再拖垮其余释放。
- gate 在 Windows 上不再因 `process.execPath` 含空格被 shell 截断而永久假红。

## 3.105.0 — 2026-12-08

> 功能版：免费渠道 2026-12-07 复核同步（#290）与 2026-12-08 池同步（#299）；2026-12-10
> 池同步（#301）；**AI 审批**——手动批准与全自动之间的过渡档
> （#289）；**预置 MiniMax provider**（国内 / 国际双入口，#288）；各家模型清单更新（智谱
> GLM-5.4、腾讯云 TokenHub 增三款、硅基流动移除 Xing4.0-29B，#290 任务 4）；AI 审批落地后
> 审查修复批（#291–#298）。新增设置项：AI 审批开关（聊天审批弹窗内，默认关）；MiniMax
> provider（入口下拉、独立密钥、可作辅助模型、快速切换菜单条目）。

### 变更 · 免费渠道复核同步（#290）

- 移除已下线的 Flint v1.0（两源免费清单整行消失，POST 404）；Beam 的渠道 id 由已失效的
  `reflection/beam-free` 改为 `reflection/beam-contributor`（仍在池尾垫底）；池 25 → 24。
- OpenRouter `:free` 快照 10 → 12（Flint v1.1 顶替 v1.0，新增 flint-latest 别名行与
  scaledown/toolcall）。候选 Flint v1.1 / Tinsel Alpha 已完成取证（裁定结果见下方 #299）。
- 回归：test:free 期望表 / 死项清单 / 硬规则下标全套同步，72/72。

### 变更 · 免费池 2026-12-08 同步（#299）

- 移除已下线的 ERNIE 5.5 Flash Preview（Kilo 免费清单整行消失 + POST 404，OpenRouter
  `:free` 变体同步消失）。
- Flint v1.1（`recursive/flint-v1.1:free`）入池排第 9 位（v1.0 的直接换代，2026-12-09
  用户裁定；暂算合成分 63.8，实弹后按系数微调）；池规模不变，仍 24（OVH 15 + Kilo 9）。
- OpenRouter `:free` 快照 12 → 11（ERNIE `:free` 变体从官方清单消失；相对 v3.104.0 净
  10 → 11）。候选 Tinsel Alpha 改为不再跟进。
- 回归：test:free 期望表 / 死项清单 / 快照断言全套同步，test:update 快照 11 项。

### 变更 · 免费池 2026-12-10 同步（#301）

- 移除已下线的 Particle-1（Kilo 免费清单整行消失 + POST 404，OpenRouter `:free` 变体同步
  消失，只剩付费行）。
- Muse Ember 1.1（`meta/muse-ember-1.1:free`）入池接第 7 位（2026-12-10 用户裁定，暂算
  合成分 76.5；⚠️ Meta 官方写明限时免费至 2026-12-15，到期后运行时 listing 门控自动出链，
  下个版本复核后移除）；池规模不变，仍 24（OVH 15 + Kilo 9），带图链仍 4。
- OpenRouter `:free` 快照成员换位（Particle-1 出、Muse Ember 1.1 入）仍 11（相对 v3.104.0
  净 10 → 11）。
- 回归：test:free 期望表 / 死项清单 / 带图链 / 快照断言全套同步，test:update 快照 11 项。

### 新增 · AI 审批（#289）

- 开关打开后，原本会弹审批的操作先交 AI 审查：普通操作直接放行、不弹窗；有风险的转人工，
  并在审批卡片前留一行理由。已勾选的自动批准项照旧直接放行，不花审查费。
- 审查者跟随「提示词增强」辅助模型（未配置则用主模型）；审查超时 / 输出无效 / 请求失败
  一律转人工，绝不静默放行。
- 三类操作永不交给 AI：启动游戏与 era_verify、超出身份范围的写入、命令权限闸强制人工的
  命令与 MCP 服务器信任。
- 审查输入只含用户指令与待审操作本身，不含工具结果与项目文件；读文件 / 搜索 / 列目录只送
  「读什么」，不送读到的内容；操作内容超出审查上限时不送审，直接转人工并说明原因。
- 放行在聊天里不留痕（与其它自动批准一致），每次判词写入审计日志。开关默认关（实验性），
  只为减少确认疲劳，不替代安全确认。

### 新增 · MiniMax provider（#288）

- 国内站（默认）/ 国际站双入口下拉（两站独立控制台、各自建钥）；2 款内置模型
  （MiniMax-M4 / MiniMax-M3.1-Flash，默认 M3.1-Flash）；模型列表在线同步；
  思维强度四档（官方不提供「关闭」，未设置即官方默认 max）；人民币静态成本估算。
- 请求侧：输出上限用官方 `max_completion_tokens`、流式末块带 usage、只发 `tools`
  （官方无 tool_choice）；可作辅助模型，快速切换菜单新增条目。
- 真实 Key 冒烟由用户执行（七项对账）。

### 变更 · 各家模型清单更新（#290 任务 4）

- 智谱 BigModel：新增 GLM-5.4（1M 上下文 / 128K 输出 / 多模态，价格同 5.3 档，强制思考），
  14 → 15 款；思维强度说明文案同步为「GLM-5.3 / 5.4 系」。
- 腾讯云 TokenHub：新增 glm-5.4 / minimax-m4 / step-5，16 → 19 款。
- 硅基流动：移除已下架的 Xing4.0-29B，17 → 16 款（选中过旧 id 的用户按未知 id 兜底，
  不再估费）。
- DeepSeek / MiMo / Kimi 清单未动；各家默认档未动。

### 修复 · AI 审批落地后审查修复批（#291–#298）

- #291：审查限额放宽到单字段 24,000 / 明细 32,000 字符；仍超出的操作不再送审，直接转人工
  （此前被截断的残缺内容照送审，审查者放行的是没看全的内容）。
- #292：读文件 / 搜索 / 列目录类操作不再把读到的内容送审。
- #293：转人工时先摘掉转圈的半截审批卡（此前会出现「半截卡 + 提示行 + 审批卡」三张）。
- #294：转人工提示行文案理顺；请求失败的原始报错只进审计，不再进聊天。
- #295：审查机制拆出可单测的纯模块，输入上限真正执行。
- #296 / #297：AI 放行的判词并入工具出错时的审计记录；AI 放行「派发子代理」与「日志诊断」
  时聊天里补一条记录，不再隐形；MiniMax 业务码注释改如实；更新合并的推荐模型维持
  GLM-5.3（5.4 待实测后再切）。
- 回归：test:update 1125 → 1209（本批 +84 = MiniMax 三份 spec 36 + AI 审批两份 spec 45 +
  「解释」2 + TokenHub 清单 1）、webview vitest 120 → 134（AI 审批弹窗 6 + MiniMax 面板 7 +
  快切 1）。

## 3.104.0 — 2026-11-29

> 功能版：免费渠道 2026-11-28 复核（#279）；**审批卡片「解释」按钮**（#280）；**预置硅基流动
> SiliconFlow provider**（国内 / 国际双入口，#281）；落地后审查修复六项（#282–#287）；订正
> 3.103.5 小节的扩池前池规模（#278）。新增设置项：硅基流动 provider（入口下拉、独立密钥、
> 可作辅助模型、快速切换菜单条目）。

### 变更 · 免费渠道复核（#279）

- 移除已下线的 Dots3-Note（Kilo 与 OpenRouter 两源免费清单整行消失，POST 404）；
  Beam 1.0 渠道回归、重回池尾垫底（待实弹复测）；池仍为 25 项。
- Particle-1 登记输出上限按两源 listing 同步为 943,718；OpenRouter `:free` 快照 12 → 10。
- 回归：test:free 期望表 / 死项清单 / 带图链全套同步，72/72。

### 新增 · 审批卡片「解释」按钮（#280）

- 手动审批时，待审批卡片下方出现「解释」按钮，点一下让 AI 用白话说明这一步做什么、
  有什么影响（3–5 条要点，批准 / 拒绝后随卡片消失）。只解释不执行、不替用户决定；
  解释期间「批准 / 拒绝」照常可用。
- 跟随「提示词增强」辅助模型，不写入对话历史、不打断审批。

### 新增 · 硅基流动 SiliconFlow provider（#281）

- 国内站（默认）/ 国际站双入口下拉（两站独立控制台、各自建钥）；17 款内置模型
  （官方定价页与模型页逐行核对）；模型列表在线同步（请求带 `sub_type=chat`）；
  标准价静态成本估算。
- 请求侧：输出上限按官方建议预留 10k 缓冲自动夹紧（下限 4K）、不发思考参数、
  不回传历史思维链；可作辅助模型，快速切换菜单新增条目。
- 国内站面板带邀请入口（链接 / 邀请码 / 二维码）。真实 Key 冒烟由用户执行。

### 修复 · 落地后审查六项（#282–#287）

- #282：在线同步补 `sub_type=chat` 过滤——此前不带该参数会返回全部类型，
  嵌入 / 生图等非对话模型混进模型下拉。
- #283：输出夹紧补 4K 下限（输入逼近窗口时不再静默不发 max_tokens）；输入估算不再把
  图片 base64 当文本（此前一张大截图会把输出预算打穿）；下一轮预算参考上一轮真实用量。
- #284：usage 改为流结束后产出一次（兼容端点重复回传累计 usage 时不再翻倍）。
- #285：「解释」的 MCP 审批带上工具参数（此前只给工具名，AI 解释不了这步在干什么）。
- #286：硅基流动缺 Key 提示按入口给建钥页（国际站不再误指国内站）。
- #287：两处一行加固（「解释」错误提示的归属守卫；工具标签表改 `Object.hasOwn`）。
- 回归：test:update 1063 → 1125（本批 +62 = 三任务 48 + 审查修复 14）、
  webview vitest 104 → 120（解释 7 + 面板 8 + 快切 1）。

### 订正（#278）

- 3.103.5 小节与源码注释里的「扩池前池规模 19」实为 17（取 v3.103.4 的测试断言）。
  3.103.5 的发布页正文仍是旧数，以本文件为准。
- 设置目录生成物补同步 `eraHarness.ui.hideBuiltinChatOnStartup` 条目（此前漏生成）。

## 3.103.5 — 2026-11-24

> 功能版：免费池按「外部强度 70% + 实弹 30%」合成分全池重排并扩池 17 → 25（#267），
> 移除已下线的 North Mini Code（#266）；OpenRouter 免费快照刷新（#268）；Qwen 工具方言
> 归一（#269）；**预置腾讯云 TokenHub（按量）与 Coding Plan（套餐）双 provider**（#270）；
> 落地后审查修复七项（#271–#277）。新增设置项：腾讯云两家 provider（广州/新加坡双线、
> sk- 与 sk-sp- 分槽、可作辅助模型、快速切换菜单两条目）；Coding Plan 支持手填模型名。

### 新增 · 免费池全池重排扩池 17 → 25（#266–#268）

- 池按合成分降序重排（OVH 15 + Kilo 10），池首 DeepSeek-V4.1-Flash-1017；新增 9 项
  （2026-11-17 前后上线的免费模型），移除已从 Kilo listing 消失且 POST 404 的
  North Mini Code；OVH 输出上限全部换端点实证值。
- OpenRouter `:free` 快照刷新 12 项（消失 3 项、新上榜 3 项）。
- 回归：test:free 期望表 25 项 + 合成分非递增 + 两条硬规则断言，72/72。

### 新增 · 腾讯云双 provider（#270）

- 「腾讯云 TokenHub」按量：广州（默认）/新加坡双线下拉（两地密钥不通用）、16 款内置
  模型（官方文档逐页核对）、混元思考三参（`reasoning_effort` / `thinking.type` /
  `preserved_thinking`——工具定义在系统提示时按官方要求手动开启）、⛔ 绝不发
  `tool_choice:"required"`、DeepSeek 系峰谷计价（北京时间工作日峰段整单 ×2）、模型列表在线同步。
- 「腾讯云 Coding Plan」套餐：固定 lkeap 域、sk-sp- 专属 Key（与按量不互通，缺 Key 不回落）、
  按请求计费金额恒 0、默认 `tc-code-latest`（Auto）、支持手填官方模型名。
- 事实源与接线图见知识库 28；真实 Key 冒烟由用户执行（收窄三项）。

### 新增 · Qwen 工具方言归一（#269）

- Flint / Laguna XS 2.1 探针吐出的 `<tool_call>名<arg_key>k</arg_key><arg_value>v</arg_value></tool_call>`
  完整块一趟还原为标准工具调用（带闭合、工具名过既有白名单），工具参数不再全空。
- 回归：qwen-arg-dialect.spec.ts 6 用例（登记 SPECS）。

### 修复 · 落地后审查七项（#271–#277）

- #271（P1 硬阻塞）：tencent-provider.spec.ts 20,733B 超 20KB 闸门（`--worktree` 不扫
  untracked 所以 lint 未拦，staged 必拒）→ 拆三份（request / provider / handler），
  全部远离闸门；顺带修空转断言与标题笔误。
- #272：辅助模型面板补腾讯云两家 + 智谱套餐模型表（新纯模块 aux-provider-catalog.ts），
  按 AUXILIARY_SUPPORTED_PROVIDERS 派生期望的元测试防复发。
- #273：TokenHub 思考强度界面默认档 medium → high（官方混元默认，/1823/132252）；
  请求侧不变（未设置档位仍不发送）。
- #274：混元「窗口含输出」三款（hy4-flash / hy4 / hy3）请求侧夹紧输出（复用
  clampBigmodelOutputTokens；纯输入窗口模型按目录值发，08 #82 裁定不变）。
- #275：在线同步回的未知模型不再继承默认档的「窗口含输出」能力位与混元价（不再多扣
  输入预算、不再按混元价估费）。
- #277：免费池三处注释口径更正（合成分系数、分数与单源表一致、权重敏感性重算结论）。
- 回归：test:update 1049 → 1063（handler 级 10 用例 + 目录守门 3 + 未知模型 1）、
  webview vitest 100 → 104（默认档 / 手填 / 快切菜单 ×2）。

## 3.103.4 — 2026-11-14

> 修复版：本批 #256–#265 共十项——更新/回滚事务一致性三处（#257，P1）、编辑器写回编码纪律
> 两条 + 复审补两处（#258/#264/#265）、ripgrep CP932 第二遍漏搜（#259）、权限守卫 fail-open
> 两处（#261）与 clineignore 终端侧早退（#262）、免费池移除已下线的 Crouton Alpha（#256，
> 池 18 → 17）、UTF-16BE 奇数长度解码（#263）、core 显式声明 zod 依赖（#260）。
> 其中 #257–#263 来自 GitHub issue #1/#2（外部贡献者审查，已逐条对码核实：证实 9 条、
> 半证实拆细 2 条、证伪 1 条未改）。无新设置项、新 UI 入口或新增候选。

### 修复 · 更新/回滚事务一致性（#257，GitHub issue#1）

- 流式归档的 overrides 写入挪进与归档写入同一个 try：任一写失败都走同一条回滚路径并返回
  结构化失败报告（原实现写在 try 之外，写到一半失败会停在半合并状态且不触发回滚）。
- 撤销更新恢复 state-before 的口径与 `readState()` 对齐：接受 schemaVersion 1 与 2
  （service 已写 v2，原实现只认 1，撤销后报「格式不认识」）；manifest.status 改在状态
  恢复成功后才落 "rolled-back"（原顺序会让二次撤销被「已撤销」早退，返回假成功）。
- 自动回滚与手动路径同口径：全部恢复成功才标 "rolled-back"，部分失败保持 "applying"
  可重试（原实现无条件标记，堵死重试）。
- 回归：撤销/回滚类用例自 apply.spec.ts 拆至 apply-rollback.spec.ts（仓库 20KB 单文件
  门禁），新增 4 用例（overrides 注入失败须回滚、v2 state-before 可恢复、
  状态恢复失败保持可重试、自动回滚失败后重试真实还原）。

### 修复 · 编辑器写回编码纪律（#258 + 复审 #264/#265，GitHub issue#1）

- 拒绝修改（revert）按 open() 捕获的原始字节还原磁盘：编码/BOM/行尾原样，CP932 原文件
  不再被宿主的 UTF-8 保存毁掉。
- 保存后先对权威文本做目标编码往返检查：CP932 表示不了的字符如实检出、降级 UTF-8 带
  BOM 并出 note（原实现只看磁盘字节，编辑器已按 CP932 落盘的 `？` 检不出来，静默丢字）。
- 权威文本改用保存后的文档文本（#264）：formatOnSave 等保存时改写文档的行为不再被编码
  重写抹掉，finalContent 与磁盘保持一致。
- open() 的 create 分支清空 originalBytes（#265，防御性对齐，无外部可见行为）。
- 回归：diff-encoding.spec.ts（编辑器替身）6 用例：revert 逐字节还原、emoji 降级 + note、
  正常编辑零打扰（mtime 不动）、formatOnSave 保形、create 清 originalBytes。
  真实 VS Code GUI 复核另行执行。

### 修复 · ripgrep CP932 第二遍漏搜（#259，GitHub issue#2）

- 首轮触发 4000 行截断后不再跳过 `--encoding shift-jis` 第二遍；且截断场景下第二遍独有的
  文件前置展示（按惯例追加尾部会被 500 条上限整段吃掉）。eraTW 工程的无 BOM CP932 文件
  在宽 regex 下不再静默漏搜。
- 顺带修正原集成测试 CP932 fixture 的字节构造错误（`Buffer.from` 默认 UTF-8 会把 0x83
  写成 0xC2 0x83，磁盘上不是 CP932 字节）。
- 回归：test:ripgrep 新增截断用例（4500 行全命中构造必截断）。

### 修复 · 权限守卫与 clineignore（#261/#262，GitHub issue#2）

- `CLINE_COMMAND_PERMISSIONS` 设置了但 JSON 解析失败 → 一律拒绝（reason:
  `config_parse_error`），不再被当成「未配置」全放行；命令解析抛错（如不完整的 `${`）
  同样保守阻断，不再按空结构放行。三态（未配置放行 / 合法配置生效 / 坏配置拒绝）各有
  回归测试钉住。
- `validateCommand` 删除「无 .clineignore 就早退放行」：探测到 Emuera 工程后注入的内置
  备份目录规则（`_备份/` 等）同样约束终端读文件命令（cat/type/get-content），与 file
  工具侧同口径，消除「file 读被拦、终端 cat 放行」的不一致。
- 回归：command-permissions.spec.ts 4 用例、cline-ignore.spec.ts 3 用例。

### 修复 · 其他

- 免费池移除已下线的 `stealth/crouton-alpha`（Crouton Alpha，#256，与 #255 同型）：池
  18 → 17（OVH 9 + Kilo 8），带图链首位顺延为 Dots3-Note；pinned 用户不再单链 100%
  失败；死项清单增补防回池；相关过时注释一并同步。
- `era-harness-core` 显式声明 `zod ^4.6.7` 直接依赖（#260）：原先靠 MCP SDK 传递解析，
  换严格包管理器或 SDK 改 peer-only 即断。
- UTF-16BE 奇数长度解码补 swap16（#263）：损坏/截断文件开头部分读出正确文本 + 尾部
  替换符（原实现 BE 字节按 LE 解，整段乱码）。
- 验证：`check-types` 0 错误；test:update 1012 / test:free 72 / test:ripgrep 12 /
  core 192 项 0 失败（1 项环境条件跳过）；dist 重打（产物 grep 无 `crouton`）。

## 3.103.3 — 2026-11-11

> 修复版：免费池移除已下线的 Beam 1.0（KB 08 #255，池 19 → 18）；vsix 打包排除
> `tsconfig.tsbuildinfo` 构建缓存。无新设置项、新 UI 入口或新增候选；
> 池首由 Beam 顺延为 Qwen3.8-27B（上下文窗口 262,144）。

### 修复 · 免费池移除已下线候选（#255）

- `reflection/beam-free`（Beam 1.0）渠道已下线（2026-11-10 用户确认；旁证：v1.4 批次三次实弹
  44 轮全部无有效响应），从 `FREE_POOL` 移除，池 19 → 18（OVH 9 + Kilo 9）。
- pinned 到 Beam 的旧配置不再单链 100% 失败：会得到「不在免费模型池中（可能已下线或已转付费）」
  的明确错误与恢复按钮；自动路由不再把请求白烧进死渠道。
- `test/free` 结构性元测试同步：18 项 deepEqual、Set 去重 18、Kilo 计数 9、尾五项切片、
  `FREE_POOL.length 18`；池首断言改钉 `Qwen3.8-27B`（窗口 262,144，继续防「窗口写死回 free 分支」）；
  死项清单增补 `reflection/beam-free`——再入池即红（与 #229 Laguna 同型）。
- `webview-ui` 池首注释同步；dist 重打（产物 grep 无 `beam-free`）。
- 验证：`check-types` / `test:free`（72）/ `test:update`（996）全绿。

### 修复 · 打包

- `.vscodeignore` 新增 `**/*.tsbuildinfo`：TypeScript 增量构建缓存属构建期产物，运行时无用
  （实证 3.103.2 的 vsix 混进了根目录 `tsconfig.tsbuildinfo`）。

## 3.103.2 — 2026-11-09

> 修复版：免费候选启用**原生 function calling 通道**（KB 08 #254），消除只会走原生工具的候选
> 在 XML-only 工具协议下的零工具空转；附「关于」页贡献者主页链接。
> 无新设置项、新 UI 入口或新池成员；自动路由与其它 provider 仍走 XML 工具协议。

### 修复 · 免费候选零工具空转（#254）

- XML-only 工具协议与原生 function calling 模型不兼容，只会走原生工具的候选在实弹中
  零工具空转（序 4 Glyph Cluster 29 轮）。
- `free-pools` 新增 `nativeTools` 能力标记（仅 stealth / glyph-cluster，按 listing
  `supported_function_calling` + 原生探针实测才声明）与 `supportsFreeNativeTools` 精确 ID 查询。
- `Task` 仅 free + 白名单精确命中时启用 `enableNativeToolCalls`；自动路由与其它 provider 保持 XML。
- generic variant 新增 `use_native_tools`，按 `context.enableNativeToolCalls` 在 native / XML
  两版 TOOL_USE 间切换。
- `ClineToolSet.getNativeTools`：description 可能是函数，先解析再判空，避免 generic 工具集
  被整片过滤成空。
- 补 `test/free`：白名单只认实测候选 + 双通道切换元测试。
- 验证：`check-types` / `test:free`（72）/ `test:update` 全绿；序 4 两轮实弹均原生命中
  `search_files`（17 唯一文件、集合相等），定稿 93。

### 新增 · 关于页与 README

- 贡献者名单补充主页链接（Mishu：GitHub / jihulab；qirchen421：GitHub / GitGud）；
  署名由 `qrchen421` 更正为 `qirchen421`；README 与设置页「关于」同步。

## 3.103.1 — 2026-11-09

> 修复版：focus-chain 的 `task_progress` 请求计数提醒文案拼写修正（KB 08 #252，P3）。
> 无行为语义变化：提醒触发阈值、注入时机与分支逻辑一字未动。

### 修复

- `src/core/task/focus-chain/prompts.ts` 的 `FocusChainPrompts.apiRequestCount` 模板修正
  `recommended` 的拼写（原词漏写一个 `m`，继承自 fork baseline `8a252a07`，
  在长对话 ≥10 次 API 请求时注入给模型）。
- `test/update/diagnostics-and-retry.spec.ts` 新增 #252 结构性元测试：正向钉住 `strongly recommended`、
  负向断言错拼不得回归（错词用字符串拼接构造，保证全仓 grep 无该字面量）。

## 3.103.0 — 2026-11-08

> 功能版：免费模型池补入 `liquid/lfm-3-1.7b:free`（18 → 19 项）；设置页模型池新增
> 「默认列表 / OpenRouter 列表」二选一的**列表切换**（原第三个并列 radio 已移除）。
> ⛔ OpenRouter 列表**不是第三个渠道**：`openrouter/free` 是 OpenRouter 官方 Free Models Router
> 被 Kilo 网关收录的虚拟路由器行，请求仍发到 Kilo 网关、无需账号或密钥；虚拟路由器不入静态池，
> 两个渠道的列表与自动路由行为不变。#241 实弹硬门槛本轮暂不纳入（实弹未测完），不废止历史裁定。

### 新增 · 免费池与定序

- 池 18 → 19（OVH 9 + Kilo 10）：新增 `liquid/lfm-3-1.7b:free`（262144 / 8192、纯文本、推理模型）。
- 按「社区评价（排除 Kilo Leaderboard 一切用量/占比）+ AA 榜单 + 代码/工具/工程能力榜单」定序为 **#16**，
  其余 18 项相对顺序逐字不动；AA 模型页 404 标「未列」而非 0 分；池首、带图链首位与隐私开关计数不变。
- 可用性门禁：OVH 池内 9 项逐个 POST 全 200；Kilo 新项零凭据 200 / cost=0；`openrouter/free` 20/20
  成功、7 次落到池外独有免费模型（推翻「两虚拟路由器均零增量」，`kilo-auto/free` 零增量不变）。

### 新增 · 列表切换与 OpenRouter 免费模型清单

- 表格上方二选一切换；切到 OpenRouter 列表即写既有布尔设置 `freeUseOpenRouterRouter`
  （默认 false，proto 字段号 276 / 220），保留「自动路由 / 指定模型」两个原有入口；
  **推理链路与配置字段零改动**：`free.ts` / `state.proto` / proto 转换 / `providerUtils.ts` /
  `ErrorRow.tsx` 逐字不动；`models.proto` 只新增展示清单 rpc 与响应 message，不碰设置字段。
- 清单经新增 `ModelsService.refreshOpenRouterFreeModels` 由 **host 侧代拉**官方公开
  `/api/v1/models`（无需 Key）：生产 webview CSP 只允许扩展源，直连会被拦；host 侧走
  `@/shared/net` 代理感知 fetch、4 秒超时、成功 10 分钟 TTL / 失败 60 秒冷却。
  展示 `:free` 变体的模型名 / 上下文 / 视觉；**清单来源三态**（实时成功 / 回落旧缓存 /
  回落内置快照）由 `stale` + `fromSnapshot` 区分，UI 分别提示，⛔ 不把旧缓存谎报成内置快照。
  ⛔ 清单只用于展示，不进 `FREE_POOL`、不参与候选链。
- 列表明确写出「**不是顺序路由**」：上游单次请求内部随机选模型、不按优先级依次尝试、
  不可复现、可能命中清单外模型；无「指定」列、渠道列标「上游随机」；隐私开关开启时禁止切入。
- 请求仍为 `openrouter/free` 单候选、复用 Kilo 客户端、跳过 `FREE_POOL` 与四道门、
  **失败不自动回落**；带图请求明确拒绝；请求 ID 与响应体真实 `model` 双字段可查。
- 中英双语文案写明风险（能力排序失效、提示词可能流向会收集数据的上游、请求仍经 Kilo 网关）。
- 按 20KB 闸门把路由模式拆成 `src/core/api/providers/free-router.ts`、清单数据层拆成
  `src/shared/openrouter-free-models.ts`（两个单一职责小模块）。

### 修复 · 代码审查

**第一批（6 项）**

- 三态互斥贯穿 handler 与错误恢复：路由模式下屏蔽旧 `pinnedModelId`，避免「已吐内容后断流」带上
  pinned 恢复标记；`ErrorRow`「切回自动路由」改为原子清两个字段。
- 不再静默清空隐私开关；隐私开关开启时列表切换的 OpenRouter 选项禁用并显示冲突提示。
- `getModel()` 在路由模式直接返回路由器候选，不读实例残留的 `activeCandidate`；修正渠道链路文案误导。

**第二批（8 项，2026-11-08 只读审查回归）**

- 清单来源三态：`OpenRouterFreeModelsResponse` 新增 `stale`，`fromSnapshot` 收窄为「无缓存、回落内置快照」；
  回落旧缓存不再谎报内置快照，UI 分别提示「上次成功读取的清单」与「内置快照」。
- host 缓存 / TTL / 冷却 / in-flight 去重抽成不依赖 `Controller` 的纯状态机
  `openrouter-free-models-cache.ts`，快速切换与多窗口不再并发打官方端点。
- `parseOpenRouterFreeModels()` 定价归一（数字 `0` / `"0"` / `"0.0"` 等价判零），
  `:free` 后缀为主判据、缺失或非对象 `pricing` 保守放行。
- 列表说明改为按切换条件渲染；双语文案清理「第三个并列选项」残留与上下方位词，
  `free-router.ts` 错误提示统一为「切回默认列表」。
- hook 首帧只显示「读取中」，不闪假的「内置快照」警告；表格按来源渲染两种回落提示。
- `test/update` 接线断言从「只查标识符」升级为纯状态机行为测试；新增 hook / 表格组件行为测试。
- CHANGELOG 本节与 KB 07 §7.9、索引 README 口径回贴实现。

### 验证

- `test:free` 70/70、`test:update` 995/995、`test:ui` 93/93、`test:toolcall` 66/66；
  `check-types` / `lint`（含 20KB 闸门）通过、`read_lints` 0。
- 版本号沿用 **3.103.0**；本批改动已重打 `dist/extension.js` / `webview-ui/build/` 双产物
  并重新生成 `era-harness-3.103.0.vsix`，做**一次本地提交**；
  ⛔ 未推送、未发布、未同步、未打 tag。
- ⛔ 未做人工截图复核与实弹复测；实弹评分卡 v1.2 与 18 行打分表本轮不动、不升版本。

## 3.102.3 — 2026-11-07

> 修复版：知识库 08 **#249–#251** 三条一次性销项，并经一次独立代码审查补齐 2 个 P0 回归与防御性边缘。
> 没有新的提供商、工具或设置项。⛔「reasoning-only 不算一次成功响应」的裁定与 `sawContent`
> 判定语义不变，自动路由 failover 行为也不变。

### 修复 · pinned 错误重复显示与裸 JSON（#249）

- `ErrorRow` 删除 raw API error 回显：`ClineError.serialize()` 的结构化 JSON 只作 `ClineError.parse()`
  的数据，不再作为可见文本渲染。
- `ChatRow` 恢复「失败原因始终渲染」：重试后 `ErrorRow` 不渲染时，卡片仍保留原因；
  `case "error"` 分支改传 `message.text`，让 `say=error` 也走解析单源。
- 「切回自动路由并重试」按钮的标记判定改为三来源分别检测，避免 `||` 短路漏判（#243）。

### 修复 · 只输出 reasoning 的模型被判空响应（#250）

- 空停归因收敛为 `composeFreeEmptyStopMessage()` 单源：只收到思考内容时报「只返回了思考内容，
  未产出正文或工具调用」，真零 chunk 仍报「返回了空响应」。
- catch 路径（上游断流）同样按该归因改写，原错误保留在日志；⛔ reasoning 不计入 `sawContent`、
  不改 streak 归零口径，仍按可切换失败处理。
- `composeFinalError()` 清理 detail 尾标点，避免拼出「。）。」。

### 修复 · 内部恢复标记带进 UI 文案（#251）

- 4 处 `error_retry` 载荷改消费 `stripPinnedRecoveryMarker()` 剥离后的 `visibleErrorMessage`；
  ⛔ `ask("api_req_failed")` 与 `streamingFailedMessage` 保留标记，保住 #243 恢复按钮。
- `stripPinnedRecoveryMarker()` 增加运行时类型防护，非字符串返回空串。

### 验证

- `test:free` 48/48、`test:update` 984/984、`test:ui` 80/80、`test:toolcall` 66/66；
  `check-types` / `lint` 通过。
- `npm run package` 重打 `dist/extension.js` 与 `webview-ui/build/`。
- ⛔ 未做人工截图复核与实弹复测；序 1 `Beam 1.0` 仍按评分卡 §5 留 `—`，不重新打分。

## 3.102.2 — 2026-11-07

> 修复版：`search_files` 被方言残片吞进 `path` / `file_pattern` 后，守卫阻断并空转重试（知识库 08 **#248**）。
> 没有新的提供商、工具或设置项。守卫仍拒绝执行，不把残片剥掉再跑。

### 修复 · search_files 方言残片收口（#248）

- DSML 竖线补上 U+2502。粘连的 `</│｜｜DSML｜｜参数名>`（没有 `parameter` 关键字）能关上当前参数。
- 提前收口只作用于 `path` / `absolutePath` / `file_pattern`：遇到下一个已知参数，或当前工具闭合时切片，并剥掉值尾的一个未知闭标签（如 `</文件>`）。`regex`、`content`、`diff`、`command`、`task_progress` 不截断。
- 守卫的竖线类与解析器对齐。漏网的 U+2502 残片仍阻断，不会变成一次静默空搜索。

**回归**：`test:toolcall` 66/66，`test:update` 984/984。本版打包的 prepublish 会再跑 `check-types`、webview 构建与 lint。

## 3.102.1 — 2026-11-07

> 修复版：3.102.0 指定模型与失败提示的收口（知识库 08 **#243–#247**）。
> 没有新的提供商、工具或设置项。连续失败只提示，不退避、不阻断重试、不自动换模型。

### 修复 · 指定模型切不回自动路由（#243）

- 四个入口（自动路由单选、清除指定链接、表格里再点已选模型、失败弹窗「切回自动路由并重试」）清空时改写**空串**。
- `setApiConfiguration` 仍跳过 `undefined`；host 侧把 `pinnedModelId` 并入显式删除清单 `apiConfigurationFieldsToClear`，空串会从磁盘删掉。

### 修复 · 指定模型风险告知改为按语言单语（#244）

- 推翻 3.102.0 #242 的「强制中英双语」。`zh-CN` 只留中文，`en` 只留英文；`freePinnedRisk` / `freePinnedConfirm` 的 key 不变。
- 因果保留：指定后候选链长度为 1，429、区域封锁、超时、空响应与 5xx 都无法 failover。

### 修复 · 已答完仍被记成未使用工具（#245）

- `noToolsUsed` 的结束提示照旧注入。mistake 计数收口到 `shouldCountNoToolsUsedAsMistake`：有实质文本或思考就不计错。
- 主循环尾部不再对同一轮无条件 `consecutiveMistakeCount++`。零文本且零思考的空转仍会计数并熔断。

### 修复 · 合法的 task_progress 被记成方言修复（#246）

- 系统提示未改：工具标签内部的 `<task_progress>` 仍是合法参数。
- 这类块单独记入 `taskProgressInTool`，不进 `totalRepairs`，也不推高 #87 的字数阈值。正文里独立成段的清单仍按原口径剥离并计数。

### 修复 · 连续同因失败没有累计提示（#247）

- 计数放在按 `taskId` 索引的进程内 Map。重试会重建 Task 实例，实例字段会把 28 次失败永远显示成 1。
- 同一错误签名连续达到 **3** 次时，重试卡片上方出现升级提示。只提示：不退避、不禁用重试、不自动切换模型、不清 `pinnedModelId`。
- 签名会抹掉 request id、URL 与长数字，保留 429/500 这类短状态码，避免把不同错误合成一条。
- 流正常结束但没有助手内容时，用稳定文案记入同一条计数，并只在本轮确实产出了助手内容时归零。诊断包头部增加「连续同因流式失败」小计，0 条也写出。

**回归**：`test:update` 984/984。本版打包的 prepublish 会再跑 `check-types`、webview 构建与 lint。

## 3.102.0 — 2026-11-06

> 功能版 + 修复版：知识库 08 待修复清单 **#236–#242 全量实施**（4 批一次性完成），
> 并经一次独立 review 补齐 3 处边界漏接线；含免费池「指定模型」、辅助配置收窄、
> `execute_command` 失败判定与设置页滚动重裁。

### 新增 · 免费模型池「指定模型」（#242）

- 模型池每行增加「指定」单选；存**真实上游模型 ID**（不是显示名 / 数组下标），全局一份、不分 plan/act。
- 指定后候选链钳制为长度 1，绕过 #241 池序与自动 failover；设置页**中英双语常驻**风险告知，
  写清 429 / 区域封锁 / 超时 / 空响应 / 5xx 都无下一个模型可切换。
- 失败后提供「切回自动路由并重试」按钮，**点了才切、绝不自动切**；链空 / 未发请求使用专用报错，
  不再出现「已尝试 0 个候选」的自动路由文案。
- `providerUtils` 按指定模型真实 ID 取 contextWindow；快捷切换菜单不显示指定模型。

### 修复 · 判定层（#238 / #239）

- **#238**：`execute_command` 的 `exitCode` / `signal` 经 `CommandExecutionMeta` 从 `CommandExecutor`
  透传到 `ToolExecutor`，由 `commandOutcomeFromMeta()` 单源覆写 outcome；审计 `AuditOutcome` 仍五态，
  新增 `suspect` 只进诊断包「疑似静默失败」小计、不计入工具失败数。用户取消分支同样不再记为 `ok`。
- **#239**：`ToolExecutor.handleCompleteBlock()` 前置通用防线拦截畸形工具标签残片，复用
  `dialect-guard.ts` 单源归因（疑似工具标签未闭合 + 实际参数 + 正确写法示例），参数快照与示例
  在生成处即经 `scrubSecrets` 脱敏；正常搜索结果零改动。

### 修复 · 配置层（#237）

- 提示词增强 / 子代理两套辅助配置统一收窄为「只选 provider + 模型」：密钥与思维强度跟随
  **所选 provider 对应的主 API 配置**（例如子代理选 DeepSeek，即用主 DeepSeek 的 Key 与思维强度档，
  哪怕当前主模型是别家）。`isAuxiliaryConfigured` 改为「显式选了受支持 provider 即生效」。
- 思维强度按 provider **各存各的**：新增 5 个 per-provider 槽（DeepSeek / MiMo / 智谱 / 智谱计划 / Kimi），
  由 `PROVIDER_REASONING_EFFORT_KEY` + `resolveReasoningEffort()` 单源驱动设置页写、请求侧读与测试期望。
- 旧独立字段（`enhanceApiKey` / `subagentApiKey` / 旧 `*ReasoningEffort` / `*MoonshotApiLine`）
  仅为兼容存量存储而保留，解析 / 请求 / 诊断摘要 / UI 四处一律不读；推翻 3.101.0 #217 的独立配置裁定。

### 修复 · 池序与可观测（#241 / #240）

- **#241**：免费池按定稿 1–18 重排，仅把 NVIDIA 家族 4 项移到 #15–18（Super VL 末位隔离），
  其余 14 项相对顺序不动；带图链由 `filter(vision)` 派生，首位 `stealth/crouton-alpha`。
- **#240**：诊断包新增按模型分组的健康度表（工具调用/错误、命令调用/失败、解析修复、疑似静默失败），
  **只做展示层聚合，零路由改动**。

### 修复 · 设置页布局（#236）

- 免费模型设置页撤销「凑满一屏」的 `flex h-full / flex-1 min-h-0` 高度链与辅助区 `max-h-[40vh]`
  自滚容器，改由 `TabContent` 承担**唯一主滚动**；模型池表格保底可见 **10 行**（单源常量
  `FREE_POOL_MIN_VISIBLE_ROWS`），内滚只在表格区域生效。

### review 修订

- pinned 中途断流补恢复标记（原地改 message、保留 error 类型/stack；`context-exceeded` 刻意不加）；
- #239 回显从「只截断」改为真正脱敏并订正不实文案；
- 用户取消命令补 `cancelled` 判定；`lastCommandMeta` 清理移到 `finally`。

### 工程

- 7 条每条均补行为 / 结构性 / 元测试，全部追加进已登记 spec（未新增独立 spec 文件，无假绿）。
- proto 号段：`models.proto` 270–275、`state.proto` 214–219（5 个 effort 槽 + `pinned_model_id`）。
- 双产物按 production 形态重打（host 13,603,200 B、webview 5,930,573 B）。

**回归**：`check-types`（含 protos）0 错、`test:free` 38/38、`test:update` 959/959、
`test:toolcall` 58/58、`test:ui` 80/80、`test:webview` 80/80；提交后树复跑
`test:free` 38/38、`test:update` 959/959 仍全绿。

**已知项 / 人工验收**：#236 矮视口（<800px）可视行数、连续下滚无断点与 plan/act 两形态需人工截图验收；
#242 恢复按钮建议在真实 429 / 超时场景实弹点一次；#239 正则误伤面（通用参数名 + 闭标签任意位置命中）
属判据口径变更，待用户裁定后再收窄；#234 Moonshot 多轮 `reasoning_content` 仍待真实 Key 实弹回放。

## 3.101.0 — 2026-11-05

> 功能版：Kimi（月之暗面 / Moonshot）接入 + 提示词增强/子代理各一套独立模型配置；
> 同批完成免费池修池 18 项、#214–#235 review 修复，以及主仓库回迁 GitHub（jihulab 降为备用渠道）。

### 新增 · Kimi / Moonshot provider（#218）

- 双入口（`api.moonshot.cn` 默认 / `.ai`）、在售 3 款模型、在线模型同步、`reasoning_effort` 三档。
- 快速切换菜单补 Kimi（#222）。

### 新增 · 独立模型配置（#217）

- 提示词增强与子代理各一套独立模型配置：跨厂商、平铺字段、agent YAML 覆盖优先级。
- 主模型为免费档时，辅助模型设置区常驻（#224）。

### 修复 · 配置与模型分派

- **#230**：辅助配置「清空 / 跟随主模型」改为显式删除（`AUXILIARY_CONFIG_KEYS` 单源 + `clearApiConfigurationFields` 真删通道）。
- **#233**：`*ModelInfo` 分派改按 proto 类型映射表（Oca 不再 TypeError、Aihubmix 不丢 `temperature`、补 `lite_llm` 漏转）；symmetry 测试重写 + `model-info-proto-mapping` 元测试锁三方一致。
- **#235**：free 辅助不残留主配置密钥 / 入口；合并顺序抽 `mergeApiConfigurationCaches` 单源。
- **#232**：在线同步竞态加 `requestId` 代际守卫，旧响应 / 旧错误不覆盖新结果。
- **#231**：`MoonshotProvider` i18n key 去掉 `settings.` 叠层；测试改真实 locale 查表 + `MISSING_I18N_KEY` 哨兵 + 元测试防同类。

### 修复 · 交互、模板与免费池

- **#214 / #215**：MiMo 官方模板通用 `</parameter>` 收口保护区参数 + 用户可见报错品牌化。
- **#216 / #221**：首启「右侧聊天不是插件」必须确认模态（焦点锁 + `inert`，键盘不可绕过）。
- **#229**：免费池 21 → 18 项——移除 6 个死项、新增 3 条真实免费行、排除 2 个虚拟路由器、按社区评价权重重排（Nemotron 3.5 Super VL 池首）。

### 仓库与发布渠道

- 主仓库回迁 `github.com/1438998005/era-harness`（删库重建后从 jihulab 推回脱敏历史），jihulab 降为单向代码镜像 + 备用 Release 渠道。
- `package.json` 的 `repository.url` 与 `scripts.vsix` 的 `--baseContentUrl` / `--baseImagesUrl`、README 友情链接说明、关于页文案与「Release 页面」链接同步改指 GitHub。
- 更新器逻辑零改动：`RELEASE_SOURCE_ORDER = ["github","jihulab"]`、`scanSources()` 逐渠道独立限时扫描、两个下载按钮互不兜底（D41 的②/③继续生效）。
- GitHub 侧因删库重建，15 个旧 Release（v3.87.1～v3.91.12）及其资产已清空；本版是重建后的第一条 GitHub Release，jihulab 侧保留完整历史。
- 校验口径两套不混用：GitHub 用 `assets[].digest`，jihulab 用同一 Release 里配套的 `<vsix>.sha256`。
- 已知项：#234 Moonshot 多轮 `reasoning_content` 仍待真实 Kimi Key 实弹回放（本批对 #234 行为零改动）。

### 工程

- `biome lint` error 清零（`useConst` / 未用参数 / 未用导入）+ format / organizeImports 归一。

**回归**：`check-types`（含 protos）0 错、`test:update` 922/922、`test:ui` 80/80、`test:free` 27/27、`test:toolcall` 58/58；宿主与 webview 双产物已重打。

## 3.100.0 — 2026-11-04

> 功能版：新增发送按钮旁的**提示词增强**、资源管理器**右键「添加到聊天」**与**内置聊天窗口治理**；
> 同批修复 6 个 BUG（#208–#213，覆盖 `attempt_completion` 幂等判重、右键静默丢事件、异步回填覆盖、
> 401 退避取消时序、ask 终态集合），并把两处带取消/超时/重试的宿主逻辑下沉为可测纯函数、补为真跑行为测试。

### 新增 · 提示词增强（#207 / #210）

- 发送按钮旁新增「增强提示词」：调用模型改写输入框内容，再点一次可撤销；改写失败/断网时保留原文。
- `useEnhancePrompt` 用 `latestInputRef` 比对，异步结果回填前若用户已中途编辑则**丢弃过期结果**（#210）。
- 接线：`ui.proto` 增 `enhancePrompt` RPC + 宿主 handler + 契约 `shared/enhancePrompt.ts` + hook + ChatTextArea + en/zh-CN i18n。

### 新增 · 资源管理器右键「添加到聊天」（#209）

- 文件 / 文件夹 / 多选右键生成 mention 注入输入框。**先 `showWebview(true)` 再等待侧栏可见**，修正侧栏未打开时静默丢事件；超时给 WARNING。
- 编排抽为纯函数 `shared/addToChatFlow.ts` 的 `runAddResourcesToChat()`，测试真跑调用顺序 / 超时告警 / 多选拼接 / 尾斜杠。

### 新增 · 内置聊天窗口治理

- 右栏（内置 Chat/Copilot）开着时启动自动关闭辅助侧栏、设置项可切换、首启弹窗只出现一次。

### 修复

- **#208（P1）**：`attempt_completion` 判重查整段历史会吃掉「用户反馈后继续任务」的第二轮结论 → 判重收窄为「最后一份完整结论之后没有 `user_feedback`」（`shouldSkipDuplicateCompletionResult()`）。
- **#211 / #213（P2）**：401 退避在取消 / 超时后仍发请求 → 循环与等待处显式检查 `signal.aborted`；重试循环下沉纯函数 `fetchChecksumWithRetry()`，等待后再查一次 signal 堵住「等待期间被取消仍再发一次 fetch」的残留洞。
- **#212（P3）**：ask 门控终态集合漏 `new_task` → `TERMINAL_ASKS` 补齐，与 `taskBusy.ts` 同口径。

**回归**：`check-types`（含 protos）0 错、`test:update` **863/863**、`test:ui` 61/61、`test:free` 26/26、`test:toolcall` 56/56；宿主与 webview 双产物已重打并 grep 终验。

## 3.99.1 — 2026-11-04

> 修复版：免费模型页的滚动条收进模型池表格内部，页面其余部分固定不滚（修正 3.99.0
> 引入的整页滚动）；随附 README 鸣谢署名纠正与「友情链接」小节。

### 修复 · 免费模型页滚动条内收

- `apiProvider=free` 时打通 `ApiConfigurationSection → ApiOptions → FreeModelProvider` 条件高度链（`h-full`/`flex-1`/`min-h-0`），模型池表格 wrapper 成为唯一滚动容器（`flex-1 min-h-40 overflow-y-auto`，复用 `.scrollable` 滚动条样式）；说明 / 隐私开关 / 提示等固定区全部 `shrink-0`，行数装得下时无滚动条、无空白并存。
- 高度链判定与 `ApiOptions` 的 `currentMode` 同源（分开模型时看 `currentTab`，否则看全局 `mode`）——切到另一模式的 tab 不再错套到别的提供商页；表头吸顶保持（sticky 自动吸附新滚动容器）；极矮视口下表格 160px 兜底、底部复选框区不裁字；其他提供商与其他页面零变化。

### 文档 · 鸣谢与友情链接

- 鸣谢署名 `qrchen` → `qrchen421`（用户纠正；与 `emuera.sk.doc` 站长同源）。
- README 新增「友情链接」小节：**森语 · 口上工作室 v0.3.0**（作者：巡之邱の斯塔酱，基于 era harness 的社区客户端），安装程序自本版起随 Release 友情分发（附同名 `.sha256` 校验文件）。

**回归**：`check-types` 通过、`test:ui` **55/55**、`build:webview` 通过、biome lint 通过。

## 3.99.0 — 2026-11-04

> 本版补齐「改完 → 验证 → 修」闭环的最后两块：**AI 自主验证游戏报错的新工具 `era_verify`**（#188，
> 底座是引擎 15.0.0+ 自带的 `--CliDebug` JSONL 协议）与**侧栏快捷启动游戏的三条命令**（#187）；
> 同时把免费模型池从 17 项扩到 21 项（Inkling 回归、Beam/Glyph/Flint/Nemotron VL/Xing 加入，
> Laguna 移除、Gemma 降位）。随附两轮 review 修复批（#189–#196、#197–#201）。

### 新增 · era_verify 无人值守验证工具（#188）

- `mode=parse`：`--CliDebug <目标>` 强制编译 ERB/目录，警告全量走 stdout、落 exe 目录 `Analysis.log`（旧文件按 mtime 标 `stale`，不当本次结果）；完成标志「文件解析完成」即收尾。
- `mode=boot`：完整启动到标题画面，`log` 命令取回控制台缓冲全文（被开头字符画刷掉的报错也在），模态 `dialog` 事件单列——「窗口里报了错但没有日志」场景的正路；结束 `quit` 干净退出并刷日志。
- 与 `run_game` 同款三段式审批（plan→approve→act），autoApprove 对两者都是硬闸（yolo 不可绕过）；子代理禁用；引擎 <15.0.0 时降级提示。

### 新增 · 快捷启动命令（#187）

- 侧栏标题菜单三条：`era-harness.runGame`（普通）/ `runGameDebug`（`-Debug`，对齐 DEBUG_MODE.bat）/ `stopGame`（模态确认，不保存进度）。
- 单候选直启、多候选 QuickPick；与 run_game / era_verify 同一互斥判据（同一 exe 不双开）。

### 新增 · 免费池 17→21 项（2026-11-04 Kilo/OVH listing 实证）

- 新增：Beam 1.0（#2，SWE-V 80.9）、Glyph Cluster（#3，stealth 槽位无基准分，低置信）、Flint（#6）、Nemotron 3.5 Super VL（#10，vision）、Xing4.0（#11）。
- Gemma 4 31B #2→#13（社区实测覆盖基准分：SWE-V 52.0 vs Qwen3.6 的 73.4）；Laguna S 2.1 移除（listing 整行消失）；Ling 3.1 Flash 未加（免费档已终止）；OVH 全 10 项存活。

### 修复 · 两轮 review 批（#189–#201）

- 互斥三处收口：spawn 即登记（握手 30s 窗口不双开）、审批后执行前复查（`findBlockingRun` 统一归一判据）、CliDebug 会话撞键即抛 + 注销所有权检查。
- `setExited` 唤醒全部等待者：引擎启动即崩时 boot 观察立即收场（原干等满 90 秒），挂起的 request 不再烧满超时。
- `pruneContained` 两遍剪枝 + 剪空兜底：特殊布局不再把工程画像候选剪空导致 TypeError 炸穿系统提示词构建。
- `run_game action=status` 卡片动词改「查询游戏进程」；冲突复查走 message 管道（不误报「已启动」、不记成功遥测）；干净退出（退出码 0）不再误报「无法启动」。

**回归**：`test:update` **831/831**（clidebug 17 例、工程画像剪枝 3 例为新）、`test:free` **26/26**、双端 `check-types` 通过、宿主与 webview 双产物重打并逐项验证。

## 3.98.0 — 2026-11-03

> 本版修「诊断包」的两个盲区（#184/#185，用户反馈）：**导出内容从留存期起点累加**、
> **「更新 eraTW」全流程零审计**。纯净版游戏被误判「本地改过」（#186）待下轮修——
> 本版为它的取证铺好了路：更新流程的每个关键决策从此都会进诊断包。

### 修复 · 诊断包导出窗口：不再每次从留存期起点累加（#184）

- 导出窗口从「上次导出的水位」起算：每份包只含上一份之后的事件，逐次导出不再大面积重复；历史留在上一份包文件里。
- 首次导出（无水位）回退最近 24 小时；水位落 `<diagnostics>/last-export.json`，**包写成功后才推进**——导出失败不会丢窗口。
- 包头新增「记录窗口: <ISO> 起（自上次导出 / 默认最近 24 小时）」行——「(暂无记录)」从此能被拿到包的人解释。

### 新增 · 「更新 eraTW」全流程进审计（#185）

- 新增 `updateGame` 审计事件类（刻意不与会被导出折叠的 `update` 混用）：start → plan/check → confirm/cancel（免费模型提醒、计划确认、游戏运行中、合并方式、合并模型五个放弃点）→ conflict-policy / baseline-policy → apply → undo/error，一次更新在诊断包里是一条完整链。
- 计划摘要 `planAuditDetail`：mode / write / delete / keep / conflict / unchanged / warnings / baseline / conflictBy / keepBy 一行可读——「它为什么说我改过东西」直接看 first-sync-human 计数、批次不可信警告与基线可信度。
- `AuditEntry` 新增 `detail` 字段（≤300 字 key=value、过脱敏），统计摘要不挤 80 字的 message。

**回归**：`test:update` **808/808**（新增 7 用例）、`check-types` 通过、`node esbuild.mjs --production` 重打包。

**注意**：#186（纯净版被误判「本地改过」）不在本版。装上这版后再对纯净版点一次「检测更新」，诊断包里的 `updateGame/plan` 事件会直接给出它走了哪条判定分支。

## 3.97.0 — 2026-11-03

> 本版修一场实锤事故 + 配套一个防御性新能力：**更新 eraTW 时备份被塞进了用户的口上文件夹**
> （#182，烈炎沙星ysx 实测转报）——不是备份算错，是游戏根本身被解析错；以及
> 「工作区找不到对应游戏时主动提醒」（#183）。根因链与落点见知识库 `08-待修复清单.md`
> 2026-11-03 销项记录、`13-游戏更新功能设计.md` §13.9.1（修订）/ §13.10.2（新增）。

### 修复 · 更新不再把口上工程误认成游戏根（#182）

- 候选加**引擎证据硬门槛**：打分 ≥4 还须有引擎证据（`Emuera*.exe` 或 emuera 配置，`Probe` 新字段 `hasEngineConfig`），纯脚本口上工程根打分再高也不当候选。
- 下钻停止条件收紧为「有引擎本体」：高分脚本壳不再挡住发现里面捆着的真游戏。
- 根因：备份目录与更新写入目标共用同一个 root（`apply.ts` 的 `path.join(opts.root, "_备份")`），root 被解析错则整体错位——本版修 root 解析本身，不做备份侧重复校验。

### 新增 · 游戏根环境疑点提醒（#183）

- 新增 `assessRootSuspicion`：从候选向上探 ≤10 层到盘符根，抓三类环境疑点（嵌在疑似游戏里 / 住在 ERB·ERH 脚本树里 / 路径含口上·kojo），每类记最近一处。
- 单候选且疑点非空 → **进更新之前**弹模态提醒「没能确认当前工作区对应的 eraTW 游戏」，按钮「取消 / 仍要更新」且**取消在前**——非确认零写入；多候选 quick pick 每项标注疑点短句（显式勾选后不重复弹）。
- 透明度：计划确认弹窗首行新增「更新目标：<路径>」；0 候选文案补「口上工程的游戏本体不在工作区里」指引。
- 可疑不硬拦、不加「不再提醒」：嵌套副本 / 口上捆带游戏有合法用途，插件不替用户裁决；静音等于回到事故前。

**回归**：`test:update` **801/801**（discover/describe 新增 11 用例；「嵌套候选」用例随硬门槛改为带引擎配置的半套壳）、`check-types` 通过、`node esbuild.mjs --production` 重打包；plugin-flow 实测两条路径——口上形态目录首个交互即提醒弹窗、取消后零写入无 `_备份`；正常游戏目录不弹提醒、流程不变。

## 3.96.0 — 2026-11-02

> 本版把 `知识库/08-待修复清单.md` 当时挂着的 11 项一次做完（#173–#181 新登记 + 遗留 #107/#108）：
> 3 项新能力 + 8 项修复。最要紧的三件：**对话内可一键更新知识库**、**更新对话被误关后能回到现场**、
> **自动压缩默认开启并覆盖 GLM / MiMo**。
> 逐项根因与落点见知识库 `08-待修复清单.md` 2026-11-02 销项记录。

### 新增 · 对话内一键更新知识库（#175）

- AI 回复收尾后，最后一条消息下方出现「更新知识库」按钮：只有一个可用库时直接进入，多库时先弹选择器。
- 走增量更新（`scope: recent`），**不做后台自动更新**—后台建任务会在用户没预期时消耗额度并打断当前对话。
- 该行只在收尾态（`isKnowledgeBaseUpdateTurnEnd`，非流式）出现，不会在工具循环中途反复闪烁。

### 新增 · 更新进行中可回到现场（#179）

- 更新任务运行期间状态栏出现「更新进行中」，并注册命令 `era-harness.returnToUpdate`（命令面板兜底）。
- 更新对话被误关后可一键回去，且**不会把正在跑的任务重置掉**：`focus` 分支排在 `reinitExistingTaskFromId` 之前（顺序反了等于点「回去」把更新 abort 掉）。
- sidecar 记录随 `mergeTask` 起止成对登记与清理；重载窗口后仍能识别「已中断」，不会把残留记录当成活任务。

### 变更 · 自动压缩默认开启，并覆盖 GLM / MiMo（#176）

- `useAutoCondense` 默认值由关改为**开**（`state-keys.ts` 与 `ExtensionStateContext` 两处单源），老用户升级后立即生效，可在设置里关闭。
- 生效范围改由 `supportsAutoCondense` 判定：next-gen ∪ MiMo ∪ GLM-5 系。**没有**把它们塞进 `isNextGenModelFamily`—那个函数同时决定提示词变体与原生工具调用，混用会连带换掉整套提示词。

### 修复 · 子代理预算不再按费用额度限制（#174）

- 主导闸改为轮次 / 工具调用次数 / 墙钟 / 无响应中止；费用与 token 两个维度**默认关**（`SUBAGENT_BUDGET_DIMENSIONS`），高单价 API 跑子任务不再因费用提前中止。
- 阈值判定收归 `checkSubagentCallBudget` 单源；设置页文案去掉 ¥3 / ¥10，改为「30 轮 / 150 次工具调用 / 10 分钟墙钟 / 90 秒无响应中止」。

### 修复 · 合并模型「弱」判定不再按 id 后缀一刀切（#178）

- 删除 `WEAK_MODEL_SEGMENT` 正则。判弱只剩两条客观特征：**免费款**（价格全 0）与 **`ModelInfo.mergeWeak` 目录显式标记**（当前仅 `glm-5` / `glm-5-turbo` / `glm-4-long`）。
- `describeWeakMergeModel` 从「能力断言」改为提示语气，并写明判定依据；DeepSeek V4.1 Flash / MiMo V2.6 Flash / glm-5.3-flashx 等不再被误判。

### 修复 · 子智能体「免费模型不可用」提示（#177）

- 置灰与提示逻辑原本已存在，问题是硬编码中文 + 两套口径。现改走 i18n key，取值**逐字复用** `SUBAGENTS_UNAVAILABLE_FREE_PROVIDER_MESSAGE`，并有测试钉住两者相等。

### 修复 · 设置页知识库说明的深色黑块（#173）

- 真因不是 markdown：行内 `<code>` 只吃全局 `bg-code`（= 编辑器背景）+ `* { @apply text-base }` 把字号撑到 14px。
- 新建 `components/common/InlineCode.tsx`（显式前景 / 背景 / 边框 / 字号），替换 `KnowledgeBaseSection` 两处与 `BigmodelPlanProvider` 一处手写 `<code>`；两处裸 `**加粗**` 改 `<strong>`。

### 修复 · 模型切换菜单套餐条目溢出（#180）

- 套餐条目不再在菜单行内塞长句提示（设置页套餐面板保留原文案）；右侧列 `shrink-0`，提示文本限宽省略，主名不再被挤掉。

### 修复 · 合并阶段长时间零活动（#181）

- 合并期间每 10 秒一次心跳（带最后一行输出片段）；把早已铺好但未接线的 `WorkbenchProgress` 通道接上；更新面板提前到合并之前创建；面板明细去重相邻重复。
- 顺带修掉 `stageReporter(progress)(event)` 每次新建闭包导致 `last` 去重失效。
- 阶段文案抽到 `core/update/progressText.ts`（`stageText` / `describeMergeHeartbeat` / `describeWorkbenchProgress`）。

### 修复 · 建库失败安全与提示重复扫盘（#107 / #108）

- **#107**：`normalizeKnowledgeBaseBuildMode` 遇未知值一律降级为 `blank`（最便宜、可逆）并记 `Logger.warn`，不再「非 blank 即 full」把用户带进最贵的模式。
- **#108**：新增 `createKnowledgeBaseListCache`（依赖注入 `list` / `now` / `ttlMs`，默认 60 秒、按工作区根隔离），每次 `attempt_completion` 不再全量扫库；`listKnowledgeBases` 本体不动，设置页不会读到陈旧数据；扫盘抛错不写缓存。

### 测试与验证

- 新增 4 个 spec / 36 条用例并登记进 `SPECS`：`auto-condense`（#176）、`knowledge-base-ui`（#107/#108/#173/#175）、`update-session`（#179）、`update-progress`（#181）；改写 `subagent-budget` / `merge-model` / `subagent-wiring` / `subagents-availability`。
- 回归：`test:update` **790/790**、`test:free` 26/26、`test:toolcall` 56/56；`check-types` 宿主 + webview 双端通过；`lint` 1144 文件无 error；`build:webview` 与 `esbuild --production` 通过。

## 3.95.3 — 2026-11-01

> 本版是**连续六轮发布前 review 的修复合集**（2026-10-31 至 11-01，#110–#172 共 63 项：13 Critical + 33 Warning + 其余 Low/建议全修）。
> 两条最要紧的：**apply_patch 的 DELETE 在审批前就把文件清零、点拒绝文件直接消失**（#150）；**checkpoint 恢复会把上下文截断记录整个覆盖掉**（#158）。
> 取证与取舍见知识库 `08-待修复清单.md`（#110–#172）、`24-安全审计20261030.md` §24.11–§24.14、`12-插件工具调用链路.md` §12.30–§12.36、`13/17/19/25` 对应小节。

### 修复 · 编辑链路：apply_patch 与写盘不再破坏文件（Critical ×4）

- **DELETE 语义重构（#150/#151）**：`DiffViewProvider` 不再把 `delete` 折叠进 create 分支——旧版在**审批前**就 `fs.writeFile(path,"")` 清零待删文件，点拒绝还会把文件彻底删掉；批准路径的 `endsWith` 校验因路径分隔符失配在 Windows 恒 false，删除静默落空、留下 0 字节文件。现在审批前磁盘不动、拒绝后文件原样、批准后真删（含子目录路径）。
- **编码感知读取（#152/#167）**：apply_patch 读文件不再 utf8 硬解——CP932 的 ERB 会被解成 mojibake 后整文件写回；现在 buffer → 编码探测 → iconv 解码，iconv 不认识的编码（旧 JIS 等）兜底 utf8，`read_file` 对这类文件也不再永久失败。
- **saveChanges 假成功消除（#153/#155/#154）**：diff 编辑器在审批等待期间被关闭时，旧版返回全 undefined 且照报成功（`<final_file_content>undefined</final_file_content>`）；现在抛错让模型重试。空串（清空文件）是合法编辑，不再被拒写；revert 中途抛错也保证落回终态，不再卡死后续写盘。
- **patch 校验收口（#156/#157/#161）**：patch 预览不再残留 editType 状态（新文件不再被误判成已有文件）；命中 clineignore 的文件不再被静默跳过还报成功；「cline 已编辑」标记移到保存成功之后，不再吞掉用户手动编辑。

### 修复 · 权限与命令闸（Critical ×3）

- **run_game 审批前移（#111/#122）**：先弹真实「运行游戏」确认再拉起进程，yolo 模式下同样强制确认；拒绝时进程尚未启动。
- **子代理命令闸（#112/#124/#125/#126）**：子代理不再无审批执行任意命令——只读白名单 + 未知 token fail-closed（单 `&` 分段旁路已堵）+ MCP/new_task/ask/run_game 进禁用表 + git 只读子命令收窄；attempt_completion 携带的命令与主命令通道共用同一套闸（#134），hooks 脚本默认改关（#137）。
- **输入面收口（#110/#118/#136/#143/#169/#172/#166）**：知识库 index 白名单防穿越读取、URL 协议白名单单源化（openUrl/openInBrowser）、任务号白名单、git ref 参数校验（`--force` 注入不再吞未提交更改）、`${env:VAR}` 不再沿原型链展开、clineignore 堵三处绕过（`@根:` 前缀、Win32 尾随空格/点、加载失败 fail-open）。

### 修复 · 上下文与检查点（Critical ×2）

- **checkpoint 恢复不再覆写 contextHistory（#158）**：恢复任务时先从磁盘加载再截断——旧版用空管理器保存，把截断记录整个覆盖掉，恢复后重发原始超大首条消息。
- **超窗判定收窄（#159/#163/#162）**：Anthropic 形状的任意 400（模型名错等）不再被判成「上下文超窗」而静默砍掉 3/4 历史；截断区间不再产出倒置下标；损坏的请求信息不再中断整轮请求循环。
- **checkpoint 提交可靠性（#160/#164/#170）**：staging 失败不再产出指向旧树的空提交；密钥类文件（`*.pem/*.key/id_rsa*/.ssh/.npmrc` 等 13 类）不再进影子 git；删任务不再跨窗口删掉别的窗口正在用的 checkpoint 数据。

### 修复 · 知识库（Critical ×3）

- index 字段白名单（防把 `../../.ssh/id_rsa` 读进系统提示词）、`enabled`/构建状态搬进宿主独占 sidecar（不再与模型的整篇写盘互相覆盖）、原子写临时文件唯一化 + Windows EPERM 重试、零产出判 `failed`、损坏 kb.json 不再卡死状态机（#110/#115/#119/#120/#127/#128/#130/#132，衔接 3.95.2 的 #96–#106）。

### 修复 · 更新工作台与解析器

- 更新对话对越界改动**自动还原并中止**（含取消/超时路径），扫描失败不再兜空 Map（#113/#114/#123/#131/#135）；解压逐段剥尾空白判 dot-like 双闸（#121/#129）；**PatchParser 零前进守卫**——畸形 patch 不再同步挂死扩展宿主（#138），模糊匹配阈值收紧到 0.9 防错位写盘（#144），Move to 目标过校验（#140），diff V1 未闭合 SEARCH 抛错（#148），实体解码加上界（#147）。

### 修复 · 持久化与稳定性

- 状态防抖持久化不再丢 await 窗口内的写入、失败自动重试（3 次封顶）、退出时强制落盘（#168）；审计脱敏补 AIza/AKIA/hf_/glpat- 四条、退出时 flush（#116/#117）；oauth 回调绑回环 + 刷新竞态调序（#145/#146）；MCP 错误信息恢复截断（#171）；忙判据统一（终态 ask 不再卡住「开新对话」，#99/#113）。

### 其他

- 六轮审查沉淀的源码级/行为级守卫测试入库（`apply-patch-guard` / `hardening-guards` / `hardening2-guards` / `subagent-command-guard` / `webview-input-guard` / `run-game-approval` / `merge-task-restore` 等）；`#107/#108`（未知 mode 失败安全、hint 缓存）留待下一版。

## 3.95.2 — 2026-10-31

> 本版**不新增能力**，只修 3.95.1 发布前 review 查出的问题：4 个 Critical + 6 个 Warning。
> 两条最要紧的：**零产出的建库不再被判成可用库**（#96）、**套餐 provider 下的费用止损真的生效了**（#98）。
> 取证与取舍见知识库 `08-待修复清单.md` #96–#109、`25-专属知识库.md` §25.12、`12-插件工具调用链路.md` §12.30。

### 修复 · 构建状态不再寄生在 `kb.json` 里（#106，Critical）

- 构建事实搬到宿主独占的 `<slug>/build.json`；`readManifest` 以 sidecar 为准，`kb.json.build` 只在没有 sidecar 的存量库里兜底。
- **`updateKnowledgeBaseBuild` 改为只写 sidecar，一个字节都不碰 `kb.json`**：以前是「读 kb.json → 合并 → 写回」，模型正用整篇覆写在写同一个文件，两边会互相覆盖（宿主抹掉模型的 `files`/`counts`，模型抹掉 `build`）。
- 提示词加两条硬约束：`⛔ 不要创建/修改 build.json`；`kb.json` 用 `replace_in_file` 局部改，不要整篇重写。
- 旧版本兼容：`writeManifest` 仍把 `build` 镜像进 `kb.json`，3.95.1 及更早的版本读到的库不会缺状态。

### 修复 · `ready` 必须先取证（#96，Critical）

- 建库任务收尾不再「没报错就算成功」：`finalizeKnowledgeBaseBuild` 先数分片、看索引是否还是骨架，**零产出判 `failed`**（文案「构建结束但没有任何产出」）。
- `resolveBuildStatus` 加兜底：`ready` + 零分片 + 骨架索引 → 降级 `failed`，半成品不会被注入后续对话。
- 连带修 `isIndexSkeleton`（#105）：判据从「有没有 `- ` 列表项」改为「除标题/空行/引用/分隔线外有没有正文」，否则表格型索引的老库会被误判成零产出。

### 修复 · 套餐 provider 下费用闸门失效（#98，Critical）

- 现场：`bigmodelPlanModels` 把价格全置 0，`chunk.totalCost` 返回的是 **0 而不是 undefined**，`??` 不回退到计价公式 → `cost` / `callCost` 两个分支永不触发，只剩轮次和工具数两道闸。
- 加 **token 兜底**：`cost === 0` 且累计 `input + output` 超过 200 万（单子代理）/ 600 万（一次调用）时中止，文案说明「未拿到单价，按用量估算」。
- 同时澄清阈值口径：`cost.ts` 不做币种换算，价格表单位随 provider 漂移（国内 provider 是元，Anthropic 是美元），`maxCostCny` 的注释写明这一限制。

### 修复 · 建库跑完后「续写 / 更新」被拒（#99，Critical）

- 忙判据抽成纯函数 `isTaskStateBusy`，排除 `completion_result` / `resume_completed_task` / `new_task` 三个**终态 ask**。它们等的是收尾按钮，不经过 `handleWebviewAskResponse`，以前会让 `pendingAsk` 长期为真。

### 修复 · 子代理与状态机的健壮性（Warning）

- **#100 嵌套子代理**：`SubagentToolHandler` 加 `isSubagentExecution` 守卫，`SubagentBuilder.resolveAllowedTools` 摘掉 `use_subagents`——以前自定义 agent 能让子代理再起子代理，每层各一份预算。
- **#102 进度回调的 rejection**：Runner 内 17 处 `onProgress` 裸调用统一走 `emit()` 包一层 try/catch。中止瞬间 `say()` 会抛 `Cline instance aborted`，以前没人接管就是 unhandled rejection。
- **#103 状态写入串行化**：`updateKnowledgeBaseBuild` 按目录排队，并按 `taskId` 丢弃旧任务迟到的终态写入；「点停止」与「任务完成」同时到达时不再抛硬币。
- **#97 登记时序**：`openKnowledgeBaseTask` 改为 `initTask → 登记 → 写 building`，窗口内被 abort 也能正常收尾，不会永久停在 `building`。
- **#104 `building` 可自救**：卡片上新增「标记为失败」按钮 + 灰按钮原因说明；`building` 超过 6 小时的展示层降级保留。
- **#109 定时器泄漏**：`abortPollInterval` 纳入 `try/finally`，`allSettled` 再套一层墙钟。

### 测试

- 新增 `gamekb-build-sidecar.test.ts`（11 例）：整篇重写 kb.json 后状态与建库形态都还在、状态写入不碰 kb.json、存量库兜底、并发串行化、过期 taskId 丢弃、finalize 四种收尾。
- 新增 `gamekb-build-lifecycle.spec.ts` / `task-busy.spec.ts` / `subagent-wiring.spec.ts`：前两个测行为，第三个是**源码级接线断言**（`checkBudget` 调用点、`totalTokens` 传参、嵌套守卫），防「函数写好了却没接线」。
- 同步：`gamekb-build` / `gamekb-manifest` / `subagent-budget` 里把旧行为钉成基线的断言。

### 行为变更（需要知道）

- **零产出的库现在会显示「构建失败」并停止注入**。以前被误标 `ready`、索引其实还是骨架的存量库，升级后会变红标，需要重新构建或续写。
- 库目录下多一个 `build.json`，**不要手动删**：删了会退回「按内容推断」的旧逻辑。

## 3.95.1 — 2026-10-31

> 本版是 **3.95.0 的命名与模型修正**，不新增能力：
> 新建知识库只有两个并列选项——「构建完整知识库」与「构建空白知识库」；
> 以及一个结构性保证：**无论建哪一种，之后都能续写添砖加瓦**。

### 修正 · 两种建库形态 + 续写不分形态

- **去掉「有生记忆」这个词**：它是 3.95.0 自造的叫法，不是用户的选项。界面上现在只有「构建完整知识库」（开对话通读全工程）与「构建空白知识库」（只建空骨架、不开对话、不花钱）。
- **数据模型拆分**（根因）：3.95.0 把「建库形态」与「任务形态」塞进同一个 `build.mode`，开一次续写就把用户的建库选项覆盖掉了，界面上“续写”也只能挂在空白建库那一栏。现在拆成两个正交字段：
  - `build.mode`：`full` / `blank`，**只由 `createKnowledgeBase` 写**；
  - `build.taskKind`：`full` / `update` / `incremental`，开对话时写。
- **续写对两种库都开放**：`buildIncrementPrompt` 不接收建库形态参数，完整库与空白库走同一套提示词、同一套产物标准；空白库第一次续写成功后即变 `ready` 可注入。
- **旧数据降级**（只读时归一、不主动重写盘）：旧 `mode:"incremental"` + `status:"draft"` → `mode:"blank"`；旧 `mode:"update"` → `mode:"full"` + `taskKind:"update"`；已有任务过的 `mode:"incremental"` 按完整建库兼容（字面值无法区分空白建库与续写任务，宁可猜完整）。

### 文案与界面术语变更

- 新建面板：两张并列卡片（无「推荐」字样）+ 完整建库的四项确认（第 4 条改为「不想一次跑完就改用构建空白知识库」）+ 勾选门禁；按钮文案「开始构建（可能数十元）」/「创建空白知识库」。
- 库卡片：「增量整理」→「续写」，「开始增量整理」→「开始续写」；`draft` 徽标「待补充（有生记忆）」→「空白（仅骨架）」。
- 续写面板补一句「完整建库的库同样可以续写」；创建空白库后的提示改为「在卡片上点「续写」按范围补内容」。
- 任务结束提示改为「可在设置页点「续写」把新语义补进库」；提示词里的「留给下一次增量」→「留给下一次续写」，`EXPECTATION_NOTES` 第四条改为「这次没跑完？之后可以点「续写」继续补」。

### 测试

- 新增：空白建库 → 续写 → `ready`（证明两种形态都能续写）；任务只写 `taskKind`、不覆盖 `mode`；3.95.0 旧 `build` 降级（含 `incremental` + `draft` 的 status 判据）。
- 同步：`gamekb-manifest` / `gamekb-build` / `gamekb-prompt` 的标题与枚举断言。

## 3.95.0 — 2026-10-31

> 本版三件事：给子代理加上预算与超时（一次建库烧掉 102 元的 P0 事故）；
> 给专属知识库加构建状态机与分次建库（同一产物、分多次写，3.95.1 起改称「构建空白知识库」+「续写」）；
> 修完 #90–#94（套餐文案/链接、建库预期管理、免费模型禁用子代理）。
> 根因与取证见知识库 `12-插件工具调用链路.md` §12.30/§12.31、`25-专属知识库.md` §25.11–§25.13、`23-智谱BigModel接口事实.md` §23.9、`08-待修复清单.md` #90–#95。

### 修复 · 子代理无预算导致 102 元建库事故（#95，P0）

- **现场**：任务 `1793429640849`（`bigmodel / glm-5.3-flash`）一次 `use_subagents` 起 5 个子代理，合计 **¥102.43**，其中 #2 单条 **¥96.86 / 1936 次工具调用 / 上下文 383,343**，工具卡 **92.9 分钟**后才 abort，知识库**零分片**产出；主任务审计只记了 ¥0.09。
- **四条根因**：① `SubagentRunner.run()` 只限空回复重试，无轮次/工具数/费用/墙钟/空闲上限；② 子代理直接 `handler.execute()`，绕过主循环的 `checkRepeatedToolCall`；③ 无空闲超时，卡死的流不会自己结束；④ `subagent_usage` 只在 `Promise.allSettled` 之后发，挂起即彻底失联。
- **修法**：新增 `src/core/task/tools/subagent/subagentBudget.ts` 作**唯一阈值源**（单子代理 30 轮 / 150 次工具 / ¥3 / 10 分钟墙钟 / 90 秒空闲；单次调用总费用 ¥10）；`SubagentRunner` 每轮与每次工具后判预算、5 秒轮询空闲看门狗、请求用 `withIdleTimeout` 包裹，命中即返回可读中止原因；工具调用前接入与主循环同源的循环检测（`hardEscalation` 直接失败、`softWarning` 拼进工具结果）；`SubagentToolHandler` 把费用汇总放进最外层 `finally`（中断/超预算也会发 `subagent_usage`），逐项写 `source:"subagent"` + `subagentIndex` 审计，调用级总费用超 ¥10 时 abort 剩余子代理。
- **提示词**：建库/更新/续写三种提示词都明写「不要调用 use_subagents」（建库是写盘任务，子代理只回文本，只会成倍放大开销）。
- **界面**：子代理状态行增加「N 个子代理 · M 次工具 · ¥总费用」汇总与「已中止（超预算/超时）」徽标。

### 新增 · 专属知识库分次建库（同一产物，分多次写）

- 用户澄清：分次建库**只是任务形式**，内容与一键完整整理完全一致。所以它不另立格式：新增 `buildIncrementPrompt`，直接拼接同一份 `SHARD_RULES` + `HARD_RULES` + `KB_JSON_SCHEMA`，只额外加「本次范围」段与三条禁令（不重读整个工程 / 不重写范围外分片 / 不合并分片）。（3.95.1 起：这两个选项改称「构建完整知识库」/「构建空白知识库」，“增量整理”改称“续写”，且续写对两种库都开放）
- 新建流程分两种模式：**空白建库（默认）** 只建骨架（`build.status="draft"`，不开对话、不花钱）；**完整建库** 才开建库对话。
- 设置页每个库新增「续写」入口：可选「本次对话涉及的文件」（取 `files_in_context`，倒序、去重、≤ 60 条、只留游戏根内）或「指定目录或主题」，点击后开一场**范围限定**的对话。
- 任务结束时提示（每任务最多一次、不产生模型调用）：本任务读过工程文件 ≥ 3 个且工作区里有 `draft`/`ready` 库时，提一句「可去设置页点续写」。
- 范围外分片的字节级不变（可 `git diff` 验证）。

### 新增 · 构建状态机与中断恢复（#93）

- `kb.json.build`（`status`/`mode`/`taskKind`/`taskId`/`startedAt`/`finishedAt`/`error`）成为**唯一事实源**：`draft → building → ready/failed`。（3.95.1 起 `mode` 只放建库形态，任务形态另记 `taskKind`）
- **注入门禁**：`buildKnowledgeBaseSection` 只渲染 `ready`；旧库（无 `build` 字段）按「有分片 或 索引非骨架」兼容为 `ready`，升级不会把已有库判成不可用。
- **状态写入**：开对话后置 `building` + 记 `taskId`；`attempt_completion` 置 `ready`；`abortTask` 置 `failed`（错误文案「已中断（可继续构建）」）。所有落盘失败只记日志，绝不影响任务完成流程。
- **设置页**：「空白（仅骨架）/ 构建中 / 上次未完成」徽标；`building` 时禁用更新/续写/删除，只留「打开目录」；`failed` 时「继续构建」复用 update 流程从断点续建。
- **忙判据修正**：`isConversationBusy` 增加 `isWaitingForFirstChunk` 与 `pendingAsk`——正在等待你批准/回答的对话不会再被「新建知识库」静默中止。
- **残留兜底**：`building` 超过 6 小时在列表里展示为「上次未完成（窗口已重载或任务被替换）」，只影响展示、不写盘。

### 改进 · 建库/更新预期管理（#92）

- 设置页新建改为三步：输入库名 → 选建库方式 → 完整建库需四项确认 + 勾选（未勾选时「开始」禁用）：⏱ 30–120 分钟且别切模型/开新对话、💰 实测一次失控 102 元（本版已加预算上限）、🧠 建议用高智能模型、🧩 想逐步补就改用空白建库（3.95.1 起为两个并列选项）。
- 「更新」改为内联简化确认（耗时、别切模型、可中断留半成品）。
- 同一套文案进提示词（`EXPECTATION_NOTES`），模型自己也看得到。

### 修复 · 套餐模型全标「免费」（#90）

- 根因是**计费上下文丢了**：套餐模型价格恒 0（用量页靠这个 0 不累加金额），而「全 0 → · 免费」是按量口径的正确推导。
- `modelOptionLabel` 增加第三参 `billingHint`（默认 `"price"` 行为不变）；`ModelSelector` 透传；套餐页传 `"plan"` → 显示「· 套餐内」。按量页的免费六款仍带「· 免费」。

### 修复 · 套餐 Key 链接跳到标准 API 页（#91）

- 官方文档写的 `/apikey/coding-plan-per` 实测落到**标准 API Key 页**（建出来的 Key 填进套餐 provider 直接 401）。
- 改为 `BIGMODEL_PLAN_PERSONAL_URL`（`/coding-plan/personal/overview`）与 `BIGMODEL_PLAN_TEAM_URL`（`/coding-plan/team/overview`），设置页给「个人套餐 Key」/「团队套餐 Key」两个按钮，并强调三种 Key 互不通用；旧常量标 `@deprecated` 并指向个人页。

### 修复 · 免费模型下仍可用子代理（#94）

- 新增 `src/shared/subagents.ts` 单源派生：`resolveSubagentsEnabled(enabled, provider) = enabled && provider !== "free"`。
- 三处调用点统一：`Task` 注入派生值（工具不出现）→ `SubagentToolHandler` 再拦一次并返回可读提示（同时写 `outcome:"denied"` 审计）→ 设置页开关置灰并注明「切回其它模型后自动恢复」。
- **只派生、不改存储值**：免费模型下打开设置页不会把开关写回 false，切回付费模型自动恢复。

### 工程

- 新增测试：`test/update/subagent-budget.spec.ts`、`subagents-availability.spec.ts`、`packages/era-harness-core/test/gamekb-build.test.ts`；扩展 `audit-redaction`（子代理审计字段）、`gamekb-prompt`（禁子代理 + 有生记忆同构）、`gamekb-manifest`（build 状态归一/兼容）、`gamekb-index`（注入门禁）、`providerUtils.test.ts`（plan 提示）、`BigmodelPlanProvider.test.tsx`（无「免费」+ URL）。
- `test/update/run.mjs` 的 `SPECS` 与核心库 `npm test` 已登记两个新 spec。

## 3.94.0 — 2026-10-31

> 本版四件事：修好全局记忆开关的「反复抽搐」并补上「何时该写」的指引；
> 处理免费 GLM 四款老模型的家族漏判与 4v-flash 的 1210 死局；
> 给零工具空转、task_progress 复读、同轮重复读各加一道刹车。
> 根因与取舍见知识库 `26-全局记忆.md`、`12-插件工具调用链路.md` §12.29、`08-待修复清单.md` #83–#89。

### 修复 · 关闭全局记忆时设置页反复抽搐

- **根因**：受控复选框的 change 反馈环。React 包装器每次更新都把所有属性无条件写回元素（不做值比较）；FAST 的 `checkedChanged` 在「有旧值」时就会 `$emit("change")`；而旧代码**不看事件值**，按「重新读盘后取反」——于是「点一下 → 取反 → 回写旧值 → 再取反 → 写盘 → 再回写」循环发生。关闭方向最明显，最终落盘值不可信。
- 现在以事件值为准（`event.target.checked`）、写前幂等判等（无变化不写盘）、写入期间用 `inFlightRef` 忽略回写产生的假事件（`disabled` 拦不住属性回写）。
- 回归测试复刻 FAST 语义（受控值变化会回调 onChange）：修复前必红、修复后只写一次。

### 改进 · 全局记忆真的开始「记得住」

- 审计结论：注入、门控、读写链路都是通的，真问题是**没有任何指令告诉模型「什么时候该写」**——只有插件种的两条（回答语言 / 称呼），几乎不会主动新增。
- 工具描述中英双语补一句：用户明确表达跨项目长期偏好（语言/称呼/习惯/通用约定）时主动 `add` 并告知；一次性细节、项目事实、隐私一律不写。该描述只在记忆开启时进提示词，零常驻成本。
- 关闭语义不变：不注入段落、不暴露工具、处理器再拦一次；仍然不自动总结对话。

### 修复 · 免费 GLM 老款模型

- **家族漏判**（#85）：`glm-4v-flash` / `glm-4-flash-250414` / `glm-4.1v-thinking-flash` / `glm-4-long` 此前落到通用提示词与全量工具集。家族判定已补 `glm-4` / `glm 4`，四款改吃 GLM 变体（需人工各跑一轮复验）。
- **4v-flash 必然 400**（#84）：官方 1210 原文把输入与输出相加，证明 16K 是**输入+输出合计**，已标 `contextWindowIncludesOutput`（输入预算 15K）。同时把 1210 翻成人话——「16K 装不下系统提示词，压缩救不了，换窗口更大的模型」。
- **不再谎报重试**：确定性 4xx（除 429）跳过自动重试后，不再弹「自动重试在 3 次尝试后失败」；重试/失败卡片正文改用 `clineError.message`，裸 JSON 只留在审计层。
- **`<reasoning>` 不再直接到正文**（#83）：展示层新增整段删除（含半截与孤立闭标签），行内提及不误伤；提示词不改，GLM/Hermes 的思考习惯不动。

### 修复 · 循环与重复调用

- **请求体指纹刹车**（#86）：GLM-4-FLASH-250414 曾空转 27 轮、请求体一字未变。现在指纹 = 系统提示 + 最后一条 user 消息（不接 assistant 文本——复读时它每轮都变），连续 5 次相同即拉满 mistake 计数、复用既有熔断打断，并记 `api/fingerprint_loop` 审计。手动重试与用户介入时重置。
- **task_progress 复读计入熔断**（#87）：单轮被剥离的清单超过 200 字就计一次 mistake 并提示（单轮最多一次）。统计取单次最大值，避免流式重解析把数字倍增成假的。
- **同轮重复读不再整份重发**（#88）：同一条 assistant 消息里第二次读同一区间，直接回短标记（复用既有 `[SAME CONTENT]` 文案）；每轮开头清空、写入后与读盘失败时释放名额，跨轮重读不受影响。

## 3.93.0 — 2026-10-31

> 本版三件事：更新游戏不再被「身份」挡住、新增「智谱 GLM 套餐（Coding Plan）」独立提供商、
> 设置里单开一页「专属知识库」。取舍与坑见知识库 `06-决策记录.md` D49–D51、
> `25-专属知识库.md`、`23-智谱BigModel接口事实.md` §23.8（套餐接入推翻 `23` 的 v1 决策）。

### 新增 · 专属知识库（设置 → 专属知识库）

- 目的：让之后的对话不必重读整个工程，就能答出「这个 `@函数` 是干什么的」「这个常量槽位什么意思」「这张 CSV 有哪些列」。
- **扩展不内置任何游戏知识**：点「新建知识库」→ 起名 → Harness 开一场对话，让 AI 读当前工作区，按「函数 / 常量与变量槽位 / CSV 表结构 / 机制与坑」分片写进 `.era-harness/knowledge/<slug>/`，总索引一行一条、每条带 `相对路径:行号` 出处。
- 库只能写知识库目录，不碰 `.ERB/.ERH/.CSV` 一个字节；分片 ≤300 行、索引 ≤200 行，超了就是没切细。
- 每库可单独「载入到对话」：开启后只把**索引**塞进系统提示（单库 2500 字、总量 6000 字，超了截断并提示去读全文），细节让模型自己 `read_file`。
- 知识库是**参考不是铁律**：与代码冲突时以代码为准，模型被要求指出差异并提示你点「更新」，不许自行改写库文件。
- 建库时记下游戏版本，设置页拿当前 `NOW_VERSION` 比对，不一致打「可能过期」；「更新」同样开一场对话，只改变化的部分。「删除」是挪进 `.trash/`（可手动找回），不是不可逆删除。
- 位置定在 `.era-harness/knowledge/`：它已在更新器的保护前缀里，游戏更新永远不会覆盖你的库。
- 没建库的项目零影响（系统提示不追加任何小节）。

### 新增 · 智谱 GLM 套餐（Coding Plan）

- 官方三种 Key（个人套餐 / 团队套餐 / 标准 API）互不通用，端点也不同（套餐 `/api/coding/paas/v4`、按量 `/api/paas/v4`）。原先只能填按量 Key，套餐用户拿 Key 进来只会 401。
- 现在提供商列表多一条「智谱 GLM 套餐（Coding Plan）」：独立条目、独立 Key、独立模型记忆，与按量版共用 14 款 GLM 清单；**价格恒 0**（套餐不按 token 扣费，不再显示一份没花的钱），思维强度三态与上下文口径同按量版。
- 两家 Key 各存一份，切回按量版不用重填。

### 修复 · 更新游戏不再被「身份」挡住

- **根因**：更新合并由扩展自己发起、不经过侧栏输入框，拿不到身份前缀，于是沿用进程内最后一次身份；用户头部停在「口上（剧本）侧」时，合并写 `out/*.md` 被判成范围外，逐个人工确认，合并直接卡死。
- 现在两条腿一起上：① 合并与建库/更新库对话固定带 `<era-identity mode="unrestricted">` 前缀；② `.era-harness/` 在写盘范围判定里直接豁免（按路径段匹配，`.era-harnessX` 这类同前缀目录不算）。
- 缺一不可：只豁免的话中途改头部身份仍会触发 persona 注入；只塞块的话，已有对话恢复时还要靠首条消息重建身份。

### 修复 · 设置里切「计划 / 执行」模式会丢模型选择

- `updateApiConfigurationProto` 漏写两处 `ModelInfo`（按量 BigModel 与新增的套餐条目），切模式后模型元数据没进 proto，重开设置退回默认档。已补齐。
- 顺带：没有冲突时不再构造合并用 provider——原先即使无冲突也会试建一次，provider 配置异常时打一条「AI 合并不可用」的 warn，容易被误读成「这次更新要 AI 但失败了」。

### 工程 · 类型检查终于会查 webview

- `check-types` 里 webview 用的是 `tsc --noEmit`，而这份 tsconfig 是 solution 风格（`files: []` + references）——等于**什么都没检查**，只有打包时的 `tsc -b` 才会报错。本版新增设置页时就靠它才抓到 6 处 `VSCodeButton` 用错属性（`secondary` → `appearance="secondary"`），否则打包直接失败。
- 现在 `check-types` 改走 `tsc -b`，与真实构建同一份配置。

## 3.92.3 — 2026-10-30

> 本版处理两件用户实测反馈：模型选择里「上下文缩水」、智谱一系模型没有思维强度开关；
> 并把 2026-10-30 全仓安全审计的五项 P1 一并落地。根因与取舍见知识库
> `06-决策记录.md` D47 / D48、`08-待修复清单.md` #80–#82。

### 修复 · 上下文显示的数字比官方标注小一截（用户实测：MiMo 显示 872K）

- **根因**：进度条分母按「窗口 − 预留输出」算。这是给「窗口含输出」的模型准备的口径，却被当成了全供应商的通用公式——对输入输出互相独立的模型（DeepSeek 的 1M、GLM-5.1 的 200K、MiMo 的 1M）等于凭空扣掉 128K～384K。
- 现在按模型分：只有实测证明共享窗口的才扣。修好后 MiMo `872K → 1M`、DeepSeek `616K → 1M`、GLM-5.1 `100K → 200K`；`glm-4.5-flash` 仍按 32K 显示——它是唯一实测共享的一款（128K 窗配 96K 输出，输入只剩 32K，满额发就会 400 code=1261）。
- 顺带把「进度条分母 / 压缩阈值 / 设置页括注」三处的公式合并成一份纯函数，以后不会再出现「设置页 1M、侧栏 872K」这种自相矛盾。
- 请求侧的输出上限也按同一判据分支：没标共享的模型不再被夹输出（1M 窗口堆到 900K 输入时，以前会把输出压到 96K 以下）。未核实的模型先按官方标注跑，真撞 1261 再补标——错误提示里会说明这件事，方便反馈。

### 修复 · 智谱模型调不了思维强度（用户实测：同步 11 个模型，一个开关都没有）

- **根因**：① 14 款模型只有 `glm-5.2` 标了「支持思考」；② 发参函数只会发 `disabled`、从不发 `enabled` 与档位——等于开关只能关不能开。
- 现在按模型分三态：`glm-5.3` / `glm-5.3-flash` / `glm-5.3-flashx` **强制思考**（只发 `enabled`，绝不发 `disabled`，官方会直接拒绝请求），档位 低 / 高 / 极高（`low` / `high` / `max`）；`glm-5.2` 可开可关；其余 10 款一个字段都不发。
- 顺手修掉一个会直接 400 的隐患：思维强度是全局单槽位，在小米里选「关闭」再切到 GLM-5.3 会把「关闭」带过去，现在按模型拦掉。

### 安全 · 五项 P1（2026-10-30 全仓审计，详见知识库 `24-安全审计20261030.md`）

- MCP 读文件工具接上 256KB 上限，几百 MB 的日志不再整份进内存、进模型上下文（响应带 `truncated` 与 `totalBytes`）。
- MCP 未设置路径白名单时，启动向 **stderr** 打一条一次性提醒（stdout 是 JSON-RPC 通道，不碰）。
- 更新源的 commit id 在出口统一校验，异常 id 不再可能拼进写盘路径（坏 id 走 mtime 降级）。
- mermaid 渲染 `securityLevel` 从 `loose` 收到 `strict`，模型输出里的图不再能塞任意 HTML。
- 界面 CSP 收窄：去掉遥测死配置的两个域名与 `unsafe-eval`，删掉残留的 devtools 脚本。

## 3.92.2 — 2026-10-29

> 本版处理用户实测报上来的三件事：更新把「你改过的」判错（把上万条文件全算成改过）、
> 诊断包看不出错误有没有记到、更新合并用哪个模型不能选。根因与验证过程见知识库
> `13-游戏更新功能设计.md` §13.3.4。

### 修复 · 更新把「没改过的文件」判成改过（用户实测：2785 组冲突 / 10261 个「你改过的」）

- **根因**：判定「这个文件你动过没有」用的是纯字节比对。社区仓库里的脚本基本是 LF，而本地这份（换过编码、被编辑器另存过）大量是 CRLF、还有近 4000 个文件带 UTF-8 BOM——同一个文件只要换行风格不同，字节就全不一样，于是**每个文件都被判成「你改过」**，一路滚成上千组冲突、上万条「你自己改过的文件」。全新解压、一次都没开过档的包同样中招。
- 现在比对前先把换行（CRLF / 孤立 CR）与 BOM 归一，再做指纹；归一规则幂等、二进制文件不参与（按内容里的 NUL 与扩展名双闸判断）。写入与校验仍按原始字节，落盘内容一个字节都不改。
- 归一后的指纹刻意做成**和旧记录同一种编号**，所以升级后第一次更新就能用上：`update-state.json` 里那些「别人机器上按 LF 算出来的」旧指纹，与新算法算出的指纹可以直接对上，不需要用户做任何操作，也不用等第二次更新。
- 顺带修掉同一处的三件事：① 你**删掉**的文件不再被算进「替换」计数，单独说明「你删掉的 N 个文件不会被恢复」；② 上千组冲突不再逐个弹窗——超过 20 组先问一次整体做法，且支持「剩下的都这样」；③ 静默合并加了单轮超时，卡住不会拖一晚上。

### 修复 · 比对不可靠时先问，而不是默默改

- 新增可信度自检：本地记录与社区新版对不上的比例过高时，先弹一次「这次比对可能不准，你希望怎么办」（全部保留你的 / 全部用社区的 / 取消），而不是照着一份不可靠的比对结果动手。

### 修复 · 诊断包看不出「错误到底记到没有」（用户实测）

- 关于页的「操作日志 / 排障」说明补全覆盖面：工具调用元数据 **+ 插件运行时错误**（界面按钮触发的失败、未捕获的异常与 Promise 拒绝、侧栏渲染崩溃，含堆栈）。
- 诊断包头部新增统计行，例如「运行时错误: 3 条（宿主 2 / 界面 1）」并逐类列出；**0 条也明写 0**。导出完成的提示同步带上条数，导一次就能确认捕获链路在不在工作。

### 新增 · 合并用哪个模型，每次合并前选一次

- 更新遇到「你改过、社区也改了」的文件时，合并前会让你选这次用哪款模型，可跨家选（DeepSeek / MiMo / BigModel 全部清单），标了「推荐」的是各家旗舰款，并提醒「合并质量决定你改过的代码保不保得住」。
- 默认选中你当前在用的那款（回车即不改）；只列**已填密钥**的家，避免选了调不通。选了免费款或小号模型会给二次确认，可直接「换一款」。
- 这次选择只作用于这次合并：对话结束自动还原，聊天用的模型一点不变；结果弹窗里会写明这次合并用的是哪一款。

### 修复 · BigModel 在线同步后免费款从下拉消失（#62）

- 模型下拉此前是「在线清单整体替换内置清单」，而官方 `GET /api/paas/v4/models` 不返回免费款——填 Key 自动同步一次，免费六款就从下拉里消失。改为**内置为底座、在线只加不换**：免费款与「· 免费」标记都在，官方新增的模型照样出现；DeepSeek / MiMo 同享这条规则。

## 3.92.1 — 2026-10-29

> 3.92.0 只以开发版 vsix 流出（tag `v3.92.0` 对应开发版，正式渠道从未发布），版本号已被占用；
> 本版在其上修复「关闭高亮」的切换失败与语义、新增插件全局错误日志，并把待修复清单
> #50/#52–#61 一并修完。3.92.0 的内容见下节。

### 修复 · 「关闭高亮」切换失败（用户实测反馈）

- 设置页「EraBasic 语法归属」点「关闭高亮」报「命令不在允许列表里」：webview→命令白名单漏登记新命令 id，现已修复；gate 新增**反向检查**（webview 实际发送的命令必须都在白名单里），防止下一个态再加时再漏。

### 修订 · 「关闭高亮」= 保留原版 Ruby 配色（用户实测反馈）

- 「关闭高亮」从绑纯文本改为绑 VS Code 内置 **Ruby**：关掉 EraBasic 着色后保留原版 Ruby 配色，不再「把自带的高亮一并关了」——这也与「卸载本扩展即归还 Ruby」的行为自洽。（平台限制不变：关闭态补全/跳转/符号一并失效，设置页已明示。）
- 3.92.0 开发期已切过「关闭高亮」的用户升级后自动迁移：纯文本关联改写为 Ruby。

### 新增 · 插件全局错误日志（诊断包自动带上）

- 插件自身的运行时错误此前只进瞬态输出通道，用户没法导出——本次三类错误全部落入审计日志，**「导出诊断包」自动包含**（照旧发一个 txt 就能排障）：① 界面按钮触发的失败（如命令执行出错）；② 未捕获的异常 / Promise 拒绝；③ 侧栏界面的渲染崩溃与未处理错误。错误风暴自动折叠，脱敏纪律与既有审计一致。

### 修复 · 更新检查「已是最新」可能漏报

- 一条渠道检查失败（如 jihulab 超时）而另一条只有旧版时，旧版会弹「当前已是最新版本」——刚发布的新版本被静默吞掉。现在渠道失败会跟着说出口，并提供「打开 Release 页面」入口。

### 修复 · BigModel 免费款「1261 Prompt exceeds max length」四件套

- **根因**：BigModel 的窗口**含输出**——glm-4.5-flash 带 96K 满额输出上限时实际输入预算只剩 32K，对话涨过即 400 拒绝且自动重试 3 次全败，进度条却显示「余量充足」。
- 请求侧输出上限按预估输入自动夹紧；上下文进度条与自动压缩阈值全供应商改用「有效输入预算」（窗口−预留输出）口径；确定性失败（400/422 等）不再原样重试 3 次；1261/401/429 错误翻成人话并指出路（压缩对话 / 换长窗口模型），不再吐裸 JSON。

### 新增 · 模型记忆与免费标记（快速切换 × 设置页）

- 底部快速切换切走再切回，现在会恢复你为该家选过的模型（此前被覆盖回默认档）；菜单价格行跟随记忆的模型，不再永远显示默认档。归属校验保留：记忆的模型若已下架/属别家，仍兑底默认档。
- 模型下拉里免费款显示「· 免费」标记（按定价派生，在线同步回来的新模型同样适用）；BigModel 设置卡新增「刷新模型列表」+ 填 Key 后自动同步官方模型列表。

### 修复 · 更新中心界面三处

- 结果页备份路径不再重复出现两条且措辞不一（单一来源）。
- 「取消更新」改为进度条旁的醒目按钮（原为一行小字，用户实际没注意到——它是唯一能安全中断并自动回滚的入口）。
- 结果页新增「撤销这次更新」真按钮 + 备份目录一键打开（此前撤销入口只在一次性弹窗里，错过就没了）。

### 修复 · 免费款模型卡「高级」区出现孤行「0」

- 两档缓存价全 0 时，React 条件渲染把数字 0 渲染成字面「0」孤行。免费六款全部受累，已强转布尔。

## 3.92.0 — 2026-10-28

> 仅以开发版 vsix 流出（tag `v3.92.0` 对应开发版），未在发布渠道上线。

### 新增 · 语法高亮开关

- 「EraBasic 语法归属」扩为三选一：era harness / sasami.erabasic / **关闭高亮**。关闭 = 把 `.erb/.erh` 绑到纯文本（当时语义），新命令「关闭 .erb/.erh 语法高亮」+ 状态栏一键恢复。（平台限制：关闭态补全/跳转/符号一并失效，设置页已明示。3.92.1 起「关闭高亮」改绑内置 Ruby 并保留原版配色，见上节。）

### 新增 · MiMo 入口自动路由提示与实时调用路径

- 小米 MiMo 设置卡新增两行信息：常驻提示「按密钥前缀自动路由（sk- 按量 / tp-·ttp- Token Plan）」+ 当前调用入口实时显示（随密钥输入即时变化，未识别前缀警示色提醒）。UI 与请求共用同一判据 `mimoRouteForKey`，基址字面量被门禁锁在 shared 层。

### 新增 · 智谱 BigModel provider

- API 设置列表新增「智谱 BigModel」（小米之下、OpenAI 兼容之上），聊天框快速切换菜单同步加条目。
- 14 款 GLM 模型目录：5.x 平价四款（默认 `glm-5.3-flash`）、一维阶梯三款 + 长文款（成本按实际 prompt tokens 精算、显示区间，DeepSeek 峰谷同款）、免费款六款（零成本，带旧代提示）。
- thinking 开关与 MiMo 同构（`thinking.type`），思考内容流式显示；usage/成本三档口径与 DeepSeek/MiMo 一致。

### 修复 · eraTW 更新：整合包误判根因 + 更新中心可视化

- **根因修复**：第三方整合包（mtime 多样、无大批次）首同步被整树误判「你改过，社区也改了」（真实事故：590 个冲突窗口、连 CSV/图片都被判冲突）。现在首同步按本地 NOW_VERSION 定位上游历史 commit，拿那棵 tree 当基线做真三方比对——整合包绝大多数文件回归「干净覆盖」，冲突骤降到真实改动；mtime 批次判定降为兜底，兑底命中强制询问。
- **更新中心面板**：全程可视——计划清单（组级+逐文件两级复选、滚动/搜索/全选反选、冲突数异常警告）、执行进度（分阶段 N/M 计数、可取消）、AI 合并工单队列（超 200 上限自动分轮接力，废除静默「全部保留你的版本」）、结果报告（本次保留未更新的文件清单导出 + localOverrides 查看与清除）。
- **弹窗文案**：冲突卡改短名（角色组/文件名），完整路径移入明细。
- **U5–U9**：备份目录名加秒级防同分钟覆盖；归档下载按 Content-Length 校验、截断包不入缓存且报错指路；磁盘预检计入新增内容；备份失败清理半成品目录；部分回滚后可重试。

## 3.91.14 — 2026-10-28

> 双知识库彻查：内置快照只抓了 `docs/Reference`、解析器认不出 `#LOCALSIZE` 这类带记号的名字、检索层不带 `#` 就查不到，三层缺口叠加，导致模型把目标工程 21,878 处局部变量元素数声明当成「重复变量定义」删掉。本轮从数据层一路修到写盘层。

### 修复 · 知识库数据与检索

- **内置指令快照从 1 个目录扩到 3 个**：`docs/Reference`（312 条）＋ `docs/Emuera`（20 页 → 65 条，**按 `###`/`####` 小节切段**）＋ `docs/tutorial`（27 条）。条目 312 → **404**，可检索名字 653 → **725**，覆盖上游 359 页。此前 `#LOCALSIZE`、`#DIM`、变量作用域这类语法/规格问题**两个知识库都查不到**。
- **规格页必须切段**：`Emuera/function.zh.md` 一页 19KB，整页入库会被 `MAX_BODY_CHARS=4000` 截断（模型看到的正文里根本没有 `#LOCALSIZE`），且搜索时单页霸榜。切段条目带 `localOnly`，**不随线上刷新**（否则 26 段会并回一页再被截断）。
- **带记号的名字现在能认**：`extractName` 原本只认 `[A-Za-z_]\w*`，`#LOCALSIZE` / `@EVENTLOAD` / `[SKIPSTART]` 全被丢弃。新增 `extractDirectiveNames`，四种形态（`#X` / `@X` / `[X]` / 裸大写）都收；`#### LOCAL` 这种无反引号的标题也能当小节边界。
- **不带 `#` 也能查到**：`findReference` 加第二轮「去记号」匹配，`LOCALSIZE` 与 `#LOCALSIZE` 等价；`search_reference` 加「同页最多 2 条」，搜 `function` 不再被 26 段霸榜。
- **未命中给出口**：`formatReferenceHits` / `formatKnowledgeHits` 不再只说「找不到」，改为给三条出路（换英文原名 / `mode=names` 看库里有什么 / `web_fetch` 上游文档站）。

### 修复 · 在线层

- **可发现新页**：本地快照没有的名字，会用上游 `search/search_index.json` 检索一次再按 `sourcePath` 拉正文，结果标 `origin=discovered`。此前在线层只能「按已知 id 取正文」，本地没有的永远查不到。
- **`id` 不再拼进 URL**：规格页切段后 id 会含 `#` 与 `/`（`Emuera/function#LOCALSIZE`），新增 `sourcePath` 字段专供取上游，`SAFE_PATH_RE` 只放行 `docs/**/*.zh.md` 且拒 `..`。
- **失败记忆按页面记**：原来一页 404 会把整个 `baseUrl` 拉黑 3 分钟，等于把「某页不存在」放大成「知识库全挂」；现在只有网络级错误（TLS / `ENOTFOUND` / timeout）才升格为全局冷却。
- **TLS 错误翻成人话**：本机 Node 访问 `api.github.com` / `raw.githubusercontent.com` 报 `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`（企业代理/杀软中间人），意味着**在线知识库在本机很可能从未成功过**、一直在静默回退本地。现在会明说「本次使用内置离线快照」并给出 `NODE_EXTRA_CA_CERTS` 的解法；数据管线加了 `curl` 兜底，`--offline` 也不再偷偷联网。

### 新增 · 语法知识条目

- 新增第 8 条内嵌条目 `erabasic-syntax-directives`（`domain: syntax`，6 铁律 + 3 反模式）：`#LOCALSIZE` / `#LOCALSSIZE` 是**每个函数各自**的局部变量元素数，不是变量定义；值必须 > 0 的常量；忽略或未声明时回退 `VariableSize.csv`（本工程 `LOCAL,200` / `LOCALS,100`）；`#` 指令必须紧接 `@函数名`，位置错了**上移不要删**；事件函数里只取最先执行的那次设置。
- 标题刻意避开「容量」二字 —— 该词已被 `project-structure-discipline` 钉成检索排序锁，抢了会让工程结构条目搜不到。
- `#LOCALFSIZE` 单列一条边界说明（EM+EE 扩展，`docs/Emuera` 未收录，目标工程 0 处使用），**不与 `#LOCALSIZE` 并列**。

### 新增 · 写盘两道确定性防线

- **备份落点守卫**（`checkEraWriteTarget`）：脚本树里的 `.bak/.orig/副本`、以及 `X.ERB.bak` 这种「脚本的备份形态」一律拒绝，指路工程根 `_备份/<日期>_<用途>/`。拦在 `diffViewProvider.open` **之前** —— 否则 `open` 会先 `mkdir` 出目录再失败。工程根备份区、口上目录要求的 `*.txt` 正常放行。
- **局部变量元素数丢失硬拦**：`write_to_file` / `replace_in_file` 若删掉某个仍存在函数的 `#LOCALSIZE` / `#LOCALSSIZE` / `#LOCALFSIZE`，直接拒绝并列出原行号。**不误拒**的四种情况都放行：同函数内换位置、改数值、整段函数删除（交给 `missing-label`）、文件过大只看开头时跳过检查。
- 合并校验新增 `directive-loss` 问题码，`MERGE_SYSTEM_PROMPT` 同步加硬性约束；日志诊断对 `#行只能在函数声明后立刻使用` 改为「上移到 `@函数名` 之后，⛔ 不要删除」并显示源码行。

### 改进 · 提示层与工具描述

- `era_domain` 新增三条语法铁律与两条备份禁令；工具路由加第三类「语法/预处理器不归 `era_knowledge`，一律走 `era_reference`」。
- `era_reference` / `era_knowledge`（插件侧 2 处 + MCP 侧 2 处）统一声明覆盖范围与「**不是上游全量**」—— 此前模型把「库里没有」误读成「这东西不存在」。

### 数值勘误

- 目标工程 `#LOCALSIZE` / `#LOCALSSIZE` 实测 **21,878 处**（10,970 + 10,908，分布在 1,416 个脚本文件里），早期文档写的 38,667 有误。
- 删掉容量行的回退值：本工程 `CSV/VariableSize.csv:119-120` 写着 `LOCAL,200` / `LOCALS,100`（引擎内建默认 1000 / 100 只在文件未指定时生效）。且工程里 **95% 的声明值写的是 `1`**，所以删掉多数是「从 1 变成 200（变大）」—— 拦它的理由不是「一定崩」，而是没人要求过的静默改动 + 量级无法人工复核。

### 验证

- 核心库 `npm test` 155 例 = 154 过 / 1 跳过 / 0 败；插件侧 `node test/update/run.mjs` **448/448**；`npm run gate` 12/12；双侧 typecheck 0 错；`node esbuild.mjs --production` 通过。
- 新增 `test/update/era-write-guard.spec.ts`（14 例，含真实工程 8 条路径的误拒检查）与 `test/spec-parse.test.ts`（9 例）。

## 3.91.13 — 2026-10-27

> 更新渠道改造：把「GitHub 直连 + 第三方镜像」换成「GitHub / jihulab」两条**互不相干**的发布渠道。

### 变更

- **移除镜像前缀机制**。原来的「用镜像下载」是把 GitHub 地址拼到 `eraHarness.update.mirrorPrefix`（默认 `gh-proxy.com`）后面，只解决"下载慢"；GitHub 整条链路不可达时，按钮再多也没用。
- **新增 jihulab 渠道**（`https://jihulab.com/eraharness/era-harness`）。检查更新**分别**问两个渠道，任一条能连通就出候选；两个按钮各自从自己的源下载，**不自动换源**——悄悄换源等于替用户决定信任谁。
- **校验按渠道各自来**：GitHub 用接口的 `assets[].digest`；GitLab 没有摘要字段，改用同一 Release 里配套的 `era-harness-<ver>.vsix.sha256`。拿不到校验依据的渠道**不出现按钮**，而不是降级成"不校验"。
- **移除配置项 `eraHarness.update.mirrorPrefix`**，设置目录生成物同步重建。原来填过前缀的用户改用两个渠道按钮即可。
- 文案：`直接下载`/`用镜像下载` → `从 GitHub 下载`/`从 jihulab 下载`；失败提示不再出现"改用镜像"。
- **关于页与仓库元信息改指 jihulab**：设置页「Release 页面」链接、`package.json` 的 `repository.url` 从已被风控的 GitHub 账号改为 `jihulab.com/eraharness/era-harness`；关于页说明重写，删掉 `eraHarness.update.mirrorPrefix` 与"改用镜像"的旧描述，改为两条链路互不兜底的说明。

### 验证

- `test:update` 421/421（渠道隔离、体积未知、checksum 资产匹配、第三方域名双渠道拒绝）；`npm run gate` 12/12；双侧 typecheck 绿

## 3.91.12 — 2026-10-25

> 诊断/审计增强（Stage 2），对应 HANDOFF「诊断包不足清单」六项 + 新发现三项；与 3.91.11 的解析器修复配套，为下轮复测与第三方远程取证提供数据面。

### 改进

- **请求层审计事件（`api`）**：`retry`（挂在既有 onRetryAttempt 回调）、`error`（首 chunk 失败）/`stream_error`（中流失败）、`usage`（每请求 input/output/cacheRead/cacheWrite tokens + 费用）。此前重试与 HTTP 错误审计零痕迹——第三方用户失败循环在诊断包里只有 start/abort（08 #46 实测），截图里的费用与上下文用量也不存在。
- **解析修复遥测（`parse` 事件）**：`parseAssistantMessageV2` 增加可选统计出口，DSML/dots/孤儿归并/杂引号/task_progress 剥离的命中次数在每轮流结束时（仅非零）落一条 `repairs` 摘要。「模型干净」与「被修干净」从此可区分——MiMo 复测判据②的验收盲区（方言全靠容错消化、审计看不出）补上。
- **cacheHit 双写合并**：同一次 read_file 此前由 ToolExecutor 与 handler 各写一条审计（间隔 ~200ms，一条无 ms），统计双计。现在 handler 命中缓存时经 `taskState.readToolAuditMeta` 传递元数据，ToolExecutor 单点合并为一条带 `cacheHit`/`readCount` 的事件。
- **审计 provider/model 实况**：①ToolExecutor 改持 getter（Controller 切 provider 时直接替换 `task.api`，构造期捕获的旧引用会拼出 `provider=free + model=旧模型` 的嵌合记录，08 #46 实锤）；②请求时快照 `lastRequestProviderInfo`，abort 事件优先取「当时实际服务的 provider/model」，不再受事后切换设置影响；③新增 `task/resume` 事件（任务重建后 turn 归零从此有边界解释）。
- **设置摘要补生效 baseUrl**：deepSeek（内置固定）、MiMo（按密钥前缀推导，只出 URL）、free 池说明（忽略自定义模型 id 与 baseUrl）。方言表现强依赖请求路径，单一 openAiBaseUrl 分不清 DS 官方与第三方端点。
- **导出增强**：update 事件折叠（超 500 条窗口时保留最近 10 条、其余折成一行机器可读摘要，不再挤占 tool/api/parse 额度）；每条审计补 ISO 时间戳（epoch ms 无法与 UI 时间对账）。

### 验证

- `test:update` 422/422（新增 6 例：api/parse 白名单、snapshot 擦洗与 cap、update 折叠三态、ISO 同源、dialect-guard 判定正反例）；`test:free` 26/26；`test:toolcall` 56/56；双侧 typecheck 绿

## 3.91.11 — 2026-10-25

> 本轮修复出自 v3.91.10 三模型同题复测（08 #43 判据①残留）与第三方用户 river.ai 端点卡死反馈（08 #46）；根因与逐字取证见知识库 12 §12.26、08 #45/#46。

### 修复

- **DSML 分隔符单竖线变体（第三方卡死根治）**。第三方用户在 river.ai 端点（provider「openai」+ deepseek-ai/DeepSeek-V4.1-Flash-1017）上 DSML 控制 token 以**单竖线** `<｜DSML｜` 泄漏成正文，解析器只认双竖线 `[｜|]{2}` → 整块落正文、零工具执行、原样重试循环烧钱（同一调用块重复 6 次，任务卡死）。分隔符放宽为 1-3 根、全角/ASCII 混排同色处理；display-clean 补单竖线半截标签的尾部裁剪（`<｜DS` 不再渲染成正文）。注：所谓「切到免费 provider 后正常」实为审计假象——free 渠道是硬编码模型池（无 DeepSeek 候选），用户实际是换到池内 Qwen 才正常；审计 provider/model 嵌合（旧 handler 引用 + 实时设置拼接）的修正随后续版本跟进。
- **DS 链式闭标签归并（A 族）**。v3.91.10 复测残留主形态：参数闭标签内嵌下一参数 opener（`</｜｜DSML｜｜ parameter name="regex" string="true">下一参数值`，且 task_progress 伪参数连属性引号都不闭合），旧正则不认带属性的闭标签 → path/regex 被吞进前一参数值 → 缺参红字/Invalid path/污染值静默执行。现在链式闭标签按「关当前参数 + 开下一参数」归并，未知参数名只关不开（残值丢弃不污染）；补裸闭标签 `</｜｜DSML｜｜>`（无 keyword，常连发两个）按「先参数后工具」消歧；散落的裸分隔符在无上下文时清理。
- **孤儿 XML 混合体还原（B 族）**。`<path>ERB</parameter>` 用通用闭标签收口、后续参数用 `<parameter name="regex">` 开标签（无任何方言包裹），旧激活门要求包裹证据故不修。激活条件放宽为「消息含 parameter 标签语法」，防腐蚀由新加的 **content/diff/command 值保护区**承担——保护区参数值内的 `<parameter name="X">` 文档示例一律原样保留（这正是 2026-10-24 收紧激活门时担心的场景，现在两头都顾住了）。
- **污染值不得静默执行（修复目标升级）**。解析器防线之外新增执行前守卫（`dialect-guard.ts`）：定位类参数（path/regex/file_pattern/url/query 等）含 DSML 分隔符或方言标签语法时拒绝执行、报错指名污染参数并计一次 mistake。实弹依据：msg9 的 file_pattern 带 DSML 残片仍 outcome ok，rg 得 "Found 0 results" 被模型误信——静默污染比红字危险。审计新增 `snapshot` 字段（仅报错调用携带，≤1000 字符、排除 content/diff/command、过密钥擦洗），诊断包从此能看到残片完整形状。
- **未知方言循环熔断**。未知变体整块落正文 → 零工具执行 → 模型对 noToolsUsed 反馈原样重发无限烧钱。现在无工具正文的方言签名（`invoke name="已知工具"` / DSML 分隔符，结构判据）连续同文时计入既有 mistake 熔断，3 轮弹 mistake_limit 打断；不注入提示词，首见轮留自纠机会。
- **search_files 失败归因修复**。rg 失败（regex 非法等）被一律误报为 "the path may not exist"——模型被误导反复修 path 自纠失败（turn 6/19 实弹）。现在按目标目录的 fs 存在性归因：目录确实缺失保留原文案；路径存在时指认 ripgrep 失败并附首行错误与 regex 自查提示。

### 改进

- **孤儿工具闭标签不再落聊天区**。模型补发上一工具的迟到闭标签（`</era_symbols>`，本轮实弹 3 次）整段落成独立文本块反复出现在聊天区；整块恰为已知工具闭标签的文本不再渲染，DSML 标签形态残片同步清理（解析层与 api 历史保持原样，仅展示净化）。

### 验证

- `test:toolcall` 56/56（新增 15 例：A 族链式闭标签×3、混用形态、B 族孤儿混合体×2、单竖线/ASCII 混排、content 保护区防腐蚀、孤儿 parameter、裸分隔符、分块流式×2、display-clean×2）；`test:update` 416/416；`test:free` 26/26；双侧 typecheck 绿
- 真实任务回放：`tasks/1792900662485`（DS 33 轮）此前 6 个污染轮（turn 4/5/6/19/21/22）全部完整还原为可执行工具

## 3.91.10 — 2026-10-25

> 本轮全部修复出自 v3.91.9 三模型同题实弹复测（deepseek-flash / mimo-v2.6-flash / Qwen3.8-27B）暴露的四族问题；根因诊断与证据原文见知识库 12 §12.25、08 #42 回填。

### 修复

- **流式截断态解析三修（deepseek 起手缺参 + EINVAL 根治）**。真实任务取证推翻了两个旧假设：①EINVAL `mkdir '...py<'` 不是模型输出畸形——模型原文标签完整（content 在前 path 在后），是**流式预览路径绕过了路径守卫**：partial 参数值在流尾停在闭合标签中间时（`_tmp_search6.py</path` 而 `>` 未到），解析器终值化把半截闭标签吞进 path 值，`handlePartialBlock` 拿脏路径去 `diffViewProvider.open()` 直接 EINVAL，`execute()` 的 `[<>]` 守卫根本没机会跑。修复：解析器终值化只剥「当前参数闭标签的严格前缀」残片；`handlePartialBlock` 补同款守卫（partial 含尖括号静默跳过预览，暂态不报错）。②DSML 混血形态重复闭标签（`</execute_command>` 先到、DSML `</invoke>` 又还原一个）：DSML 归一器现在对普通工具闭标签清空 `openTool` 记账，避免二次还原；同时**不对普通闭标签做重复删除**——早闭合孤儿形态的第二个 `</write_to_file>` 是模型自我纠正的真实闭标签，删了会废掉孤儿归并。
- **早闭合孤儿参数归并**。DS 把参数闭标签写成 DSML token（`</｜｜DSML｜｜ parameter>`）后提前收口 write_to_file、把 `<path>/<content>` 裸写在工具块外再补第二个闭标签——参数留在孤儿区，报 missing required parameter 反复重试。现在「同一工具闭标签出现两次 + 中间是纯参数对序列 + 孤儿区带来首块缺失的参数」三个条件齐备时删第一个闭标签归并；两次独立的正常调用、三次自我重试混正文的真实 msg1 都不触发（防误并测试在案）。**纯度判定用状态机逐对扫描而非单正则**——实测回溯会让惰性 `[\s\S]*?` 跨过第一个 `</path>` 吞掉正文直到远处另一个 `</path>`，纯度判定被击穿导致误归并。
- **MiMo 方言流式泄漏根治（展示层）**。`<tool_call><function=search` 泄漏不是解析失败——解析全程正确、工具全执行了——是流式截断点把半截方言标记渲染成了 say:text，且文本块随后变成工具块时已落盘的 partial 消息无人回收。展示净化抽成纯函数 `display-clean.ts`：补齐完整方言包裹残片清理（`<tool_call>`/`<function=名>`）+ 尾部不完整标签裁剪兼容 `=` 形态（旧正则只认纯字母标签名）；partial 正文净化后为空则跳过 say（从源头杜绝，不做事后撤回）。thinking/function_calls 等既有清理行为不变。
- **Standalone 命令执行乱码两修**。实弹证据显示 python 仍按 GBK 输出——任务走的是 backgroundExec（Standalone）路径，v3.91.9 的 PYTHONUTF8=1 只注入了 VS Code 终端路径。①Standalone spawn env 补注入 `PYTHONUTF8=1`；②输出解码改逐 chunk **UTF-8 严格解码失败回退 GBK**：cmd.exe 自身的本地化报错（「不是内部或外部命令」）恒按控制台代码页写 stderr，这是 PYTHONUTF8 射程外的第二乱码源，实测回退解码后该报错完整可读；末尾可能截断的多字节序列留待下一 chunk 拼合，混合编码输出按 chunk 各取所长。

### 改进

- **search_files 双编码搜索（拆除 DS 自写 python 脚本的最后依据）**。eraTW 工程有无 BOM 的 CP932 文件，ripgrep 默认按 UTF-8 搜不到 CJK——DS 第 1 轮推理原话「CP932 文件读不出」正是它放弃内置搜索的直接依据（v3.91.9 修的行号不是本轮主因，归因改判见知识库 12）。默认遍之后追加 `--encoding shift-jis` 第二遍合并；默认遍已命中的文件不采纳第二遍结果（防 UTF-8 文件转码假阳性）。`mergeEncodingPasses` 纯函数 + 真实 rg 的 CP932/UTF-8 混合 fixture 集成测试锁定。read_file / search_files 工具描述同步声明已实现的编码能力（read_file 本就支持 BOM/UTF-16/CP932 自动解码），让「编码顾虑」失去事实基础。
- **read_file 读目录给可读提示**。模型把游戏根目录当文件读取时（本轮实弹出现 1 次），原样会抛 EISDIR 天书；现在批准流程之前拦截并提示改用 list_files / era_symbols / search_files。

### 验证

- `test:toolcall` 41/41（新增 13 例：DS 混血形态×2、MiMo 官方模板×3、孤儿归并正反例×3、msg1 全文形态、content-before-path 整段、分块流式回放×4、display-clean 单测×3）；`test:ripgrep` 11/11（新增 3 例）；`test:update` 416/416；`test:free` 26/26；双侧 typecheck 绿；esbuild --production 重打包
- 新增**分块流式回放测试基建**（`test/toolcall/stream.spec.ts`）：单发用例捕不到流式态 bug——EINVAL 脏 path 与 MiMo 泄漏残片都只存在于 chunk 截断态；现按危险边界切片、逐累积步断言解析结果与展示净化结果

## 3.91.9 — 2026-10-24

### 修复

- **search_files 匹配行带行号（根治「模型自写 python 脚本取行号」的螺旋）**。同题实弹取证（三模型对比）实锤：匹配行无行号是模型绕开工具自建 `python -c` 流水线的第一诱因（deepseek 单 4 次命令、Qwen 单 5 版临时脚本全为此）。输出从 `│原文` 改为 `│{行号} | {原文}`（对齐 read_file 的 `N | text` 风格），上下文行保持裸文本。顺带三处截断治理：ripgrep 行数上限按 8 行/结果估算（`--json` + `--context 2` 下每结果约 7 行，旧按 5 行估算会在 ~350 结果处提前掐断）；行数上限截断尾部可见（不再静默）；字节超限提示改为预算预扣——旧实现只在「恰好装得下」时追加，紧贴上限时提示本身被静默丢弃。纯函数抽到 `ripgrep/format.ts`，新增 `test:ripgrep` 8 例。上游 cline#8659 / #14747 未修（主动分叉）；cline#13771 报的「每文件只留 1 条匹配」经核对不存在于本实现。
- **Windows 终端 python 输出乱码根治**。python 在 Windows 管道下 stdout 默认按 cp936 编码，而宿主按 UTF-8 解读——含中日文的命令输出变成 `EXTRA??????ݮ` 式乱码（纯 ASCII 行不乱，故「同一份输出有乱有不乱」），实测反复诱导模型误判文件编码、加参数重跑命令。终端创建时 env 注入 `PYTHONUTF8=1`（等效模型侧摸索出的 `-X utf8` / `sys.stdout.reconfigure` 修法，对 POSIX 无副作用）。上游 cline#10378 未修。
- **task_progress 清单复读止血**。实测 deepseek-flash 32 轮复读同一份清单 60 次（独立任务 42 轮 74 次）、输出 31.6k token（¥0.21）；MiMo 0 次复读同样答对（2.2k / ¥0.04）。提示词明确：仅清单实际变化（新增/完成/改写/重排）时携带 task_progress 参数，无变化时完全省略、禁止复读同一清单。

### 已知问题（取证在案，裁定缓修）

- 命令输出双份计入 api 历史：工具结果（`Output:\n...`）与下一条请求的 environment_details（`### New Output`）各带一份；`getUnretrievedOutput` 的 `lastRetrievedIndex` 在完成事件后的迟到块不推进所致。每命令一次性重复、其后进 prompt cache，量级几百 token；执行链核心路径 + 双路径时序变体，风险大于收益（上游 cline#5176 未修）。详见知识库 12 §12.24.4 / 21。

### 验证

- `test:ripgrep` 8/8（新增）；`test:toolcall` 25/25；`test:update` 416/416；`test:free` 26/26；`test:deepseek` 4/4；双侧 typecheck 绿；核心库 130 测试绿；esbuild --production 重打包
- v3.91.8 实弹复测（同题三模型，`08` #38–41）：两个 deepseek 会话（32/42 轮）原始方言 token 泄漏 **0**（修复前基准 16/58 = 27.6%，#38 销项）；MiMo 全程无假工具调用（#39 部分正面）；#40 根因改判（无行号而非上下文不足）；#41 未触发待测

## 3.91.8 — 2026-10-24

### 修复

- **DeepSeek V4 官方直连的「工具调用泄漏 + 输出畸形」根因修复（移植上游 cline PR #11392，修 cline#11339）**。旧实现把「响应流思考行为」与「R1 历史思考回放」绑在同一个判定上，V4 系（deepseek-flash / deepseek-v4*）也被套上 R1 回放——上游已实锤这会把 V4 的输出带歪（原生 DSML 工具标记泄漏进正文、输出不可解析）。现拆成两个独立判定（`shared/deepseek-request.ts`，`test:deepseek` 锁定）：V4 保留思考流（温度/reasoning_effort/reasoning_content）但不再回放历史思考；同一 delta 内 reasoning 先于 text 产出。旧 `deepseek-reasoner` 行为不变；MiMo 路径不受影响（官方硬性要求回传）。
- **MiMo 官方训练模板方言完整支持**。小米官方模板的工具调用格式是 `<tool_call><function=名><parameter=参数>值</parameter></function></tool_call>`（等号、无引号）——此前解析器只认 `<parameter name="X">`，模型一旦输出「母语」参数会整体丢失。现归一器接受 `<parameter=X>` 等号形式与 `</function>` 收工具口，成对 `</tool_call>` 闭包裹一并清理。同时**收紧激活条件**为方言包裹证据（`<tool_call>`/`<function=`/dots 包裹），无包裹正文里的合法 `<parameter name="...">` 文件内容不再被误改（新增防腐蚀回归）。
- **路径守卫扩展到全部文件类工具**。方言残片混入路径（如 `_tmp_scan.py</path`）此前只在 write_to_file 有防线，EINVAL 天书会从其他工具冒出；read_file / search_files / list_files / apply_patch 现统一拦截含 `<`/`>` 的路径并返回可读错误（apply_patch 只查 patch 头部的文件路径，正文合法尖括号不受影响）。
- **熔断「仍然继续」真正有效**。循环检测升级触发的熔断，此前点「继续」只重置计数——模型原样重犯、再升级、再熔断（实测评测任务死循环）。现「继续」且未附文字时向下一轮注入换策略提示（明示必须换工具/换目标/换拆解）；附文字反馈的路径不变。

### 改进

- **search_files 上下文 1 → 2 行（对齐上游 cline#13384）**。此前实际只带 1 行上下文（注释一直写着 2），实测是模型抱怨「上下文不够」转而自写临时 py 脚本检索的诱因之一。
- **审计 taskId 口径统一**。ReadFileToolHandler / GlobalMemoryToolHandler 共 5 处审计此前用 ULID，与其余路径的数字 taskId 分裂，导致诊断包按任务聚合时记录错分；现全仓统一为数字 taskId。

### 验证

- `test:deepseek` 4/4（新增）；`test:toolcall` 25/25（新增 3 例：MiMo 官方模板等号形式、无包裹 `<parameter>` 正文原样保留、无包裹孤儿 `</invoke>` 原样保留）；`test:update` 416/416；`test:free` 26/26；双侧 typecheck 绿；esbuild --production 重打包
- 双真实故障任务 replay 无回退：MiMo 方言任务 8/8 回合还原为可执行工具；DeepSeek 任务 58 回合照旧解析

## 3.91.7 — 2026-10-24

### 新增

- **免费池隐私开关「仅使用不收集信息的模型」**。设置 → API 配置 → 免费模型卡片新增复选框：勾选后路由链先于 listing 门控剔除所有收集提示词的渠道（当前即 Kilo「明文收集」），仅剩 OVHcloud（欧盟托管、零数据保留、不用于训练）；开启时连 Kilo 清单拉取也一并跳过（省一次网络请求），表格中被排除渠道行降透明度并挂「已排除」徽标。贯通链与 OVH Key 同构：state-keys → proto（Settings 192 / ApiConfiguration 90）→ 转换 → handler → 链组装；候选全空时报错文案区分「隐私开关导致」与普通失败。注意：开启后仅剩 OVH 匿名约 2 次/分钟，可用模型减少、更易触发限流。

### 池维护

- **移除已死的免费候选（17 → 15 项）**。执行前实拉 Kilo listing（402 行）实证：`Inkling Small` 免费版 2026-10-23 终止（仅存付费行 $0.45/$1.00）；`Ling 3.0 Flash Sante` 彻底下线（kilo.ai 模型页 404 / listing 无行 / 镜像全无）。池内其余 5 个 Kilo 候选全部健在。基础版 `ling-3.0-flash` 在 listing 为付费行（kilo.ai 官网页虽标免费，但 `:free` 变体不在 API 清单）→ 补位不成立（收录即路由到付费模型），不补。vision 链首选顺延 Dots3-Note；`listingMatch` 机制随唯一使用者消亡休眠保留。
- **核查留档**：OVH 的 Mistral-7B-Instruct-v0.3 已于 2026-10-01 移除（官方 lifecycle：07-02 公告 / 10-01 移除，实拉 `/v1/models` 22 项无此 ID）——该模型从未入池，无物可移；池内 Mistral Small 3.2 / Mistral Nemo 已被 OVH 列入退役表（2026-11-04 移除），宽限期内仍可调用，届时须复检移除。

### 验证

- `test:free` 26/26（新增 3 例：隐私开关链组装剔除 / 带图仅剩 Qwen2.5-VL / handler 不拉 listing 且 Kilo 零调用）；`test:toolcall` 18/18；`test:update` 416/416
- 双侧 typecheck 绿；`esbuild --production` 与 webview 构建重打包；bundle 校验：死模型 ID 0 命中、开关字段（host 侧）与 UI 文案（webview 侧）均在

## 3.91.6 — 2026-10-24

### 修复

- **撤销更新后，更新状态文件跟着回滚（此前会让插件从此误报「已经是最新的了」）**。更新成功时 `.era-harness/update-state.json` 已被写成新快照，而撤销只还原游戏文件、不还原状态 → 下次更新把所有旧文件判成「用户改过」并返回 up-to-date——游戏实际停在旧版本，插件还说没问题。备份目录里其实一直躺着 `state-before.json`（设计如此），是生产路径漏了这步。现在撤销时读回状态；更新前没有状态（首次更新）则删掉状态文件；老备份没有该文件时保持原行为。
- **更新中途失败且回滚没跑干净时，不再谎报「什么都没变」**。原实现无条件宣称已恢复原状，即使回滚途中有的文件还原失败（被杀毒/游戏占用）。现在 `rolledBack` 如实反映回滚结果；有残留时明说「有些文件可能停在更新到一半的状态，需要手动处理」，并给出备份目录。
- **用户确认的计划 ≠ 实际执行的计划**。确认之后要重新联网取最新、重新扫盘、重建计划，中间还可能隔着一整段对话式合并——期间社区推了新版本，写盘集合就会和确认过的不同，而原来的 `confirm: () => true` 把安全闸门短路了。现在新增 `planFingerprint()`（纯函数）对两份计划做指纹比对：一致直接放行；漂移就把新清单再弹一次，用户重新拍板。
- **写后校验的结果不再被丢弃**。更新完会对全部写入文件做 sha1 复核，但结果从不展示——磁盘内容不符也照常报「更新完成」。现在校验没过就点名文件（最多列 5 个）、建议重跑更新。
- **项目画像不再把 CP932 文件读成乱码**。画像的全部文本读取（emuera.config / lazyloading.cfg / DIM.ERH / 全部 CSV/ALS）此前裸用 `readFile(utf8)`：CP932 解成 U+FFFD、BOM 留在首字段（首条 CSV 的 id 直接解析失败）——而核心库自己的编码安全通道 `readTextFile` 正是为这两种情况写的。现全部改走该通道。
- **编码采样不再在第 1024 字节硬切**。采样点几乎必然切在日文多字节字符中间，让无 BOM 的合法 UTF-8 文件被误判成 CP932（统计失真还误导写回决策）。现在截断点退到整行边界（与 `readTextFile` 同策略），且不再为看 1KB 把整个大文件读进内存。

### 验证

- `test:update` 416/416（新增 14 例：状态回滚 3、诚实回滚 2、计划指纹 6、文案 3；`plan-drift.spec.ts` 已注册进 `run.mjs`）
- 核心库 `test` 130/130（新增 4 例：CP932 解码、BOM 剥离、采样边界、超长单行）；`test:free` 24/24
- 双侧 typecheck 绿；`esbuild --production` 重打包；biome 无问题
- 未修复的中低危问题（15 条，含 `src/core/update/http.ts` 零测试盲区）已带 file:line 证据落盘到工作区知识库 `21-已知问题清单.md`，按 P1/P2/P3 排序待销项

## 3.91.5 — 2026-10-23

### 改进

- **ERB 编辑的 SEARCH 匹配规则写进了领域提示**。`replace_in_file` 是通用工具，提示词只说「逐个字符匹配，包括空白、缩进、行结尾」，没说过三件模型反复踩的事：
  - **缩进是制表符时，重复 N 次也是重复 N+1 次那行的子串** —— 只给「缩进＋正文」当 SEARCH，会误命中相邻缩进级别的行。实测里是靠断言 count 从 1 跳到 3 才发现的。
  - **同一句台词在剧情分支里常出现多次**（复制粘贴的剧情）。按「命中几次就放行」处理会误伤后续分支；正确做法是按出现顺序逐块改。
  - **「顺手统一格式」是破坏性操作**：给 `CALL` 补右括号、给地文行补「」、批量把半角标点换成全角（Emuera 词法器只认半角，会连代码位的逗号/括号/取反一起吃掉）、在改写处新造顿号 —— 这几件事在真实校对里都造成过返工。
  - 这四条来自集群知识库 `erabasic/erb-text-edit-pitfalls.md` 的实证（K42 / K67 / K72 / K139 轮次），已摘进 `era_domain.ts` 的「编辑铁律」，**只在探测到 Emuera 工程时渲染**，普通项目完全不受影响。
  - 为什么不写进 `replace_in_file` 的提示词：那是所有项目共用的工具描述，塞 ERB 规则会污染写 JS/Python 的项目。

### 验证

- `test/update` 402/402（新增 5 例：`era-domain-prompt.spec.ts`）
- 变异检验：① 把 `\\t` 改回 `\t`（模板字符串里会变成真制表符）→ 红；② 删掉「不给 CALL 补右括号」→ 红
- tsc 0 错；biome 无问题

## 3.91.4 — 2026-10-23

### 修复

- **MiMo 一次同步回来 7 个模型，其中 4 个根本不能聊天**。`/v1/models` 回的是「这把密钥能访问的全部模型」，小米按用途分成三类：语言模型 3 个（`mimo-v2.6-flash` / `-pro` / `-pro-ultraspeed`）、ASR 1 个（`mimo-v2.5-asr`，¥0.5/小时音频）、TTS 3 个（`mimo-v2.5-tts` / `-tts-voiceclone` / `-tts-voicedesign`，限时免费）。语音模型走 `/audio/*`，选进聊天必然报错。
  - `/v1/models` **只回 id、不返回任何类型字段**，所以只能用 id 里的 `asr` / `tts` **段**判断（前后必须是 `-` 或边界，不是子串匹配——否则将来叫 `xxx-ttsx` 的新模型会被误藏）。判据收成 `isChatCapableModelId()`。
  - 卡片文案改成「已从 MiMo 同步 3 个对话模型（另有 4 个语音模型不在此列）」。**不静默藏**：用户在控制台明明看到 7 个，下拉里只剩 3 个却没人解释，比列出来更让人困惑。
- **点「打开诊断目录」弹出「打开外部程序时出错 / Failed to open: 系统找不到指定的文件。(0x2)」**。命令确实执行了（`[runCommand] era-harness.openDiagnosticsFolder` 在日志里），目录也确实建好了（`<globalStorage>/diagnostics` 里有 audit 文件），失败在最后一步 `vscode.env.openExternal(vscode.Uri.file(dir))`。
  - **实测证据**：同一路径 `explorer.exe <dir>`、`cmd start "" <dir>` 都能正常打开；目录存在且有内容。所以不是路径问题，是 VS Code 打开**目录**时底层 ShellExecute 拿到了 0x2（该用户目录是 `C:\Users\用户名`，含中文，怀疑是原生层传路径丢了编码）。
  - **真正让这个 bug 变难查的是我们自己**：`openExternal` 失败时**不抛错、只 `resolve(false)`**，老代码 `await` 完就当成功了，既没打开、也没有任何我们自己的提示，用户只看到 VS Code 弹的裸错误框。
  - **修法**：Windows 上直接起 `explorer.exe`（路径由 Node 以 UTF-16 传给 CreateProcess，不经过 VS Code 的 opener）；起不来才退回 `openExternal`，并**检查它的返回值**；两条都失败就把路径显示出来、给一个「复制路径」。判定收在 `open-in-os.ts` 的 `openFolderInOs()`，只写一份。
  - 只看 `spawn` 事件、**不看退出码**：explorer.exe 即使成功也常返回 1。

### 验证

- `test/update` 397/397（新增 8 例：1 例覆盖那 7 个真实模型 id 的对话/语音判定，7 例覆盖打开目录的各条分支）
- 变异检验：① 判定恒为 `true` → 红；② 去掉 `asr|tts` 段边界 → 红；③ 把 `openExternal` 的 `false` 当成功 → 2 例红；④ 去掉 Windows 走 explorer 的分支 → 红

## 3.91.3 — 2026-10-23

### 修复

- **MiMo 请求同时带 `api-key` 与 `Authorization: Bearer`**。官方文档自相矛盾：curl 示例用 `--header "api-key: $MIMO_API_KEY"`，Python SDK 示例用 `api_key=`（SDK 只会发 `Authorization: Bearer`）。实测**无法区分**——无效 key 在「无头 / Bearer / api-key / 两者都给」四种情况下返回的错误体逐字相同，所以拿不到「服务端认哪个头」的证据。两个都带上：认哪个都能过，多一个头不会导致失败。
  > ⚠️ **仍未证实用户那把 key 本身是否有效**。判断方法见下方「如何自查密钥」。
- **聊天错误块渲染成 `[MIMO] 401401 Invalid API Key`**。`ErrorRow` 把 `code` 和 `message` 直接拼在一起，而服务端回的 `code` 就是 `"401"`、`message` 自己也以 `401` 开头。新增 `isDuplicateErrorCode(status, code)`，只比结构化字段（不读文案），重复时不显示 code。
- **设置页把 401 说成「接口返回了 0 个模型」**。`refreshOpenAiModels` 原来把所有异常 `catch` 成 `values: []`，调用方只能看到空列表——于是 401、断网、账号下真没模型三者长得一模一样。现在抛出真实原因（`formatModelListError` 只读 HTTP status / axios code / 服务端 message），卡片上直接显示 `同步失败原因：401 Invalid API Key`。

### 如何自查密钥（不依赖插件）

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "api-key: sk-你的密钥" \
  -H "Content-Type: application/json" \
  -d '{"model":"mimo-v2.6-flash","messages":[{"role":"user","content":"hi"}],"max_completion_tokens":8}' \
  https://api.xiaomimimo.com/v1/chat/completions
```

返回 `200` = 密钥有效（那就是插件的问题，请把日志给我）；返回 `401` = 密钥被服务端拒绝（与插件无关，去控制台确认密钥是否启用/是否属于 Token Plan）。

## 3.91.2 — 2026-10-23

### 修复

- **底部「切换模型来源」菜单里没有小米 MiMo**。菜单的条目是硬编码的 `free / deepseek / openai` 三项，MiMo 加进来时只接了设置页，没接这里。现在补上，排在 DeepSeek 之后（付费区）。
- **点 DeepSeek 会「切到小米」——其实是切了 provider 但没换模型 id**。快速切换只写 `planModeApiProvider / actModeApiProvider`，把上一家的模型 id 原样留在原地；设置页那套「只纠正明显属于别家清单的 id」的判据（`shouldResetModelForProvider`）根本没被调用。
  - **实测后果**（`task_metadata.json` + `ui_messages.json` 硬证据）：`provider=deepseek` + `model=mimo-v2.6-pro` → 请求打到 **DeepSeek 官方**，回 `402 Insufficient Balance`；再切回 MiMo 后又一路 `401`。
  - **修法**：判据收成 `modelIdToWriteOnProviderSwitch(provider, currentModelId)` 放进 `@shared/api`，设置页与快速切换**调同一个函数**，且 provider 与 modelId 同批原子写入。这是本项目第 5 次栽在「同一判据写了两份，只改了一份」上。
  - **再加一道闸**：`createHandlerForProvider` 在发请求前用同一函数再校验一次，命中就在日志里写明「模型 id 属于别家，本次改用默认档」。UI 哪条路径再漏改，也不会把 A 家的模型名发到 B 家的端点。
- **密钥首尾空白统一吃掉**。粘贴时很容易带进空格，`Bearer sk-xxx ` 会被服务端当成另一把 key（401）。在 `buildApiHandler` 入口处对 DeepSeek / MiMo / OpenAI 兼容三家的 key 统一 `trim()`。MiMo 的基址还由密钥前缀（`sk-` / `tp-` / `ttp-`）决定，空白会让前缀判定和请求头一起错。
  - 注：**没有证据表明这就是本次 401 的原因**，属于防御性收口；真实原因待用户核对密钥后确认。
- **MiMo 设置卡片不再静默吞掉同步失败**。以前 `catch {}` 之后只显示「同步失败，暂用内置清单」，用户分不清是断网还是密钥被拒。现在把真实原因打出来，并在 401 时给出可操作提示（确认复制完整、末尾无空格；Token Plan 密钥需已订阅套餐）。

### 说明

本版同时充当**更新靶子**：3.91.1 的新更新器（进度条 / 三档超时 / 可选镜像）是装上去之后才开始工作的，`releases/latest` 若仍停在 3.91.1，它一次都跑不起来。发 3.91.2 才能让它第一次真正执行，顺带验证 `withProgress` 进度条位置、`installExtension` 的 90 秒 race、取消能否掐断 undici reader、以及三个下载按钮的返回值映射。

## 3.91.1 — 2026-10-22

### 修复

- **点「下载并安装」像没反应 —— 其实是真的失败了**。三条实测证据：装完仍是 3.90.0；`globalStorage/.../updates/` 目录建了但**是空的**；Release 资产实测只有 **≈34 KB/s**（7.6 MB 要约 4 分钟）。四个叠加原因：
  1. 下载**零进度上报**，4 分钟里屏幕上什么都不变；
  2. 失败只弹**非模态 toast**，且弹在进度条还开着的时候（通知区只剩最后一条）；
  3. `checkInFlight` 把「检查」和「下载安装」罩在**同一把锁**里，下载挂住时它一直是 `true`，再点只回一句「正在检查更新，请稍候」；
  4. 下载 `fetch` **没有任何超时**，卡住就永远卡住。
- **下载现在有可视化进度**：右下角通知进度条，文案形如 `下载中 42% · 3.2/7.6 MB · 812 KB/s · 约剩 1 分`（整数百分比或 ≥200ms 才上报，速率 500ms 采样 + EMA 平滑），**可随时点「取消」**。分阶段：连接 → 下载 0–90% → 校验 90–94% → 安装 94–100%。
- **两把锁拆开**：`checkInFlight` 只罩「查 API」，新增 `installInFlight` 罩下载安装。下载中再点「检查更新」会明确回一句「正在下载 vX，进度在右下角」，不再假装在检查。
- **所有弹窗移到进度条之外**：检查用的进度条先退出，再弹「发现新版本」；下载失败的错误框也在进度条关闭后才弹，不会被压住。
- **三档超时**：首字节 15 秒 / 停滞 30 秒 / 总计 10 分钟；检查 GitHub API 也加了 20 秒超时（超时会放锁，不会一直转圈）。取消或超时一律删掉 `.part`，当前版本不动。
- **流式落盘**：`fs.open(.part)` + 逐块 `write`（背压显式、内存恒定），边下边算 sha256；第一块就验 ZIP 头，GitHub 回 HTML 错误页时立刻失败，不白下 8 MB；全部校验通过才 `rename` 成正式名，`.part` 绝不交给安装器。
- **设置页按钮不再假死**：`检查更新` 加了 loading 态（「已发起…」+ disabled）。第二步（下载安装）在扩展侧已脱离命令链，gRPC 立刻返回。

### 新增

- **「用镜像下载」是可选项，不是自动行为**：发现新版本的通知现在给 `[直接下载] [用镜像下载] [复制下载链接]`。
  - **直接下载**只走 GitHub 官方地址，永不改道；**没有任何按速度自动切镜像的代码**。
  - **用镜像下载**只在「配了前缀 **且** 资产带 sha256」时出现；点了才走镜像，且字节必须通过 sha256 校验才落盘。镜像只负责传输，域名白名单（`TRUSTED_RELEASE_PREFIX`）一个字都没放宽。
  - 镜像失败**不在镜像之间重试**，直接回官方源并在进度文案里写明「镜像不可用，改走直连…」；**摘要不匹配不自动回退**（那属于安全事件），只给「用直连重试」按钮。
  - 新增配置 `eraHarness.update.mirrorPrefix`（默认 `https://gh-proxy.com`）。**留空则镜像选项彻底不出现**。
  - 为什么只内置一个：今天实测 `ghfast.top` 20 秒超时、`ghproxy.net` 返回 HTTP 500、`gh-proxy.com` 200/1.35 秒且前 64 KB 与本地逐字节一致。镜像死得快，其余交给用户自己填。
- **「复制下载链接」手工退路**：把官方地址写进剪贴板，可用浏览器/下载器拉取后在扩展面板「从 VSIX 安装」。
- **安装步骤兜底**：`installExtension` 加 90 秒 race。超时**不删 vsix**（VS Code 可能还在读），改提示「已交给 VS Code，请到扩展面板确认；若版本没变，检查扩展是否被「固定」」。

### 已知限制

- **从 3.90.0 升到 3.91.1 这一跳仍走旧逻辑**：旧版没有进度条、没有超时，还是静默 4 分钟。想看到新 UI，需要 3.91.1 → 3.91.2 那一跳。
- 仓库里 `fetch` 是 Node 原生 undici（`src/shared/net.ts`），**不读 VS Code 的 `http.proxy` 设置**；34 KB/s 有可能就是这个原因，但本次未实测确认（已记入 `知识库/04`）。
- 不做断点续传（8 MB 一次性下完即可），不做 webview 内嵌进度条。

## 3.91.0 — 2026-10-22

### 修复

- **模型反复读同一个文件**：不是单点 bug，而是三层叠加，一起收口。
  - 循环检测从「只认严格连续」改为**滑动窗口**：最近 12 次调用里同一调用出现 ≥3 次即软警告（同一调用只警告一次），≥5 次直接升级；「读 A → 读 A → 搜一下 → 读 A」这种间歇重复不再能绕过阈值。
  - 同一文件同一行区间从第 3 次读起**只回 `[SAME CONTENT]` 短标记**，不再重复回全文；第 2 次仍给正文并标注「第 N 次读取」。不同区间、编辑后的重读都正常返回。
  - 文件列表把同文件同区间的重复读**合并成一行并标 `×N`**，不再刷屏；分组头仍按真实调用次数计数，界面与日志一致。
  - 编辑文件后自动清空该文件的重读历史与计数，避免把「改完再读」误判成循环。

### 新增

- **操作日志 / 排障（诊断）**：`<globalStorage>/diagnostics/audit-YYYY-MM-DD.jsonl` 记录每次工具调用（工具名、目标、行区间、是否命中缓存、同一区间第几次读、耗时、结果、provider/model）；只记元数据，**不记对话正文、不记密钥**（白名单字段 + 强制擦除 `sk-…`/`Bearer …`/长哈希）。每日轮转、单文件 8MB、保留 14 天，写盘失败不影响任务。
  - 设置 → 关于 新增「导出诊断包」「打开诊断目录」两个按钮（命令面板同名命令）：导出的 `diagnostics-*.txt` 含插件/VS Code/系统版本、**脱敏设置摘要**（provider/model/思维强度/温度/是否有 key）与最近 500 条审计记录。
  - 日志始终开启，不新增 `eraHarness.*` 配置项；靠轮转与保留期控制体积。
- **小米 MiMo（Xiaomi MiMo）供应商**：OpenAI 兼容基址 `https://api.xiaomimimo.com/v1`，密钥独立保存（`mimoApiKey`），模型列表在填入密钥后自动同步（内置 `MiMo-V2.6-Flash` / `MiMo-V2.6-Pro` 作为种子），plan/act 模型信息与 DeepSeek 同构。
  - 深度思考走官方 `thinking: { type: "enabled" | "disabled" }` 开关（只有开 / 关，无档位；官方默认开启，选「关闭」才发 `disabled`）；端点 400/422 明确拒绝该参数时自动去参重试，并记住该端点 30 分钟。
  - 设置页提供「打开 MiMo 开放平台（余额）」「注册 / 登录」「API 文档」三个入口，并提示邀请码 `PTA7TX` 可得 10 元试用赠金。
  - 切换 provider 时，若当前模型 id 不属于目标 provider 的内置清单，自动写回其默认 id（避免 `deepseek-flash` 被发到 MiMo 端点）。
- **DeepSeek 设置页补「API 文档」入口**（`https://api-docs.deepseek.com/zh-cn/`）。

### 审查后修复（同日代码审查）

- **审计日志只对完整调用记账**：流式分片（partial）不再写日志——一次工具调用会触发几十个分片，旧实现会在日志里写出几十条半截路径的「成功」并把缓存命中/次数的统计冲成噪声。
- **审计结果可信**：`outcome` 由执行路径直接返回——异常、handler 正常返回的 `toolError`、用户拒绝/重复调用/计划模式拦截（`denied`）、取消（`cancelled`）都能区分；旧实现只覆盖抛异常一条路径，且绝大多数失败仍记 `ok`。
- **导出诊断包不再丢最新事件**：同日分片按「日期 + 分片号」降序读取，合并与截取由纯函数保证「最新在包尾、只保留最新 N 行」；不再依赖字典序（`-2.jsonl` 会排在基础文件之前的坑）。
- **同区间第 3 次确实降级**：首读也播种区间计数（`commitRangeRead` 统一两个分支），修正旧实现「实际第 4 次才降级、日志与提示都少记一次」的 off-by-one。
- **审批流下的读不再拆两行**：合并键把「无区间」视为通配，`ask→say` 重新折叠为一行；且只有两条已完成调用才累加 `×N`（单次读取不会显示成 ×2），无区间消息也不会抹掉已完成行的区间。
- **编辑后失效更准**：路径改为归一化后精确比较（编辑 `foo.ts` 不再误清 `foo.ts.bak`/`myfoo.ts`，`a\\b.ts` 与 `a/b.ts` 视为同一文件），并从 `apply_patch` 的 patch 文本提取受影响路径（之前对 apply_patch 完全失效）。
- **切 provider 改为一次原子写入**：旧实现连写两次全量配置且不 await，后一次会用旧 provider 覆盖前一次，可能出现「UI 已切到 MiMo、请求仍走 DeepSeek」。
- **切 provider 不再误改模型 id**：只有当前 id 明显属于别的 provider 时才写回默认 id；否则不碰 `modelId`——避免把在线同步/手填的非内置 id 静默换掉。切到 OpenAI 兼容（读独立字段 `openAiModelId`）时也不再清空用户在 DeepSeek/MiMo 上选的模型。
- **MiMo 思维开关按官方语义**：原「档位」改成「开/关」（官方只有 `thinking.type` 开关，没有档位）。
- **Provider 顺序**：下拉列表为「免费模型 → DeepSeek → Xiaomi MiMo → OpenAI Compatible」，MiMo 不再排到末尾。
- **拒绝审批终于能被审计查到**：handler 在用户点「拒绝」时是**正常返回**固定文案（不抛异常），旧实现把它记成 `ok`；现在归入 `denied`——包括 WriteToFile 带「文件未更新/未创建」后缀、ApplyPatch 的独立文案。

### 第三轮审查修复（同日：审计 / 重复读 / MiMo）

- **拒绝不再被记成成功**：`WriteToFile` 的拒绝文案会带「文件未更新/未创建」后缀、`ApplyPatch` 用另一句话，旧的全等比较把这两种最高频的拒绝记成 `ok`；现在按前缀识别，统一归入 `denied`。
- **审计不再带出正文块**：`message` 先剥离 `<file_content>` / `<initial_task>` 等块再压到 80 字；`replace_in_file` 的 SEARCH 失败、MCP 业务失败也改走 `toolError`，不再因 handler 先 push 后返回空值而在审计里隐身。（**当时的声明过头了**：SEARCH 文案只归一了一种结尾，另两种仍会漏出最多 80 字正文，已在第四轮补上。）
- **完成前复核不再算错误**：`attempt_completion` 的二次确认是流程控制，改回普通 tool result。
- **命令后重复读仍会降级**：`execute_command` 不再清空读缓存（缓存只存元数据，命中时仍重新读盘），mtime 才是「内容变了没有」的判据；`start_line` 缺省与 `=1` 归一为同一计数键。
- **被拒绝/失败的写不再白送一次全文重读**：只有 `outcome === "ok"` 的写才失效读历史。
- **MiMo 混排消息不再整批丢思考**：软警告/图片等文本会让「当前轮」窗口边界后移，带 `tool_calls` 的历史 assistant 现在一律回传 `reasoning_content`；关闭思考时则不再回传。
- **设置页不再显示错模型**：`GET /v1/models` 返回大小写不同的 id 时按归一后的 id 取元数据；切 provider 不再清空用户选的模型 id。
- **回归网**：MiMo 请求体构造下沉为纯函数 `buildMimoParams`，单测锁住 `max_completion_tokens` / `thinking.type` / 无 `reasoning_effort` / 工具参数合并；模型清单不再锁死总数。

### 第四轮审查修复（同日：审计正文 / 重复读判死 / 模型 id）

- **审计的 SEARCH 归一不再漏**：上一轮只认 `does not match anything in the file.` 这一种结尾，而 `diff.ts` 有 4 处 throw、**3 种结尾**（另两种是 `is malformatted.` 与 `matched an incorrect content in the file.`），后两种会把最多 80 字的**文件正文**写进「可以直接发给陌生人」的诊断包。判据改为钉在头部 `The SEARCH block:`（兼容 `Error <tool>: ` 前缀），结尾怎么变都拦得住。
- **MCP 失败只留「哪一类失败」**：`use_mcp_tool` 的 `isError` 文本是服务端返回的任意内容（可能是整段 JSON 或文件正文），只截 80 字挡不住；错误文本现在带结构化头 `MCP tool returned an error (server/tool)`，审计只保留这个头。
- **已降级的重复读不再判死任务**：第 3 次同区间读起只回 `[SAME CONTENT]`（本回合几乎零成本），但第 5 次会撞上 `hardEscalation` 把 `consecutiveMistakeCount` 顶到上限——yolo 模式下任务直接失败。现在已降级的读不参与第 5 次判死，延后到第 8 次；未降级的重复读仍按原规则判死。（**当时的判据选错了**：用的是 `windowCount`，见第五轮。）
- **同一次读不再写两条对不上的审计**：审计 `dedupeKey` 与内存区间计数键收口到 `readDedupeKey` / `readRangeKey` 一份归一逻辑；`start_line` 缺省与 `=1` 同键，`start_line="abc"` 也不会再写出 `p|NaN|` 这种键。
- **切换 provider 不再吃掉新模型 id**：只纠正「明显属于**别家**清单」的 id；`deepseek-v5` 这类官方新增 / 在线同步回来的 id 会被保留（旧实现静默换回默认档，与代码里自己的注释相反）。
- **DeepSeek 模型 id 也按小写归一**：`DeepSeek-V4-Pro` 之前会被当成未知模型 → 元数据落到 flash 的价格与上下文，且扩展侧还会把非规范 id 原样发出去；`isBuiltinModelId` / `modelIdBelongsToKnownCatalog` / `getModel()` / 设置页取值现在共用 `resolveDeepSeekModelId`，不再各自手写 `toLowerCase` 或 `in` 判断。未知模型仍走「保留 id + 保守默认」的老分支（不改成默认档的上限，避免高估上下文）。
- **MiMo「必须回传思考」有了真正的回归网**：`effort → 是否回传` 与 `attachToAllToolCalls` 的接线下沉为 `prepareMimoMessages`；删掉接线会让单测变红（旧测试只测 `addReasoningContent` 本身，接线删掉仍全绿）。
- **回归网**：`test/update` 342 → 353 条，新增 `model-id.spec.ts`。R1 / R2 / R4 / R6 均做过变异检验（把修复改回原样，对应用例确实变红）。

### 第五轮审查修复（同日：判死判据 / 审计前缀 / 模型 id）

- **判死判据换成「同一区间第几次读」（上一轮引入的回归）**：上一轮把「已降级的读」排除出第 5 次判死，判据用的是 `windowCount >= 8`。但 `windowCount` 是「最近 12 条非豁免调用里同签名的条数」，在 `读A → 命令 → 读A → 命令` 交替下该签名**最多只占 6 槽**，`>= 8` 结构不可达；更要命的是第一次 `hardEscalation` 为真的那一拍（第 5 次读）响应**必然已降级**，于是 `shouldEscalateLoop` 返回 false 且此后再无机会为真——**判死从此永不触发**（改之前第 5 次就停，等于把刹车拆了）。
  - 现在降级标记首行带机器可读的 `read=N`（`commitRangeRead` 的同区间累计次数，单调、与窗口占空比无关），判据改为 `readCount >= 8`；`toolName` 改成**必填**并限定 `read_file`，别的工具（或模型回显）恰好以该标记开头不再能拿到「延后判死」的豁免。
  - **回归网**：`读A/命令/读A/命令` 跑 16 轮，断言首次判死恰好落在第 8 次读。旧的纯重复 8 次用例恰好落在「能达成 8」的路径上，所以上一轮全绿也测不到这个洞。
  - **已知残留（未修）**：若模型在每次重读之间插入 ≥3 次其它调用，窗口计数始终 < 5，仍不会判死；此时每次重读只回 `[SAME CONTENT]`，token 成本已接近零，属于可接受。
- **审计的 `Error executing <tool>: ` 前缀终于剥得掉**：`handleError` 拼的是 `Error executing replace_in_file: `（**两段**：`executing` + 工具名），旧正则 `[a-z_]+` 只吃一段，前缀剥不掉 → SEARCH 归一规则实际不命中。当前没有活着的泄漏（`diff.ts` 的 4 处 throw 全被 `WriteToFileToolHandler` 就地 catch 并 return，`handleError` 到不了），但**测试锁的是一个生产不会产生的形状**。正则改为不枚举前缀段数（`Error <任意说明>: ` 一律剥掉），测试夹具换成真实形状，并新增一个**目前不存在**的第 4 种 SEARCH 结尾——锁「钉头部」而不是「枚举结尾」。
- **在线同步的模型不再在设置页出现两行**：`GET /models` 返回 `DeepSeek-V4-Pro` 时与内置清单里的 `deepseek-v4-pro` 是两个不同的键，而 `ModelSelector` 不做去重 → 同一个模型两行。合并键改用 `resolveDeepSeekModelId` / `resolveMimoModelId` 的**规范 id**，两家共用同一个 `mergeLiveModelIds`（`providerUtils.ts`），不再各写一遍。
- **已知风险（未修，仅记录）**：思维强度存在共享字段 `planModeReasoningEffort` / `actModeReasoningEffort` 里，OpenAI 兼容与 MiMo 共用。在 OpenAI 兼容下选过 `none` 的用户切到 MiMo，会直接得到 `thinking.type = "disabled"`（MiMo 的「关闭」映射到同一个 `none`）。
- **已知限制（未修，仅记录）**：降级读靠 `mtime` 判断「内容有没有变」。用 `cp -p` / `rsync -a` / 恢复旧版本等方式写入时 mtime 可能保持不变，此时降级读会继续回 `[SAME CONTENT]`，模型拿不到新内容——需要用户重新打开文件或触发一次真实修改。

### 按官方文档适配 MiMo

上一版多处参数是从「OpenAI 兼容」这个形状推测的。本次逐页读了官方文档（`/docs/zh-CN/quick-start/summary/model`、`/docs/zh-CN/quick-start/summary/first-api-call`、`/docs/zh-CN/quick-start/usage-guide/text-generation/deep-thinking`）并改了四处实质错误、补上一处价格缺口：

1. **思考参数**：官方是 `thinking: { type: "enabled" | "disabled" }`，**不是 `reasoning_effort`**。旧实现发的 `reasoning_effort` 会被 MiMo 忽略——用户选什么都等于没选。现在：默认不发（官方已默认开启），选「关闭」才发 `disabled`。
2. **输出长度参数**：官方用 `max_completion_tokens`（限制「思考 + 回答」总长），旧实现发的是 `max_tokens`。
3. **多轮工具调用会 400**：官方明确写着「历史 assistant 含工具调用时必须完整回传 `reasoning_content`，否则 400」（官方点名 Cursor/TRAE/Roo Code/Codex 这类 Agent）。旧实现没回传——现在走与 DeepSeek 思考模型同一套 `addReasoningContent`。
4. **能力与上限按官方表改写**：三款 `mimo-v2.6-*`（补上 `mimo-v2.6-pro-ultraspeed`）均为**上下文 1M / 最大输出 128K**、支持**全模态理解**与**缓存命中**（旧值 128K / 8K 且不开图像）。思考开启时 `temperature`/`top_p` 由服务端强制 1.0/0.95，因此仍不发。
5. **价格入库，成本不再恒为 0**：官方定价页（`/docs/zh-CN/price/pay-as-you-go`，公开可访问）与三张模型页逐项一致——`flash` 命中 0.02 / 未命中 1 / 输出 2，`pro` 0.025 / 3 / 6，`pro-ultraspeed` 0.25 / 30 / 60（元 / 百万 tokens，实时推理档）。字段沿用 DeepSeek 口径（`cacheWritesPrice` = 未命中输入价），模型信息行直接显示三档价；批量推理半价、联网搜索按次另计、Token Plan 按套餐扣费，均不在此表。缓存命中价 0.025 的显示精度一并修正（原固定两位小数会四舍五入成 0.03）。

配套：入口按密钥前缀自动选（实时 API `api.xiaomimimo.com/v1` 与 Token Plan `token-plan-cn.xiaomimimo.com/v1` 不互通，密钥 `sk-` / `tp-` / `ttp-`）；基址与开关映射下沉到 `src/shared/mimo-request.ts`，扩展侧与设置页在线同步共用一份，不会再漂移；模型 id 改为大小写不敏感匹配（在线同步回 `MiMo-V2.6-Pro` 不会再被当成未知模型）。

### 已知限制

- MiMo 价格是**编译期常量**（官方按量计费实时档），官方调价需发新版本才会更新；用 Token Plan 密钥（`tp-` / `ttp-`）时按套餐扣费，界面显示的是等价 token 价值，实际以控制台用量页为准。批量推理半价、联网搜索按次另计，均未建模。
- 在线同步到内置清单之外的 MiMo 模型时，元数据与单价按 flash 种子估算；若官方新增 UltraSpeed 档的新 id，成本会被低估（已知局限，见 `知识库/18` §18.9）。
- MiMo 走 OpenAI 兼容协议（`/v1`）；官方另有 Anthropic 兼容 `/anthropic` 与批量推理入口，本插件未接。`thinking` 参数被网关拒绝时的自动去参重试仍尚未用真实 Key 实测（日志会留一条 warn）。
- 设置页新增文案（MiMo 页、诊断按钮、记忆页、思维强度选择器）仍是中文硬编码，未走 i18n。
- 诊断包中的文件路径可能包含系统用户名，外发前请自行确认。

## 3.90.0 — 2026-10-21

### 新增

- **全局记忆（设置 → 记忆）**：跨工作区长期有效的用户偏好（称呼、回答语言、工作习惯、通用约定）。
  - 模型通过新工具 `global_memory`（list / add / update / remove）读写；没有 clear 模式，清空只能由用户点两次确认。
  - 每次写入在聊天里留一条 info 记录，可审计；设置页可逐条删除、一键清空、随时关闭。
  - 关闭后既不注入提示词，也不向模型暴露工具；子代理运行时不暴露写入工具。
  - 写入前统一清洗与限量（50 条 / 单条 200 字 / 注入上限 4KB），不会把错误结论静默固化成「圣经」：注入段明确写着「这是偏好，不是本工程实测事实，冲突时以代码为准」。
  - 插件只为「回答语言」「称呼」写确定性种子（写入可读名，如「简体中文」而非 `zh-CN`），用户删除后不会再被写回，也不做对话自动总结。
- **检查更新（完全按钮触发）**：只有点「检查更新」（命令面板或设置 → 关于）才联网检查，启动时不自动联网；查到新版本后还要再点「下一步：下载并安装」才会下载并安装，装完提示重载。没有静默安装、没有后台轮询。
- **OpenAI 兼容端点支持思维强度（reasoning_effort）**：设置页始终列出档位；未知模型默认「不发送」，已知思维家族按官方默认 medium 并在界面标注；显式选择才发送，端点 400/422 明确拒绝时才自动去参重试一次并记住该端点。

### 修复

- **Shell 集成不可用提示重做**：命令其实已经执行，旧文案却像报错、还夹着英文硬编码。现在是「说明 + 3 条自查 + 改用后台模式 + 官方文档链接」，容器改为 warning 配色。
- **降级提示去重**：只有真实发生降级才计数；5 分钟内不重复弹，1 小时内第 3 次才建议切后台终端。旧实现从命令开始就计数，连跑 3 条正常命令也会误报。
- **Shell 集成失败后不再每条命令白等 4 秒**：失败后 10 分钟冷却期直接走兜底；冷却不会因后续失败自动续期，终端重新获得 shell 集成（改 profile / 重开终端）时立即恢复。
- **兜底读取修正**：抓取前先切到执行命令的终端再全选复制，结束后把活动终端还给用户；读不到剪贴板时直接放弃快照，绝不让终端内容（可能含密钥）留在用户剪贴板里。
- 终端显示名从 `Cline` 改为 `era harness`。

### 已知限制

- `planModeReasoningEffort` / `actModeReasoningEffort` 是 plan/act 共享字段：从 DeepSeek 切到 OpenAI 兼容端点时会沿用上次档位（首屏会显示当前档位，可改回「不发送」；自动降级兜底）。
- 只支持 `reasoning_effort` 一种参数名；`enable_thinking` / `thinking_budget` 等 provider 私有形态后续按需加适配器。
- 全局记忆的写入工具按「可逆操作」自动放行，不打断对话；发现写错可在设置页删除或清空。
- 设置 → 记忆 页与思维强度选择器的文案目前硬编码中文，未走 i18n（界面语言为英文时这一页仍是中文）；待补 `settings.memory.*` 键。
- 更新检查完全由用户点击触发：不启动时自动检查、不静默安装；只认本仓库 Release 的 vsix 资产（官方下载域名 + 声明与实际双重体积校验 + ZIP 头校验）。

## 3.89.6 — 2026-10-21

### 修复

- **卸载 sasami.erabasic 后「收回」清不掉残留关联**：让位时写入的 `*.erb/*.erh = erabasic`，在 sasami 被卸载后 `getExtension` 读不到语言 id，原实现只删 `era-erb`，导致「收回」无效、`.erb` 仍是纯文本。现在用 sasami 的稳定语言 id 兜底清理，卸载后点一次「收回」即可恢复。

## 3.89.5 — 2026-10-21

### 样式

- 「EraBasic 语法归属」从两个并排按钮改成**二选一单选卡**：当前生效项整卡实心高亮（蓝底白字 + 勾选图标），另一项只留描边；切换时显示加载动画，完成后回读宿主真实状态（sasami 未安装时不会误亮）。

### 实现

- 新增 `UiService.getEraBasicLanguageOwner`（只读 RPC）：webview 不直接读 VS Code 配置，由宿主返回归一化后的 `era` / `sasami`。

## 3.89.4 — 2026-10-21

### 样式

- 功能设置「eraTW 工具」里的按钮重新做视觉层级：主操作用**实心蓝底 + 图标**（「检查并更新」「让 sasami 接管」），次要操作降为文字按钮（「收回给我」）；按钮尺寸从 `sm` 调回默认，不再淹没在说明文字里。

## 3.89.3 — 2026-10-21

按用户反馈，把「让位 / 更新」这类操作从隐蔽入口搬进设置页，并补齐 DeepSeek 的两个缺口。

### 新增

- **功能设置 →「eraTW 工具」**：两个真实按钮——「检查并更新」（走 `era-harness.updateGame`，仍会弹窗列改动等确认）与「EraBasic 语法归属」（「让 sasami 接管」/「收回给我」）。
- **`eraHarness.erabasic.languageOwner` 设置**（`era` / `sasami`）：把「让位」从一次性命令变成可持久、可撤销的状态；切换时自动落实到 `files.associations`（只动本扩展管理的 `*.erb` / `*.erh`）。
- **DeepSeek API 设置**：新增「打开 DeepSeek 开放平台」按钮（https://platform.deepseek.com/），以及「思维强度（reasoning_effort）」选项：低（low）/ 高（high，默认）/ 最大（max）。

### 变更

- 设置页按钮统一通过新增的 `UiService.runCommand` 调用；宿主侧维护命令白名单（不做通用 `executeCommand`），gate「命令注册一致性」会检查白名单里的 id 都在 `package.json` 里声明过。
- 按用户要求，撤掉侧边栏标题栏的让位按钮与首启弹窗：操作入口统一收进「功能设置」，状态栏仅保留状态与快捷入口。

### 修复

- `deepseek.ts` 之前完全不读 `reasoningEffort`。现在会映射成 DeepSeek 官方档位（`medium → high`、`xhigh → max`，未设置则不传、用官方默认 high），且只对思考模型发送。

### 验证

- 根/webview `tsc` 0 错；biome 0；`npm run gate` 十二道全绿（含命令白名单核对）；`test/update` 240/240。

## 3.89.2 — 2026-10-21

「举一反三」审计：把 3.89.1 修的三类问题（读错 API 层级／中央映射漏登记／能力未自述）在整仓扫了一遍，又抓到三处同类。

### 修复

- **评论区按钮点了没反应**：`reviewComment.reply` / `reviewComment.addToChat` 在 package.json 和菜单里声明为 `era-harness.*`，代码却还注册着 fork 前的 `cline-chinese.*`（改名没改全）。VS Code 按声明的 id 派发，点按钮只会报 command not found；tsc / lint / 测试全绿，因为没有任何一处检查字符串 id。现已对齐。
- **扩展会悄悄改你的全局设置**：`explainChanges` 建评论前会调 `ensureCommentsViewDisabled()`，把用户级 `comments.openView` 改成 `"never"`——影响你的所有项目、禁用卸载后也不会还原。与 3.89.0 修的 `files.associations` 是同一类问题，已整段删除（含抽象方法），不再写任何编辑器设置。
- **自动批准设置在多窗口下静默丢失**：`updateAutoApprovalSettings` 只接受版本号更高的请求，旧版本直接丢弃且不回推状态——界面勾上了、后端其实没变。现在丢弃时打一行 warn，并把真实状态推回界面（勾选框会回弹，不再骗人）。

### 新增

- **第十一道闸门「命令注册一致性」**：`contributes.commands` 声明 ⇄ `registerCommand` 注册（直写 + `commands.X` 常量两种写法）必须一一对上；反向也查「注册了却没声明」（CodeAction／内部命令走白名单）。负向验证：把 reply 改回 `cline-chinese.*` → 立刻红灯并点名缺失的命令。
- **第十二道闸门「分发边界」**：`.vscodeignore` 是显式黑名单，漏一个名字就会把开发资料发给用户——实测 `AGENTS.md` 从 3.86 一路被打进 vsix 到 3.89.1 才被发现；本地审计日志 `*-out.txt` 也差点跟着进去。现在 `AGENTS.md` / `*-out.txt` / `gate-*.txt` 均不进包，根目录零散文本文件未覆盖就红灯。

### 验证

- `npm run gate`：十二道全绿（23 条命令声明全部有注册；AGENTS.md 与本地日志不随包分发）
- `tsc --noEmit` 0 错；biome 通过；`test/update` 240/240；核心库 126 例

## 3.89.1 — 2026-10-21

3.89.0 装上后的三处实测反馈修复。

### 修复

- **「让位给 sasami.erabasic」必定失败**：弹「没有找到 sasami.erabasic，或它没有声明语言 id」。
  根因是读错了层级——`Extension.packageJSON` 是**整份** package.json，语言声明在
  `contributes.languages` 下，而代码只读了顶层 `languages`，所以永远拿到 `undefined`。
  实测 `sasami.erabasic@0.4.0`：修复前 `undefined`，修复后 `erabasic`（它的 `.erb/.erh` 就绑在这个 id 上）。
- **自动批准对 era 原生只读工具不生效**：用户把「读取全部 / 编辑全部 / 所有命令 / MCP / 身份」全勾了，
  查内置知识库（`era_knowledge`）时**仍然弹批准**。根因：`AutoApprove.shouldAutoApproveTool`
  的 switch 没有这些工具的 case，直接落到 `return false`。受影响的还有 `era_reference` /
  `era_symbols` / `setting_help` / `log_diagnose`。现在按「读取项目文件 / 读取所有文件」同档处理；
  `run_game` **仍保持人工确认**（它会弹游戏窗口、让引擎重写自己的文件），这是有意为之。
- **模型不知道自己有「更新 eraTW」按钮**：用户问怎么更新，模型只能背手册（下 zip、算 hash、分类覆盖），
  完全不提扩展自带的一键更新。现在领域提示词常驻一节「本扩展自带的能力」，要求先给按钮入口
  （侧边栏标题栏下载图标 / 命令 `era harness: 更新 eraTW（跟社区最新版）`）及其覆盖的步骤，
  再讲手工兜底；并明确模型不能代替用户点、也不能声称已代劳。

### 新增

- **第十道验收闸门「自动批准映射」**：凡是调 `shouldAutoApproveToolWithPath` 的处理器，
  其工具名必须在 `autoApprove.ts` 里有映射，否则即红——不映射的后果是「勾满了也没用」，
  而这种 bug 不会让测试变红。`RUN_GAME` 在白名单里（有意保留人工确认）现为显式记录。

### 验证

- `npm run gate`：十道全绿（新增「自动批准映射 11 个工具都有映射」）
- 插件 `tsc --noEmit` 0 错；biome 通过；`test/update` 240/240

## 3.89.0 — 2026-10-21

插件开始「解释自己」：新增内置设置目录与 `setting_help` 工具，使用者问「这个开关有什么用」时
模型不必再猜或翻源码。设置说明由构建时脚本从代码抽取，手写层只补「关掉会怎样」。

### 新增

- **`setting_help` 工具（扩展原生）**：查**本插件自己的**设置项——有什么用、默认值、取值范围、
  关掉会怎样、与哪些设置联动。参数 `key`（支持只写后缀）/ `query`（关键词）/ 都不给则列分组目录，
  纯离线。与 `era_knowledge` 分工明确：那边讲 EraBasic 工程侧纪律，这边讲插件自身。
- **内置设置目录**（`packages/era-harness-core/src/settings/`）：构建时从五个源抽取后生成 TS 常量——
  `FeatureSettingsSection.tsx` 的 15 个 `FeatureToggle`、`locales/zh-CN/settings.json` 的中文文案、
  `state-keys.ts` 的默认值、`package.json` 的 `contributes.configuration`（1 项）、
  `AutoApprovalSettings.ts` 的 9 个 action 子开关 ＋ 通知开关（11 项）。共 27 项。
  生成物入库（`data/*.generated.ts`），clone 后不装依赖也能构建。
- **手写补充层**（`data/overrides.ts`）：27 项「关闭后会怎样」＋ 与它们联动的设置，
  以及 22 项**明确不收录**的设置及理由（⛔ 不装作不知道，也不凭印象编）。
  ⚠️ 自动批准只收**活着的**开关：`enabled` / `maxRequests` / `favorites` 在代码里已标 Legacy field
  （恒为 true / 功能已移除），把它们当用户开关讲就是给错知识，因此刻意不收录并在容器条目里写明。
- **MCP 侧同名工具** `setting_help`：独立进程／其他宿主不必装扩展也能查。
- **四道新验收闸门**（`npm run gate` 共九道）：
  - 设置目录完整性：`UpdateSettingsRequest` 的 37 个字段必须 ∈ 目录 ∪ 未收录清单（当前 37/37 = 100%）；
  - 生成物新鲜度：生成物与源码不一致即红，提示重跑 `npm run build:settings`；
  - 工具登记完整性：12 个 prompt 变体 + `READ_ONLY_TOOLS` 少一处即红——
    漏登记时工具对某些模型永远不可见，而测试照样全绿。
  - 语言归属声明：`.erb/.erh` 必须由 `contributes.languages.extensions` 声明，且 `syncAssociations` 不得回退。

### 修复

- **禁用/卸载扩展后 `.erb` 变纯文本（严重，影响所有装过旧版的用户）**：旧实现把 `.erb/.erh`
  的语言归属靠**运行时写用户的** `settings.json`（`"*.erb": "era-erb"`）来抢。扩展一旦被禁用/卸载，
  语言 id `era-erb` 就没了，但那条关联还在，而 `files.associations` 优先级高于静态声明。
  于是 `.erb` 落到不存在的语言上 = 纯文本，**不会回退到内置 Ruby**，比不装还糟；开设置同步的还会传播到其他机器。
  现在改为标准做法：`contributes.languages.extensions: [".erb", ".erh"]`，语言随扩展注册/注销，
  **禁用即自动归还 Ruby**，运行时零自动写入。另外：
  - 激活时**自愈**，静默清掉旧版留在 `files.associations` 里的 `era-erb` 值；
  - 新增命令「让位给 sasami.erabasic」（写对方语言 id，状态栏常驻入口）与「收回 .erb/.erh 的语法归属」（可逆）；
  - `eraHarness.erabasic.autoTakeover` 语义收敛为「补全/跳转/符号」开关——语法高亮不再受它控制（静态声明无法运行时撤销）。
  - 代价（已接受）：同时装了 `sasami.erabasic` 的人需点一次「让位」才切回它的语法。
- **`.vscodeignore` 里两条失效的 codicons 例外规则**：`node_modules/` 已排除父目录，`!` 无法
  把子项捞回来，那两行从未生效。实测出厂 vsix 的 `assets/index.css` 已把 codicon 内联为
  `@font-face`（`./codicon.ttf` 也在包里），运行时不再请求 `node_modules/@vscode/codicons`，故删除规则并注释说明。
  （另：反馈里的 codicon 404 在 3.87.1 的 release 产物里**无法复现**——全树搜 `@vscode/codicons` 只命中 `package.json` 的依赖声明。）

### 变更

- `AGENTS.md` 文件地图补两条联动：改设置页文案要重跑生成器；proto 新增字段要进目录或白名单。

### 验证

- 核心库 `npm test`：126 例 / 125 过 / 1 跳过（新增 22 例设置目录用例）
- 插件回归：`test/update` 240 / 240，`test/free` 24 / 24
- 双方 `tsc --noEmit`：0 错；`npm run gate`：九道全绿

## 3.88.0 — 2026-10-21

一次集中的功能补全：编码安全写回落地、内嵌知识库扩到 7 条、更新工具 G1–G8 闸门全部接通、新增 `era_knowledge` 工具。

### 新增

- **编码安全写回**（`packages/era-harness-core/src/encoding/write.ts`）：落盘后按原编码 / BOM / 行尾还原并复检。
  CP932 文件不会被静默转成 UTF-8；写不回原编码时降级为 UTF-8 带 BOM 并明确告知。
  判据为纯函数，未引入 iconv-lite，核心库仍是零运行时依赖。
- **`era_knowledge` 工具**：内嵌知识条目检索（编码纪律 / 导入合并闸门 G1–G8 / 口上结构契约 / 存档迁移判据），
  每条附「症状→根因→修法」反模式，可离线。
- **内嵌知识库扩到 7 条**：新增「工程结构纪律」「主流程管线」「OBJ 数据框架与 qol 层约定」「存档迁移判据」；
  配套 `knowledge-candidates.json` 候选池（面 / 稳定性 / 裁定 / 常驻档位）。
- **更新工具 G1–G8 闸门全部接通**：`src/core/update/{gates,version,keys,labels,decode}.ts`，
  含全树调用方检索与被删函数的外部调用方检查。
- **验收脚本**：`npm run gate` / `gate:full`（`scripts/gate-baseline.mjs`）——用例数由脚本现算，
  并核对「用例登记 vs 磁盘文件」与知识候选池四处一致性。
- **仓库级 `AGENTS.md`**：本仓专属约束（分层指令、验收命令、文件联动地图），不含任何本机路径。

### 修复

- `gate-baseline.mjs` 的汇总解析只认 TAP 的 `# tests N`，而 Node 24 默认 reporter 输出 `ℹ tests N`，
  导致在 Node 24 上 `npm run gate` 恒报「没跑成（拿不到 TAP 汇总）」。

### 验证

- 核心库 `npm test`：104 例 / 103 过 / 1 跳过（跳过的是 `integration: real eratw project`，需 `ERA_PROJECT_PATH`）
- 插件回归：`test/update` 240 / 240，`test/free` 24 / 24
- 双方 `tsc --noEmit`：0 错；`esbuild --production`：EXIT 0

## 3.87.1 — 2026-10-20

仓库自洽化，无行为变化。

### 变更

- **核心库搬进仓库**：`era harness/`（日志解析、工程画像、编码安全读取、指令数据）
  移入 `packages/era-harness-core/`。原先 `@eraharness` 别名指向仓库外的 `../era harness/src`，
  导致 clone 到其他机器后无法构建；现在 clone 下来即可独立编译。
- 三处别名同步更新：`esbuild.mjs`、`test/update/run.mjs`、`tsconfig.json`。
- `.vscodeignore` 增加 `packages/**`：核心库是**构建期**依赖，esbuild 会把它内联进 `dist/extension.js`，
  运行时不需要，因此不进 vsix。

## 3.87.0 — 2026-10-20

首个带完整 era 专用工具集的本地版本。

### 新增

- **指令手册工具 `era_reference`**：内置 312 页 / 2000+ 名字的离线快照，覆盖 Emuera 全部指令；
  命中单条时优先取在线上游最新版并**整页替换**，返回结果标注来源（在线 / 内置快照 + 回退原因）。
  `ERA_HARNESS_REFERENCE_ONLINE=off` 可完全禁网，`ERA_HARNESS_REFERENCE_BASE` 可指向自建镜像。
- **引擎启动工具 `run_game`**：探测 `Emuera*.exe`（按版本号倒序，排除 `.vshost.`/`.config` 等噪音），
  以 exe 目录为 cwd 启动，等待静止后报告进程状态、**加载痕迹**与本次新写入的日志。
  支持 `action=status` / `stop`、`keep_alive`、`exe` 精确指定。
- **脚本符号检索工具 `era_symbols`**：按标签或调用点检索，过滤注释/字符串里的假标签，跳过备份目录。
- **日志诊断工具 `log_diagnose`**：自动定位最新日志，按种类归类语法错误并给出修法。
- **ERB 结构体检**：写盘后相对比较 IF/FOR/WHILE/SELECTCASE/DO/REPEAT/CATCH 块与半角括号，
  变坏时在工具结果里追加警告（不要求绝对配平，避免误伤上游本来就不配平的文件）。
- **身份分区**：本体侧 / 口上·剧本侧 / 权限全开三档，按探测到的口上目录限制作业范围。
  越界修改即使开了自动批准也必须人工确认。
- **更新 eraTW**：拉取社区版差异 → 生成计划 → 弹窗确认 → 备份后落盘，可一键撤销。
- **免费模型池**：多通道自动 failover，无需 API Key 即可启动。

### 修复

- **提示词占位标签被模型照抄**：`tool_use/formatting.ts` 里的 `<tool_name>/<parameter1_name>`
  模板会让小模型把占位符当真标签写进工具调用（实测连错 3 次触发任务中止）。
  改为真实双参数示例并显式声明「不要输出占位标签」；`responses.ts` 的重试提醒同步修正。
- **工具说明书与实现不一致**：`execute_command` 的 O1 格式说明书缺 `requires_approval`；
  `search_files` 写成 `<filePattern>` 而非 `file_pattern`；`web_fetch.prompt` 与
  `ask_followup_question.options` 标成必填但无人消费/无校验。以上全部对齐。
- **免费模型上下文窗口显示成固定 128k**：UI 之前对所有免费模型都返回通用占位值，
  改为按免费池真实窗口显示。
- **流已输出后仍切换模型**：会把「模型 A 说到一半 + 模型 B 重新开头」拼在一起，改为报错。
- **用户中止后仍可能发起下一个请求**：候选之间没有 controller 的缝隙会让停止键失效，
  改为显式中止标志。
- **Kilo 免费清单不可达时每轮等一次超时**：增加失败冷却。
- **大日志卡死宿主**：日志诊断与引擎验证原先整份读取，几百 MB 的会话日志会卡住扩展宿主；
  现在按行边界限流读取并在结果里如实标注「只看了开头」。
- **同一引擎重复启动产生孤儿进程**：注册表按 exe 路径索引，第二个实例会覆盖旧条目使旧进程无法结束；
  现在检测到活实例直接拒绝并提示先 `stop`。
- **符号检索重复解析同一文件**：同一文件的多条命中会反复读盘 + 解析，改为按文件缓存。

### 变更

- 插件简介与 README 重写：能力表按「读懂工程 / 改动与验证 / 底座」分组，补全已知限制。
- 日志「没有新内容」不再被当作加载失败：Emuera 停在标题画面时不写游戏日志，
  真实判据是引擎产物（`lazyloading*.bin` 是否重建、`sav/global.sav` 是否更新）。

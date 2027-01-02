# era harness

**面向 eraTW / Emuera 脚本工程的本地 AI 开发助手（VS Code 扩展）。**

era harness 把日式脚本工程里最容易出事的几件事——**编码、日志、指令语义、加载验证、改动边界**——做成工具自己的一等约束，而不是指望模型「注意一下」。它面向不懂 AI 的口上撰写作者和 eraTW 魔改 / 本体开发者，同时保留足够的透明度给熟悉工程结构的用户。

- **纯本地安装**：不进入 VS Code Marketplace / Open VSX，不设账号体系，不上报遥测。
- **开箱可用**：默认提供免费模型通道；也可以填入自己的 API Key（密钥只存在本机）。
- **改动可审**：每次写盘前先出 diff，审批后才落盘；越界修改必须人工确认。

> 配套核心库位于 [`packages/era-harness-core/`](packages/era-harness-core/)（日志解析、工程画像、编码安全读写、指令手册、机制知识、ERB 逻辑行读取与词表），零运行时依赖（仅 MCP server 入口依赖 `@modelcontextprotocol/sdk` 与 `zod`）。它在**构建期**被 esbuild 内联进扩展产物，不单独随分发包安装。

---

## 目录

- [它解决什么问题](#它解决什么问题)
- [核心能力](#核心能力)
- [安装](#安装)
- [首次使用](#首次使用)
- [运行环境与兼容性](#运行环境与兼容性)
- [已知限制](#已知限制)
- [设计取向](#设计取向)
- [目录结构](#目录结构)
- [构建与开发](#构建与开发)
- [许可](#许可)
- [免责声明](#免责声明)
- [贡献者与鸣谢](#贡献者与鸣谢)
- [相关链接与友情分发](#相关链接与友情分发)

---

## 它解决什么问题

eraTW 一类工程的源码是大量 `.ERB` / `.ERH` / `.CSV`，带有 UTF-8 BOM、全角符号、特殊转义和海量口上文本。通用 AI 编辑器在这里容易稳定翻车：

| 通用 AI 编辑器的常见问题 | era harness 的对应机制 |
| --- | --- |
| 按错编码或 BOM 写回，整份文件乱码 | 编码安全读写：先探测编码/BOM/行尾，写回时还原并复检 |
| 大文件整段替换，行尾与格式漂移 | 改前生成 diff，按最小差异落盘；保留原编码、BOM 与行尾 |
| 只看当前文件，漏掉引用与结构问题 | 工程画像 + 符号检索 + ERB 结构体检 |
| 改完不验证，语法错也以为生效 | 真实启动引擎或走 CLI 协议验证加载与编译警告 |
| 自动执行一切，越过身份边界改文件 | 先 diff 后落盘 + 身份范围限制 + 审批硬闸 + 备份落点守卫 |

---

## 核心能力

### 1. 读懂与检索工程

| 能力 | 说明 |
| --- | --- |
| **编码安全读写** | 支持 UTF-8（含 BOM）、UTF-16、UTF-32 BOM 探测与 CP932 兜底解码；按行边界限流读取大文件。写回按原编码/BOM/行尾还原并复检；无法写回原编码时降级为 UTF-8 带 BOM 并明确提示。当前目标工程为全量 UTF-8，CP932 兼容用于其他 era 工程与上游老文件。 |
| **工程画像** | 自动探测脚本目录、口上目录、备份目录、引擎 exe 等，**不写死** `ERB/`、`口上/` 这类目录名；靠文件扩展名与引擎产物识别，认不出时退回保守行为。 |
| **内置指令手册** | 离线快照 **410 条 / 740 个名字**，覆盖 Reference API、Emuera 语言规格（按小节切段）与教程。有网时正文整页更新为上游最新版并标注来源，取不到自动回退内置快照；本地没有的名字会自动去上游文档站检索一次。索引始终走本地快照。 |
| **内置机制知识库** | **8 条**精选条目，覆盖编码纪律、导入合并闸门、口上结构契约、工程结构与变量槽位、主流程管线、OBJ/qol 约定、版本更新与存档迁移、EraBasic 语法指令；可直接离线查询。 |
| **Emuera 日志诊断** | 解析引擎运行日志，按类别归纳语法/加载错误并给出修法。 |
| **脚本符号检索** | 按标签、调用点检索脚本符号，自动排除注释与备份目录里的假标签。 |
| **EraBasic 语言支持** | 内置 `era-erb` 语言：`.erb` / `.erh` 语法高亮、代码片段、补全、跳转/声明/符号、缩进整理（只调整前导空白，可撤销）。可与 `sasami.erabasic` 共存或让位，也可关闭着色。 |

### 2. 修改、审批与验证

| 能力 | 说明 |
| --- | --- |
| **会话读写闭环** | 每个改动先生成 diff → 用户审批 → 落盘；支持自动批准与「AI 审批」（实验性，默认关闭）：由辅助模型审查原本会弹审批的操作，可行则放行、有风险转人工。 |
| **身份与写入范围** | 本体侧 / 口上·剧本侧 / 权限全开三种身份，按身份限制可写范围；跨范围或工作区外写入即使开了自动批准也会停下来确认。 |
| **备份落点守卫** | 拒绝模型把 `.bak` / `.orig` / 「副本」写进脚本树（引擎会把脚本树里的 `.ERB` / `.ERH` 当源码加载）；要求写到工程根的 `_备份/` 等备份区。 |
| **ERB 结构体检** | 写入与补丁后，相对修改前检查 `IF` / `FOR` / `SELECTCASE` 等块以及 `{}` 行连接、`NOSKIP`、`DATALIST` 是否新增不配平；只报「相对变坏」，不误伤上游既有文件。 |
| **真实引擎验证** | `era_verify` 通过 Emuera 的 `--CliDebug` 协议（引擎 15.0.0+）提供四种模式：`parse` 全量编译并与基线比对只报新增/消失警告；`boot` 启动到标题画面并复核终态；`smoke`/`fuzz` 无人值守点按 / 随机输入自测（纯 WAIT 自动连过、报告带可复现的答案序列）——会推进剧情并可能写存档，必须显式确认。`era_drive` 保持引擎会话跨调用驱动，动作后固定回报「下一步在等什么 + 按钮清单」。`run_game` 启动真实引擎窗口，报告加载痕迹（`lazyloading` 索引是否重建）与本次新写出的日志诊断。以上都需要用户当场确认且会短暂占用引擎；`parse`/`boot`/`smoke`/`fuzz`/`era_drive` 默认隐藏引擎窗口（失败如实标注，不影响结果）。 |
| **更新 eraTW** | 拉取社区版差异 → 扫描本地改动并生成计划 → 弹窗确认 → 备份到 `_备份/update_backup_*` → 落盘，可一键撤销；冲突支持窗口化 AI 合并（含 ERB 结构校验与编码/BOM 还原）。 |
| **专属知识库** | 在设置页按游戏建立项目专属的函数/常量参考库：通过对话让 AI 读取工作区并写入 `.era-harness/knowledge/`，只注入索引；不内置任何游戏内容。 |
| **全局记忆** | 可选开启的跨项目长期偏好（称呼、回答语言、工作习惯等），每轮注入；可随时开关或编辑。 |
| **顾问机制** | 可选（默认关闭）：指定独立顾问模型，在工具模式下按需咨询，或按步数与交付前自动审阅主模型工作；建议仅供参考。 |
| **设置自述** | 问「这个开关有什么用 / 默认值 / 关掉会怎样」时，查询内置设置目录（当前 30 项：15 个功能开关 + 11 项自动批准 + 4 项 VS Code 配置），可离线使用。 |

### 3. 模型与扩展能力

| 能力 | 说明 |
| --- | --- |
| **模型提供方** | 默认**免费模型**（无需账号或密钥，经 Kilo Code / OVHcloud AI Endpoints 等公共免费通道自动路由与容错；可指定单个模型或开启「仅使用不收集信息的模型」）；另支持 **DeepSeek**、**小米 MiMo**、**智谱 BigModel**（按量 / Coding Plan）、**Kimi（Moonshot）**、**腾讯云 TokenHub**（按量 / Coding Plan）、**硅基流动**、**MiniMax**、**任意 OpenAI 兼容端点**。 |
| **辅助模型** | 可为「提示词增强」与「子代理」单独指定模型服务与模型，默认跟随主模型；密钥与思考强度跟随对应服务的主配置。 |
| **MCP 接入** | 支持 stdio / SSE / HTTP 的本地 MCP 服务器配置；MCP 在线市场已移除，需手动编辑配置或在面板中添加。 |
| **Skill 加载** | 从本地工作区与全局目录加载 `SKILL.md`，无远端技能市场。 |
| **基础能力** | 保留减法后的 Cline 内核能力：子智能体、计划/执行模式、检查点、工作树、上下文自动压缩、规则文件、Hooks、Web 工具等。 |

### 4. 界面与上手

- **中文优先界面**：侧栏集成聊天、历史记录、设置与运行引擎快捷入口。
- **新手引导与教程**：首次启动自动弹出 5 步新手引导（可在「设置 → 新手引导」重新打开）；内置入门文章、术语表、知识条目与指令手册导读；设置内提供「插件功能导览」，逐项讲解界面按钮、开关与页面。
- **看不懂直接问**：教程、知识条目与功能导览的每个词条旁都有「我还是听不懂，请你详细解释」按钮，点击后把针对该词条的问题**预填**到输入框（不自动发送、不执行工具、不改文件）。
- **东方 Project 主题皮肤**：默认「博丽·朱夜」，另有「博丽·本殿白」「魔理沙·星夜」与「跟随编辑器」；顶部常驻品牌栏可随时切换。

---

## 安装

本插件**不进入任何在线插件市场**，只通过 Release 附件本地安装：

1. 从 [GitHub Releases](https://github.com/1438998005/era-harness/releases/latest)（主渠道）或 [jihulab Releases](https://jihulab.com/eraharness/era-harness/-/releases)（备用镜像）下载 `era-harness-<版本>.vsix` 及同名 `.sha256` 校验文件。
2. 安装（或在编辑器里按 `Ctrl+Shift+P` → `Extensions: Install from VSIX...`）：

```bash
code --install-extension era-harness-<版本>.vsix
```

3. 安装完成后重载窗口。之后可在命令面板执行 `era harness: 检查更新`，更新同样会校验摘要。

---

## 首次使用

1. 用 VS Code 打开你的 eraTW 工程根目录（不是只打开单个 `.ERB` 文件）。
2. 点击左侧活动栏的 **era harness** 图标打开主面板。
3. 按首次启动的新手引导完成身份与模型设置：
   - **身份**：本体侧 / 口上·剧本侧 / 权限全开，决定允许改动的文件范围；之后可随时切换。
   - **模型**：不确定选哪个时用默认免费模型即可；也可在「设置 → API 配置」填入自己的 API Key（本地加密存储，不进入仓库）。
4. 直接在输入框描述需求（修 bug、加功能、改口上、查指令等）。涉及写文件时先看 diff，再决定批准或修改。
5. 改完脚本后，可让助手调用引擎验证，或点击侧栏顶部按钮直接启动 / 调试启动游戏。

---

## 运行环境与兼容性

| 平台 / 目标 | 状态 | 说明 |
| --- | --- | --- |
| Windows 10/11 + 新版 VS Code（1.9x） | **主用环境** | 开发、测试与打包都在这套环境完成 |
| VS Code 1.84 ～ 1.8x | **未实测** | `engines.vscode` 声明为 `^1.84.0`，但未在 1.84 上做激活验证；打包产物内含的 `cheerio` / `undici` 要求 Node ≥ 20.18.1，而 VS Code 1.84 自带 Node 18，低版本属于未验证区。遇到激活报错请先升级编辑器再复现 |
| macOS / Linux 桌面版 VS Code | **未实测** | 纯 Node 逻辑与宿主无关；终端与引擎运行相关能力依赖桌面宿主 |
| 远程 / 无桌面（Remote-SSH、纯服务器、Web） | **不可用** | 引擎运行与终端交互需要桌面宿主 |

**目标游戏与引擎**：以 **eraTW 4.981 画蛇添足版**为主要适配对象；上游当前引擎为 **Emuera Skia V21**（`Emuera_skiaV21_x64.exe`），本仓环境基准为 **V19.0.1**（2027-01-01 复测，`NOW_VERSION 20261220`；`--CliDebug` 引擎侧行为的真机复跑止于 V17.2，V19.0.1 待复跑；上游 `develop` 已更新到 `20261230` / V21，待本地更新后复核），同时兼容其他 Emuera 工程。`era_verify` 要求引擎版本 **15.0.0+**（`--CliDebug` 协议）；`run_game` 会在工作区中按版本号自动选择最新的引擎 exe。

---

## 已知限制

- **日志不能单独当加载判据。** Emuera 停在标题画面时不写游戏日志；`run_game` 报告「日志没变」不代表失败，请看同一节里的「加载痕迹」（`lazyloading` 索引是否重建）。
- **`lazyloading.bin` 只在 ERB 有改动时才重建。** 没改脚本就跑验证，本就不会出现重建痕迹。
- **强制结束不保存进度。** `run_game` 在报告完成后关闭引擎走的是进程终止，不经引擎的关闭流程，游戏内未保存的进度会丢失。
- **在线手册正文依赖上游仓库。** 取不到时自动退回内置快照并在结果中说明原因；可用 `ERA_HARNESS_REFERENCE_ONLINE=off` 完全禁止手册联网。
- **免费模型通道由第三方提供。** 模型清单、限流与可用性可能随时变化；Kilo 渠道会明文收集提示词，可在设置中开启「仅使用不收集信息的模型」只路由 OVHcloud（零数据保留、不用于训练）。任何模型调用都可能失败，可在设置中配置自己的 API Key 作为替代。
- **AI 审批与顾问不构成安全边界。** 两者都是减少确认疲劳的辅助手段，默认关闭；真正兜底的是确定性闸门（范围检查、引擎调用需人工确认、命令权限闸）与 fail-closed 的转人工策略。
- **低版本 VS Code 属于未验证区。** 见上方兼容性表。

---

## 设计取向

1. **减法优先。** 上游 Cline 的账号体系、遥测、特性开关、在线插件市场、远端配置轮询均已移除或停用，保留本地能跑起来的最小闭环；不上报遥测，不收集使用数据。
2. **改动可审。** 任何写盘前都能看到 diff；批量替换有范围提示；越界修改必须人工确认；备份不能写进会被引擎当源码加载的脚本树。
3. **判据优先于措辞。** 「加载成功」不看模型怎么说，看引擎产物有没有变化；「来源是新的」不靠猜，返回值里带「在线上游」/「内置快照」标注。
4. **路径无关。** 不预设 `ERB/`、`口上/` 这类目录名；靠文件扩展名、工程结构与引擎产物识别，认不出就退回保守行为。
5. **离线可用优先。** 指令手册索引、机制知识库、设置目录全部内置离线可用；联网只作为增强，失败时自动回退并说明原因。

---

## 目录结构

```text
src/                          扩展宿主侧（TypeScript）
webview-ui/                   侧栏界面（React + Vite）
packages/era-harness-core/    核心库：日志解析 / 工程画像 / 编码安全读写 / 指令手册 / 知识条目 / ERB 词表 / MCP server
assets/icons/                 图标与侧栏导航图标
scripts/                      构建、proto 生成、通知同步、门禁脚本
test/                         插件侧回归测试
NOTICE/                       随包同步的第三方声明（构建时由 core 源同步）
```

---

## 构建与开发

环境要求：Node.js 24（开发机）、npm。核心库自带独立 `package.json` 与 `node_modules`。

```bash
cd era-harness-plugin

# 安装插件与 webview 依赖
npm run install:all

# 生成 proto 客户端（首次或协议变更后）
npm run protos

# 类型检查 + webview 构建 + lint + 同步 NOTICE + 生产构建 dist/
npm run package

# 打出可安装的 vsix（会自动触发上面的 package）
npm run vsix
```

常用检查：

```bash
npm run gate              # 核心库测试 + typecheck + 更新流程回归基线
npm run test:update       # 插件更新/审批/结构等回归
npm run test:free         # 免费模型池回归
npm run test:toolcall     # 工具调用解析回归
npm run test:ui           # webview 组件测试（vitest）
```

只检查 / 开发核心库：

```bash
cd packages/era-harness-core
npm install
npm test                  # node:test + tsx
npm run typecheck         # tsc --noEmit
npm run mcp               # 以源码启动 MCP server（stdio，8 个只读工具）
```

> ⚠️ **改了源码必须重新构建。** VS Code 实际加载的是 `dist/extension.js`，由 `src/`、`webview-ui/` 与 `packages/era-harness-core/src/` 一起打包；只改源码不跑 `npm run package` 或 `npm run vsix`，编辑器里看到的仍是旧版本。

---

## 许可

本项目**按内容分层管理多套许可**。当前自有代码许可为 **MITNC-1.1（MIT + No Capture，SPDX：`LicenseRef-MITNC-1.1`）**；其上游项目 [the-shop/mitnc](https://github.com/the-shop/mitnc) 当前最新版本为 **v1.1**（2026-12-24 发布），本仓库 `LICENSE` 正文与其一致（版权行与范围附录按本项目调整）。

| 内容 | 许可 | 说明 |
| --- | --- | --- |
| 本项目自有代码与文档（`src/`、`webview-ui/`、`packages/era-harness-core/src/` 中上游代码、指令数据与知识条目目录除外） | **MITNC-1.1（MIT + No Capture）** | 全文见 [`LICENSE`](LICENSE)。source-available 自定义许可，**不是 OSI 开源许可**；`NC` 指 **No Capture**，不是 NonCommercial |
| 上游 Cline / Cline Chinese 派生部分 | **Apache-2.0** | 见 [`LICENSE-APACHE`](LICENSE-APACHE)；上游版权归原作者，历史版本已授出的 Apache-2.0 权利不因本项目变更而撤销 |
| 核心库 `packages/era-harness-core/src/erb/`（引擎口径的 ERB 读取器与词表） | **MIT（上游）** | 移植自 [emuera-lsp](https://github.com/Poboking/emuera-lsp)，词表单源为 [Kotera](https://github.com/Poboking/Kotera)（均 MIT）；era-core snake 方言差集表来源见 [`NOTICE/NOTICE-era-core-dialect.md`](NOTICE/NOTICE-era-core-dialect.md)（Emuera 式宽松许可）；本库修改以 MITNC-1.1 发布，见 [`NOTICE/NOTICE-emuera-lsp-port.md`](NOTICE/NOTICE-emuera-lsp-port.md) |
| 内置指令数据 `packages/era-harness-core/src/reference/data/` | **CC BY-NC 4.0** | 派生自 [emuera.sk.doc](https://github.com/qirchen421/emuera.sk.doc)，**禁止商业使用**；见 [`NOTICE/NOTICE-emuera-sk-doc.md`](NOTICE/NOTICE-emuera-sk-doc.md) |
| 内置知识条目 `packages/era-harness-core/src/knowledge/data/` | **A 类 MITNC-1.1 ／ B 类 CC BY-NC 4.0** | A 类为本集群自有知识的事实性提炼，与自有代码同许可；B 类随上游走 CC BY-NC，**禁止商业使用**；见 [`NOTICE/NOTICE-knowledge-sources.md`](NOTICE/NOTICE-knowledge-sources.md) |
| 设计参考 `agent-play-plugin`（驱动会话 / 自测模式 / 读数措辞；**未复制代码**） | **WTFPL（上游）** | 无署名义务，按仓库惯例留档；见 [`NOTICE/NOTICE-agent-play.md`](NOTICE/NOTICE-agent-play.md) |

> **MITNC-1.1 说明**：它沿用 MIT 式宽松条款（不限制商业使用），但把两类行为主体排除在授权之外——训练公开第三方作品的大模型，却对公众限制或降级合法科研（非对称研究限制）；或把前沿模型只开放给邀请制/VIP 小圈子而公众拿不到对等能力（非对称 VIP 门控）——并保留相应的文本与数据挖掘权利。公开无限权重、窄范围安全护栏、制裁/出口管制、90 天预发布测试窗等属于安全港；改正行为满 30 天可恢复授权。此前以 MITNC-1.0 发布的副本仍适用 MITNC-1.0。
>
> 上游 Cline / Cline Chinese（Apache-2.0）与 emuera-lsp / Kotera（MIT）**不能**被重许可为 MITNC-1.1，其原许可与版权声明继续适用；era-core snake 方言差集表沿用其上游 Emuera 式宽松许可的署名条件；agent-play-plugin 仅作设计参考（WTFPL，未复制代码）。内置指令数据**不是** MITNC-1.1 或 Apache-2.0，再分发时请原样保留五份 `NOTICE/` 文件、`LICENSE-APACHE` 以及每个数据文件顶部的声明。第三方依赖各自遵循其自身许可。

**分发边界**：本插件不携带任何游戏内容——分发包里没有游戏脚本（ERB/ERH/CSV）、台词、图片或存档，只有程序代码、指令手册数据与机制知识条目。

> 五份声明的事实源在 `packages/era-harness-core/`，该目录不进 vsix（源码被 esbuild 内联）。为保证安装扩展的人也能看到署名，`npm run package` / `npm run vsix` 会先执行 `npm run sync:notices` 把它们逐字节复制到仓库根 `NOTICE/`。

---

## 免责声明

- 本插件为个人开发工具，按现状提供，不附带任何担保。
- 使用者需自行确认所处理内容的合法性与授权范围，并对自己的操作负责。
- 本项目基于 Apache-2.0 许可的上游项目改造，上游部分仍按 Apache-2.0 授权（见 [`LICENSE-APACHE`](LICENSE-APACHE)），上游版权归其原作者所有；本项目自有代码按 [MITNC-1.1](LICENSE) 授权。

---

## 贡献者与鸣谢

- **Mishu** — 项目开发（QQ 1438998005 ｜ 邮箱 1438998005@qq.com / a1438998005@gmail.com）；[GitHub](https://github.com/1438998005) ｜ [jihulab](https://jihulab.com/1438998005)
- **qirchen421** — 项目开发 / 知识库提供；[GitHub](https://github.com/qirchen421) ｜ [GitGud](https://gitgud.io/qrchen)
- **March3** — 赞助

### 上游项目与内容来源

本项目建立在以下上游项目与社区内容之上，在此一并致谢（许可分层见[许可](#许可)与 `NOTICE/` 目录）：

| 上游项目 / 内容 | 作者 / 维护者 | 在本项目中的用途 | 跳转 |
|---|---|---|---|
| **eraTW 画蛇添足版** | era-games-zh 组织与贡献者 | 主要适配的目标游戏本体（只读参考，不随本仓分发游戏内容） | [<kbd>前往仓库</kbd>](https://gitgud.io/era-games-zh/touhou/eratw-sub-modding/-/tree/develop) |
| **eratw-resources** | dominare 与贡献者 | 画蛇添足版素材独立仓（素材不随本仓分发） | [<kbd>前往仓库</kbd>](https://gitgud.io/dominare/eratw-resources) |
| **Emuera Skia（懒加载自改版）** | minus010001 等 | 目标引擎行为与 `--CliDebug` 协议参考（源码只读） | [<kbd>前往仓库</kbd>](https://gitgud.io/minus010001/emuera_lazyloading_selfmodified_version) |
| **emuera.sk.doc** | qirchen421 | 内置指令手册快照与知识条目来源（CC BY-NC 4.0） | [<kbd>前往仓库</kbd>](https://github.com/qirchen421/emuera.sk.doc) |
| **emuera-lsp** | Poboking | ERB 逻辑行 / 宏表 / 改名表读取器移植源（MIT） | [<kbd>前往仓库</kbd>](https://github.com/Poboking/emuera-lsp) |
| **Kotera** | Poboking 与 Kotera contributors | 引擎词表单源（MIT） | [<kbd>前往仓库</kbd>](https://github.com/Poboking/Kotera) |
| **era-core** | LaoBro 与 era-core 贡献者 | snake 方言键清单与参数规则差集补全（Emuera 式宽松许可） | [<kbd>前往仓库</kbd>](https://github.com/LaoBro/era-core) |
| **Cline** | Cline 团队与贡献者 | 本项目 fork 血缘与上游查证来源（Apache-2.0） | [<kbd>前往仓库</kbd>](https://github.com/cline/cline) |
| **Cline Chinese** | SSYCloud 与贡献者 | 中文版 fork 基线（Apache-2.0） | [<kbd>前往仓库</kbd>](https://github.com/SSYCloud/cline-chinese) |
| **vscode-erabasic** | sasami | ERB 语法高亮 / 语言整合与内置语法资产（MIT） | [<kbd>前往仓库</kbd>](https://github.com/sasami/vscode-erabasic) |
| **vscode-eraIndent** | lunany188 | ERB/ERH 缩进规则模型（CC0-1.0，已改编为纯 TS） | [<kbd>前往仓库</kbd>](https://github.com/lunany188/vscode-eraIndent) |
| **erabasic-analyze** | udonko777 | ERB 结构检查规则码理念（MIT 或 Apache-2.0，原创实现） | [<kbd>前往仓库</kbd>](https://github.com/udonko777/erabasic-analyze) |
| **MiniMax Code** | MiniMax-AI | 顾问（Advisor）机制设计参考（MIT） | [<kbd>前往仓库</kbd>](https://github.com/MiniMax-AI/minimax-code) |
| **agent-play-plugin** | mrpopsalot | 驱动会话（`era_drive`）/ 自测模式 / 读数措辞设计参考（WTFPL，未复制代码） | [<kbd>前往仓库</kbd>](https://gitgud.io/mrpopsalot/agent-play-plugin) |
| **emuera-tty** | astartes-gaming | MCP 驱动语义 / 测试方法论 / 存档安全写设计参考（MIT，未复制代码） | [<kbd>前往仓库</kbd>](https://github.com/astartes-gaming/emuera-tty) |
| **MITNC 许可模板** | the-shop | 自有代码许可模板（MITNC v1.1） | [<kbd>前往仓库</kbd>](https://github.com/the-shop/mitnc) |

以及所有提交 issue、参与测试与反馈的社区贡献者。

交流群：QQ 1129762718（[点击加入](https://qm.qq.com/q/YjcKauGzK4)）

---

## 相关链接与友情分发

- 主仓库与 Releases：[github.com/1438998005/era-harness](https://github.com/1438998005/era-harness)
- 备用镜像：[jihulab.com/eraharness/era-harness](https://jihulab.com/eraharness/era-harness)
- **DeepSeek Harness 插件版**：[1438998005/dsh-era-harness](https://github.com/1438998005/dsh-era-harness)（Apache-2.0，同一维护者的独立仓库与独立版本线，非本篇 VS Code 版的组成部分）
- **森语 · 口上工作室（v0.6.2）**与**森语口袋（v0.1.0）** — 社区作者「巡之邱の斯塔酱」基于 era harness 二次开发的第三方客户端（Windows 客户端与 Android 客户端，面向口上作者提供开箱即用安装包）。其功能与内容属原作者所有，本项目未逐一审核、不对其自身行为负责；安装程序与校验文件在 [Releases 资产](https://github.com/1438998005/era-harness/releases/tag/v3.103.3) 友情分发，源码可向作者索取。

---

> 上游血缘：[Cline](https://github.com/cline/cline) → [Cline Chinese](https://github.com/SSYCloud/cline-chinese)。
> 本仓库为其减法改造版，与上述团队无隶属关系。

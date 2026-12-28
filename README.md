# era harness

**eraTW / Emuera 脚本工程的本地 AI 开发助手。**

这不是又一个通用编程助手。它把日式脚本工程里最容易出事的那几件事——**编码、日志、指令语义、加载验证、改动边界**——做成插件自己的一等约束，而不是指望模型「注意一下」。每一步写盘都先出 diff，你点了才落盘。

配套的核心库位于 `packages/era-harness-core/`（日志解析、工程画像、编码安全读取、指令数据），零运行时依赖；它在**构建期**被 esbuild 内联进扩展产物，因此不进入分发包。

---

## 它解决什么问题

eraTW 一类工程的源码是 CP932 的 `.ERB` / `.CSV`，混着全角符号、特殊转义和几十万行口上文本。通用 AI 编辑器在这里会稳定翻车：

| 通用编辑器的默认行为 | 后果 |
| --- | --- |
| 按 UTF-8 写回 | 整份文件乱码 |
| 大文件整段替换 | 行尾与编码漂移 |
| 只看单个文件 | 改了口上却漏了引用表 |
| 自动执行一切 | 一条命令把工程洗了 |
| 改完不验证 | 语法错了也以为生效了 |

era harness 针对每一条都给了具体机制，而不是提示词劝告。

## 当前能力

### 读懂工程

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 编码安全**读取**（BOM 探测 + CP932 解码） | 可用 | 日志/脚本自动识别编码；大文件按行边界限流，不会把宿主卡死 |
| 工程画像（路径无关） | 可用 | 自动探测脚本目录、口上目录、备份目录、引擎 exe，不写死任何目录名 |
| Emuera 日志诊断 | 可用 | 解析引擎日志，按种类归类语法错误并给出修法 |
| 指令与语法手册查询 | 可用 | 内置 **404 条 / 725 个名字**离线快照，覆盖 Reference API ＋ Emuera 语言规格（按小节切段）＋ 教程；有网时整页替换为上游最新版并标注来源，本地没有的名字会自动去上游文档站检索一次 |
| 脚本符号检索 | 可用 | 按标签/调用点检索，自动排除注释与备份目录里的假标签 |

### 改动与验证

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 会话读写闭环 | 可用 | 每个改动先生成 diff → 审批 → 落盘 |
| 身份分区 | 可用 | 本体侧 / 口上·剧本侧 / 权限全开，按身份限制作业范围；越界即使开了自动批准也会停下来问你 |
| ERB 结构体检 | 可用 | 检测 IF/FOR/SELECTCASE 等块与括号是否因本次改动而变得不配平 |
| 真实启动引擎验加载 | 可用 | 启动真实引擎、等待静止，报告「加载痕迹」（懒加载索引是否重建、存档是否更新）与本次新写入的日志 |
| 更新 eraTW | 可用 | 拉取社区版差异 → 生成计划 → 弹窗确认 → 备份后落盘，可一键撤销 |
| 内置知识检索 | 可用 | 编码纪律 / 导入合并闸门 G1–G8 / 口上结构契约 / 存档迁移判据 / EraBasic 函数头指令与局部变量元素数，每条附「症状→根因→修法」反模式；可离线 |
| 插件设置自述 | 可用 | 问「这个开关有什么用 / 默认值 / 关掉会怎样」时查内置设置目录（27 项：15 个功能开关 ＋ 自动批准 11 项 ＋ VS Code 配置），手写层补「关闭后的后果」；可离线 |

### 底座

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 模型提供方 | 可用 | 免费池（自动在多个免费通道间 failover）、DeepSeek、任意 OpenAI 兼容端点 |
| MCP 接入 | 可用 | stdio / SSE / HTTP，仅本地配置 |
| Skill 加载 | 可用 | 扫描工作区内的 `SKILL.md`，无远端技能源 |
| 编码安全**写回**校验 | 可用 | 落盘后按原编码/BOM/行尾还原并复检；CP932 文件不会被静默转成 UTF-8，写不回原编码时降级为 UTF-8 带 BOM 并明确告诉你 |

## 安装（仅本地）

本插件**不进入任何在线分发渠道**，只做本地 sideload：

```bash
code --install-extension era-harness-<版本>.vsix
```

或在编辑器里 `Ctrl+Shift+P` → `Extensions: Install from VSIX...`。装完重载窗口。

首次启动即用：无需登录、无需账号。API Key 如需填写，只存在本机。

## 运行环境

| 平台 | 状态 | 说明 |
| --- | --- | --- |
| Windows 10/11 + 新版 VS Code（1.9x） | **主用环境** | 开发、测试与打包都在这套上做 |
| VS Code 1.84 ～ 1.8x | **未实测** | `engines.vscode` 声明为 `^1.84.0`，但没有在 1.84 上跑过激活验证 |
| macOS / Linux 桌面版 VS Code | **未实测** | 纯 Node 逻辑与宿主无关；终端相关能力依赖宿主 |
| 远程/无桌面（SSH、纯服务器） | **不可用** | 引擎运行与终端交互需要桌面宿主 |

已知的版本隐患：打包产物只把 `vscode` 留作外部依赖，其余依赖全部 bundle 进 `dist/`，其中 `cheerio` / `undici` 声明要求 Node ≥ 20.18.1；VS Code 1.84 自带的是 Node 18。因此「1.84 上必然失败」尚未证实，但**低版本 VS Code 属于未验证区**，遇到激活报错请先升级编辑器再复现。

## 设计取向

1. **减法优先。** 上游的账号体系、遥测、特性开关、插件市场、远端配置轮询全部移除，保留「本地能跑起来的最小闭环」。没有网络回调，没有静默上报。
2. **改动可审。** 任何写盘前都能看到 diff；批量替换有范围提示；越界修改必须人工点头。
3. **判据优先于措辞。** 「加载成功」不看模型怎么说，看引擎产物有没有变化；「来源是新的」不靠猜，返回值里带 `在线` / `内置快照` 标注。
4. **路径无关。** 不预设 `ERB/`、`口上/` 这类目录名。工作区结构是每个创作者自己搭的，插件靠文件扩展名与引擎产物去认，认不出就退回保守行为。

## 已知限制

- **日志不能当加载判据。** Emuera 停在标题画面时不写游戏日志。`run_game` 报告「日志没变」不代表失败，请看同一节里的「加载痕迹」。
- **`lazyloading.bin` 只在 ERB 有改动时才重建。** 没改脚本就跑验证，本就不会有重建痕迹。
- **强制结束不保存进度。** `run_game` 默认在报告完成后关闭引擎，用的是进程终止，不经引擎的关闭流程。
- **在线指令正文依赖上游仓库。** 取不到时自动退回内置快照，并在结果里说明原因；可用 `ERA_HARNESS_REFERENCE_ONLINE=off` 完全禁网。

## 目录

```
src/                          扩展宿主侧（TypeScript）
packages/era-harness-core/    核心库：日志解析 / 工程画像 / 编码安全读取 / 指令数据
webview-ui/                   侧栏界面（React + Vite）
assets/icons/                 图标
scripts/                      构建、proto 生成、图标生成
```

## 构建

```bash
npm install                                 # 插件依赖
npm run protos                              # 生成 proto 客户端
npm run package                             # 类型检查 + webview 构建 + lint + 打包 dist
npx vsce package --no-dependencies --allow-missing-repository

# 只跑核心库测试时需要它自己的依赖
cd packages/era-harness-core
npm install
npm test
```

## 许可

本仓库**按内容分层管理多套许可**：

| 内容 | 许可 | 说明 |
| --- | --- | --- |
| 本项目自有代码（`src/`、`webview-ui/`、`packages/era-harness-core/src/` —— 上游代码、指令数据与知识条目目录除外） | **MITNC-1.1（MIT + No Capture）** | 全文见根目录 [`LICENSE`](LICENSE)；上游 Cline / Cline Chinese 派生部分仍为 **Apache-2.0**，见 [`LICENSE-APACHE`](LICENSE-APACHE) |
| 内置指令数据 `packages/era-harness-core/src/reference/data/` | **CC BY-NC 4.0** | 派生自 [emuera.sk.doc](https://github.com/qirchen421/emuera.sk.doc)，**禁止商业使用** |
| 内置知识条目 `packages/era-harness-core/src/knowledge/data/` | **A 类 MITNC-1.1 ／ B 类 CC BY-NC 4.0** | A 类（正本 shared-trae）＝本集群自有知识的事实性提炼，与自有代码同许可；B 类（正本上游文档站）随上游走 CC BY-NC，**禁止商业使用**；两类划分与正本对照见 [`NOTICE/NOTICE-knowledge-sources.md`](NOTICE/NOTICE-knowledge-sources.md) |
| 核心库 `packages/era-harness-core/src/erb/`（引擎口径的 ERB 读取器与词表） | **MIT（上游）** | 移植自 [emuera-lsp](https://github.com/Poboking/emuera-lsp)，词表单源为 [Kotera](https://github.com/Poboking/Kotera)（两者均 MIT），本库修改以 MITNC-1.1 发布 |

> **MITNC-1.1 是 source-available 自定义许可，不是 OSI 开源许可**：它沿用 MIT 式宽松条款（不限制商业使用），但把两类 AI 实验室排除在授权之外——训练公开第三方作品的大模型却对公众限制或降级合法科研（非对称研究限制），或把前沿模型只开放给邀请制/VIP 小圈子而公众拿不到对等能力（非对称 VIP 门控）；并保留相应的文本与数据挖掘权利。公开无限权重、窄范围安全护栏、制裁/出口管制、90 天预发布测试窗等属安全港，改正行为满 30 天可恢复授权。上游 Cline / Cline Chinese（Apache-2.0）与 emuera-lsp / Kotera（MIT）**不能**被重许可为 MITNC-1.1，其原许可与版权声明继续适用；历史版本已授出的 Apache-2.0 权利也不因本次变更而撤销；此前以 MITNC-1.0 发布的副本仍适用 1.0。

内置指令数据**不是** MITNC-1.1 或 Apache-2.0。它的来源、抓取版本、生成方式与署名要求，
见 [`NOTICE/NOTICE-emuera-sk-doc.md`](NOTICE/NOTICE-emuera-sk-doc.md)（知识库来源另有
[`NOTICE/NOTICE-knowledge-sources.md`](NOTICE/NOTICE-knowledge-sources.md)）。
`src/erb/` 的移植来源与上游 MIT 许可全文见
[`NOTICE/NOTICE-emuera-lsp-port.md`](NOTICE/NOTICE-emuera-lsp-port.md)。
再分发时请原样保留这三份文件、`LICENSE-APACHE` 与每个数据文件顶部的声明。

**分发边界**：本插件不携带任何游戏内容——分发包里没有游戏脚本（ERB/ERH/CSV）、台词、
图片或存档，只有程序代码、指令手册数据与机制知识条目。知识条目的来源与许可边界见
[`NOTICE/NOTICE-knowledge-sources.md`](NOTICE/NOTICE-knowledge-sources.md)。

> 这三份声明的事实源在 `packages/era-harness-core/`，而该目录不进 vsix（源码被 esbuild 内联）。
> 为保证装到扩展的人也能看到署名，`npm run package` / `npm run vsix` 会先执行
> `npm run sync:notices` 把它们逐字节复制到仓库根 `NOTICE/`；链接指向的是那份副本。

## 免责声明

- 本插件为个人开发工具，按现状提供，不附带任何担保。
- 使用者需自行确认所处理内容的合法性与授权范围，并对自己的操作负责。
- 本项目基于 Apache-2.0 许可的上游项目改造，上游部分仍按 Apache-2.0 授权（见 [`LICENSE-APACHE`](LICENSE-APACHE)），上游版权归其原作者所有；本项目自有代码按 [MITNC-1.1](LICENSE) 授权。

## 贡献者与鸣谢

- **Mishu** — 项目开发（QQ 1438998005 ｜ 邮箱 1438998005@qq.com / a1438998005@gmail.com）；[GitHub](https://github.com/1438998005) ｜ [jihulab](https://jihulab.com/1438998005)
- **qirchen421** — 项目开发 / 知识库提供；[GitHub](https://github.com/qirchen421) ｜ [GitGud](https://gitgud.io/qrchen)
- **March3** — 赞助

以及所有提交 issue、参与测试与反馈的社区贡献者。

交流群：QQ 1129762718（[点击加入](https://qm.qq.com/q/YjcKauGzK4)）

## 友情链接

- **森语 · 口上工作室**（v0.3.0）— 社区作者「巡之邱の斯塔酱」基于 era harness 二次开发的客户端，面向口上作者提供开箱即用的一键安装包。安装程序随本仓库 [Release](https://jihulab.com/eraharness/era-harness/-/releases) 友情分发（见资产列表 `森语口上工作室-*-安装程序.exe`，附同名 `.sha256` 校验文件）；源码包可向作者索取。其功能与内容属原作者所有，本项目未逐一审核。
  - 渠道说明：本仓库主发布页为 [GitHub Releases](https://github.com/1438998005/era-harness/releases/latest)，jihulab 为备用镜像与备用 Release 渠道；该社区客户端的安装程序目前挂在备用渠道的资产列表里，主渠道补挂后以主渠道为准。

---

> 上游血缘：[Cline](https://github.com/cline/cline) → [Cline Chinese](https://github.com/SSYCloud/cline-chinese)。
> 本仓库为其减法改造版，与上述团队无隶属关系。

# era harness

面向 **eraTW 画蛇添足版**（eratw-sub-modding；上游当前 Emuera Skia V21，本仓实测基准 V19.0.1 / `NOW_VERSION 20261220`）的 AI 辅助开发 harness 核心库。
长期目标：让不懂 AI 的口上作者 / 魔改开发者直接用上 AI 辅助（"eratw 版的 Cline"）。

> 本包是 era harness 工作区中的**分发包**（将来传仓库的就是本目录）；
> 开发期的 AI 协作者约定与项目知识库在工作区根，不随包分发。

## 当前进度

- [x] Emuera 日志格式调研（含 fatal 错误块、bad/ 归档实测）
- [x] 日志解析器 `src/log/` + 诊断分类（15 类 + fatal + other）
- [x] 项目画像提取器 `src/profile/`（config/DIM/CSV家族/目录/编码 → ProjectProfile）
- [x] 编码安全读取 `src/encoding/`（UTF-8 BOM / CP932 自动探测 → 统一 UTF-8）
- [x] **MCP server** `src/mcp/`（parse_emuera_log / profile_project / read_erb_file / lookup_reference / search_reference / lookup_knowledge / search_knowledge / setting_help，stdio，共 8 个只读工具；initialize 响应自带 instructions：八工具用法与两个环境变量说明）
- [x] **官方指令手册** `src/reference/`（emuera.sk.doc 内化：三目录 365 页 → 410 条 / 740 个可检索名字 / 318 条带签名表，规格页按小节切段；索引离线、正文在线优先失败回退内置快照）
- [x] **内嵌知识库** `src/knowledge/`（8 条机制与纪律条目：编码、导入闸门、口上契约、工程结构、主流程、OBJ/qol、存档迁移、函数头指令）
- [x] **设置目录** `src/settings/`（设置项自述数据，供 `setting_help` 与界面使用）
- [ ] 项目函数索引（项目自身函数 + 口上标签）
- [ ] harness 内核接入（MCP + rules 零 fork 验证优先；fork 决策晚绑定：中文版 Cline 为首选候选）
- [x] 错误闭环（启动引擎 → 解析日志 → AI 修复 → 重启验证）——插件侧的 `run_game` + `log_diagnose` 已打通（引擎侧行为的真机复跑止于 V17.2；V19.0.1 与上游 V21 待复跑）

## 目录

```
src/log/             日志解析与诊断分类（Phase 0 交付物）
src/profile/         项目画像提取（Phase 0 交付物）
src/encoding/        编码安全读取：BOM 探测（UTF-8/16/32）+ CP932 解码 + decodeToUtf8 / readTextFile
src/erb/             引擎口径的 ERB 地基：逻辑行读取、ERH 宏表、_Rename.csv 改名、词表（移植自 emuera-lsp / Kotera，见 NOTICE）
src/reference/       官方指令手册：types / parse / query / online（双线并轨）+ data/（生成物）
src/knowledge/       内嵌机制知识条目：types / query / data/（8 条）
src/settings/        设置目录（设置项自述数据）
src/mcp/server.ts    MCP server 入口（stdio）
test/                测试（node:test + tsx，fixtures 为程序化合成的脱敏工程）
scripts/             CLI：analyze-log / profile-project / build-reference / build-erb-tables / build-era-core-dialect / build-settings-catalog
docs/log-format.md        Emuera 日志格式规范（解析器行为规格）
docs/project-profile.md   项目画像格式规范
docs/encoding.md          编码安全读取规范
docs/erb-logical-line.md  ERB 逻辑行读取与宏表预扫规范
docs/sibling-integration.md 兄弟项目接入 core 参考（MCP server / TS 直引 / 数据复现）
NOTICE-emuera-sk-doc.md   指令数据的来源、CC BY-NC 4.0 许可与更新方式
NOTICE-emuera-lsp-port.md src/erb/ 移植来源（emuera-lsp / Kotera，MIT）与词表生成方式
NOTICE-era-core-dialect.md era-core snake 方言差集表的来源、许可与更新方式
NOTICE-knowledge-sources.md 内嵌知识条目的来源与许可边界
```

## 开发

```bash
npm install
npm test                    # node --import tsx --test（typecheck 全绿为准）
npm run typecheck
npm run analyze -- <日志路径>      # 分析 Emuera 运行日志
npm run profile -- <工程路径>      # 提取 eratw 工程画像（--json 输出 JSON）
npm run build:reference           # 抓取/重新生成内置指令手册（--offline 只用缓存）
npm run mcp                 # 以源码方式启动 MCP server（stdio，供 Cline/Zoo Code 等接入）
```

要求 Node >= 22（开发机为 Node 24）。

## 作为 MCP server 接入 Cline / Zoo Code

开发期直接用源码（包目录下）：`npm run mcp`。
分发时先 `npm run build`，用 `dist/src/mcp/server.js`（`bin` 名 `era-harness-mcp`）。

Cline 的 MCP 配置（`cline_mcp_settings.json`，参考 `mcp-settings.example.json`）：

```json
{
  "mcpServers": {
    "era-harness": {
      "command": "node",
      "args": ["--import", "tsx", "src/mcp/server.ts"],
      "cwd": "D:/path/to/era-harness/packages/era-harness-core"
    }
  }
}
```

工具（本包全部只读）：`parse_emuera_log`（日志→结构化诊断）、`profile_project`（工程画像）、`read_erb_file`（编码安全读文件）、`lookup_reference`（查指令手册，在线优先/本地兜底）、`search_reference`（按关键词检索指令，永不出网）、`lookup_knowledge` / `search_knowledge`（内嵌知识条目）、`setting_help`（设置项说明）。
写文件与硬约束检查（`check_write_allowed`）尚未实现，当前**不要**让 AI 直接改动游戏目录。
启动引擎是**插件侧**能力（`run_game` 工具 + `src/core/era/game-runner.ts`），不在 MCP server 里：MCP 客户端没有进程生命周期管理，容易留下失控的僵尸进程。

### 可选：限制工具能读到的路径

接受路径参数的工具允许调用方给任意路径。默认不限制（与宿主 harness 的 `read_file` 同权限模型，审批在宿主侧）；
未设置该变量时，server 启动会向 **stderr** 打一条一次性提醒（stdout 是 JSON-RPC 通道，不会污染协议）。
若想防止 AI 被工作区里的内容诱导去读项目外文件（如 `~/.ssh/id_rsa`），在 MCP 配置里加环境变量：

```json
{
  "mcpServers": {
    "era-harness": {
      "command": "node",
      "args": ["--import", "tsx", "src/mcp/server.ts"],
      "cwd": "D:/path/to/era-harness/packages/era-harness-core",
      "env": { "ERA_HARNESS_MCP_ROOTS": "D:/games;E:/backup" }
    }
  }
}
```

多个根用 `;` 或 `,` 分隔；超出范围的路径直接报错。注意它只做字面路径比较，不解析符号链接。

单次读取上限 **256KB**（`parse_emuera_log` / `read_erb_file`）：超出时按行边界截断，响应里带
`truncated: true` 与 `totalBytes`，不会把整份几百 MB 的日志灌进模型上下文。

### 指令手册的在线/离线开关

正文默认**先取上游最新页**（只请求命中的那一页），取不到才用内置快照；索引（名字/签名/摘要）永远用内置快照。
两端不会混用，返回结果里的 `origin` 说明本次用的是哪一份。

```json
{
  "mcpServers": {
    "era-harness": {
      "command": "node",
      "args": ["--import", "tsx", "src/mcp/server.ts"],
      "cwd": "D:/path/to/era-harness/packages/era-harness-core",
      "env": {
        "ERA_HARNESS_REFERENCE_ONLINE": "off",
        "ERA_HARNESS_REFERENCE_BASE": "https://raw.githubusercontent.com/<owner>/<repo>/<branch>"
      }
    }
  }
}
```

`ERA_HARNESS_REFERENCE_ONLINE=off` 完全禁止联网；`ERA_HARNESS_REFERENCE_BASE` 可指向自建镜像或换分支。

## 数据来源与边界

- 格式规格来自 eraTW 画蛇添足版（Emuera Skia V21 / V19.0.1 / V17.2 / V16 / V10）实测日志；测试 fixture 已脱敏（不含任何游戏文本）。
- 引擎：Emuera.NET SkiaSharp `1824+v24+EMv18+EEv56+Skiav19.0.1`（本地实测基准，2026-12-23 更新的画蛇添足版，`NOW_VERSION=20261220`）；上游 `develop` 2027-01-01 已更新到 `Emuera_skiaV21_x64.exe` / `NOW_VERSION=20261230`（本地尚未更新）。
- 目标游戏目录只读；本包只做分析与读取，不做写入。

## 许可

本包自有代码采用 [MITNC-1.1](LICENSE)（MIT + No Capture；Copyright 2026 era harness contributors，source-available，非 OSI 开源许可）。

`src/erb/` 的移植代码与主词表遵循上游 MIT 许可（`NOTICE-emuera-lsp-port.md`），本库对移植代码的修改以 MITNC-1.1 发布；snake 方言差集表来源与许可见 [NOTICE-era-core-dialect.md](NOTICE-era-core-dialect.md)；内嵌知识条目的来源与许可边界见 [NOTICE-knowledge-sources.md](NOTICE-knowledge-sources.md)。

`src/reference/data/` 下的内置指令数据派生自 [emuera.sk.doc](https://github.com/qirchen421/emuera.sk.doc)，
采用 **CC BY-NC 4.0**（署名—非商业性使用），**与代码许可分开管理**。
来源版本、署名方式与更新流程见 [NOTICE-emuera-sk-doc.md](NOTICE-emuera-sk-doc.md)。

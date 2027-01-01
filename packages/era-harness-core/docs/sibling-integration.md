# 兄弟项目接入 era-harness-core 参考

> 面向姊妹项目（dsh 插件版 / desktop 版）以及任何想复用 core 的宿主：把本包当作
> **era 引擎口径的事实层**接进去，而不是各项目自己再实现一遍 BOM 探测、日志解析、词表与手册查询。
> 本文的示例代码全部在 core 当前源码上**实际跑通**后落笔；导出名以源码为准（`src/*/` 各模块）。

## 0. 三十秒速览

| 接入形态 | 适用场景 | 代码改动 |
|---|---|---|
| **A · MCP server**（推荐起步） | 宿主支持 MCP（Cline / Zoo / Claude Desktop / 自研壳）；只要只读查询能力 | 零代码，一份 JSON 配置 |
| **B · TS 库直引** | 要把解析/查询能力嵌进自己的工具链（诊断、索引、校验） | 加依赖 + import |
| **C · 只取数据与生成物** | 只想要词表 / 手册快照 / 知识条目，不引运行时 | 跑生成器，拷数据 |

前置事实（决定接入方式的那几条）：

- core **未发布 npm**（`private: true`）——接入一律是**源码级或产物级**，没有 `npm install era-harness-core` 这条路。
- Node **>= 22**（开发机 24）；core 是 **ESM**（`"type": "module"`，import 一律带 `.js` 后缀），
  `tsconfig` 为 strict + `noUncheckedIndexedAccess`（数组下标取出是 `T | undefined`，注意判空）。
- 库本体**零运行时依赖**；只有 MCP 入口依赖 `@modelcontextprotocol/sdk` + `zod`（装 core 时自动带上）。
- ⛔ core 不携带任何游戏内容；许可分层见 §5，再分发必须保留四份 `NOTICE/` 声明。

## 1. 方式 A：MCP server 接入（推荐起步，零代码）

core 自带 8 个只读工具的 MCP server（stdio），宿主加一段配置即插即用。

### 1.1 启动方式二选一

```bash
# 开发期：tsx 直跑源码（在 core 目录内）
npm install && npm run mcp

# 装机期：先构建，再跑产物（bin 名 era-harness-mcp）
npm run build
node dist/src/mcp/server.js
```

### 1.2 宿主配置（通用 `mcpServers` 写法，Cline / Zoo / Claude Desktop 同构）

```json
{
  "mcpServers": {
    "era-harness": {
      "command": "node",
      "args": ["--import", "tsx", "src/mcp/server.ts"],
      "cwd": "D:/path/to/era-harness-plugin/packages/era-harness-core",
      "env": {
        "ERA_HARNESS_MCP_ROOTS": "$EMUERA_WS/<目标工程路径>",
        "ERA_HARNESS_REFERENCE_ONLINE": "auto"
      }
    }
  }
}
```

- `ERA_HARNESS_MCP_ROOTS`：可选，`;` / `,` 分隔多个根。**强烈建议设**——不设时路径参数不设限
  （与宿主 `read_file` 同权限模型），server 启动会向 stderr 打一条一次性提醒。
- `ERA_HARNESS_REFERENCE_ONLINE`：`auto`（默认，手册正文在线优先、失败回退内置快照）/
  `off`（完全不出网）。`ERA_HARNESS_REFERENCE_BASE` 可指自建镜像。

### 1.3 工具一览（全部只读）

| 工具 | 用途 |
|---|---|
| `parse_emuera_log` | 引擎日志 → 结构化诊断（分类/严重级/文件/行号/片段）、fatal 错误块、会话统计 |
| `profile_project` | 工程画像（引擎 exe/config、ERB/CSV 规模、变量家族、编码统计） |
| `read_erb_file` | 编码安全读文件（BOM 探测 + CP932 兜底，统一 UTF-8，行号保真） |
| `lookup_reference` / `search_reference` | 指令手册查询 / 关键词检索（离线索引 + 在线正文） |
| `lookup_knowledge` / `search_knowledge` | 内嵌机制知识条目（8 条，纯离线） |
| `setting_help` | 设置项自述（模型不再对着一半设置说「不知道」） |

### 1.4 边界（接前必读）

- MCP 客户端**没有进程生命周期管理**：启动引擎（`run_game`）与 `--CliDebug` 校验是**插件侧**
  能力，不在 MCP server 里——兄弟项目要复刻闭环，请参考插件 `src/core/era/` 的实现，不要等 MCP 给你进程句柄。
- 工具对游戏目录**只读**；写文件与硬约束检查未开放给 MCP。

## 2. 方式 B：TS 库直引（要深度集成时）

### 2.1 依赖接线（三选一）

```jsonc
// ① monorepo workspace（推荐：兄弟项目与 era-harness-plugin 同仓或 npm workspaces）
//    根 package.json: "workspaces": ["packages/*", "packages/era-harness-core"]
//    兄弟项目 package.json: "dependencies": { "era-harness-core": "*" }

// ② tsconfig paths（不装包，编辑器/tsx 直接解析源码）
//    "paths": { "era-harness-core/*": ["../era-harness-plugin/packages/era-harness-core/src/*"] }

// ③ 构建产物：core 里 npm run build 后，深引 dist
//    import { parseLog } from 'era-harness-core/dist/src/log/parser.js'
```

> `npm/pnpm` 对 `file:` 目录依赖的处理（symlink 还是拷贝）各版本不一，**不要依赖它**；
> workspace / paths / dist 三条路都稳定。core 无 `exports` 字段，深引 `src/**/*.js`（TS 源）或
> `dist/**/*.js`（产物）都可以。

### 2.2 直引速览（以下示例在 core 源码上实际跑通）

```ts
// sibling-demo.ts —— 兄弟项目直引 core 的最小样例（tsx 直跑：npx tsx sibling-demo.ts）
import { readTextFile } from 'era-harness-core/src/encoding/encoding.js';
import { parseLog } from 'era-harness-core/src/log/parser.js';
import { summarizeDiagnostics } from 'era-harness-core/src/log/taxonomy.js';
import { findBuiltinArity, BUILTIN_COUNT } from 'era-harness-core/src/erb/builtins.js';
import { isOpcodeName } from 'era-harness-core/src/erb/opcodes.js';
import { getBuiltinVariable } from 'era-harness-core/src/erb/funcodes.js';
import { REFERENCE_ENTRIES } from 'era-harness-core/src/reference/index.js';
import { findReference, formatReferenceEntry } from 'era-harness-core/src/reference/query.js';
import { KNOWLEDGE_ENTRIES, searchKnowledge } from 'era-harness-core/src/knowledge/index.js';
import { SETTINGS_CATALOG, searchSettings } from 'era-harness-core/src/settings/index.js';

// ① 编码安全读：BOM 探测（UTF-8/16/32）+ CP932 兜底，统一 UTF-8，行号保真
const file = await readTextFile('$EMUERA_WS/<目标工程路径>/README.md');
console.log(file.encoding, file.truncated, file.text.length);

// ② 日志解析：结构化诊断 + 汇总（byKind / bySeverity / 高频标识符排行）
const session = parseLog(logText);          // logText 来自 readTextFile().text
const summary = summarizeDiagnostics(session.diagnostics);
console.log(session.engine?.raw, summary.total, summary.byKind);

// ③ 词表：内建函数参数个数 / 语句名 / 内建变量（era_reference 参数行的数据源）
findBuiltinArity('ABS');                    // { minArgs: 1, maxArgs: 1, variadic: '-' }
isOpcodeName('SET');                        // true（语句名与别名，大小写不敏感）
getBuiltinVariable('A');                    // { key:'A', name:'A', ty:'INT', dimension:1, ... }
console.log(BUILTIN_COUNT);                 // 377（Kotera 主表 332 + era-core 方言差集 45）

// ④ 指令手册：离线快照 410 条 / 740 名字；findReference 大小写与 #/@/[ ] 记号都兜住
const hit = findReference(REFERENCE_ENTRIES, 'LOCALSIZE');   // 查得到 #LOCALSIZE
if (hit) console.log(formatReferenceEntry(hit.entry));       // 签名 + 参数个数行 + 正文

// ⑤ 知识条目 / 设置目录：纯离线检索
searchKnowledge(KNOWLEDGE_ENTRIES, '编码');   // KnowledgeHit[]
searchSettings(SETTINGS_CATALOG, '懒加载');   // SettingHit[]
```

### 2.3 模块地图（直引时按这张表找入口）

| 模块 | 入口导出 | 说明 |
|---|---|---|
| `src/log/parser.js` | `parseLog` / `parseDiagnosticLine` | 日志 → `LogSession`（诊断/fatal/会话统计） |
| `src/log/taxonomy.js` | `classify` / `summarizeDiagnostics` | 15 类诊断分类与汇总 |
| `src/encoding/encoding.js` | `readTextFile` / `decodeToUtf8` / `detectBom` | 读文件统一 UTF-8；写回见 `write.js` |
| `src/erb/builtins.js` | `findBuiltinArity` / `isAritySuppressed` / `BUILTIN_COUNT` | 内建函数参数个数（377 条） |
| `src/erb/opcodes.js` | `isOpcodeName` | 语句/指令名（ISA 250 + 别名 315 + 方言 12） |
| `src/erb/funcodes.js` | `getBuiltinVariable` / `FUNC_ROWS` / `VAR_ROWS` | 函数码表与内建变量（161 条） |
| `src/erb/logical-line.js` | `readLogicalLines` | 引擎口径逻辑行读取（行连接 / `;!;` / 宏表 / 改名） |
| `src/reference/index.js` + `query.js` | `REFERENCE_ENTRIES` / `findReference` / `searchReference` / `formatReferenceEntry` | 手册快照 410 条 + 检索排版 |
| `src/knowledge/index.js` | `KNOWLEDGE_ENTRIES` / `searchKnowledge` / `knowledgeRulesFor` | 8 条机制知识 |
| `src/settings/index.js` | `SETTINGS_CATALOG` / `searchSettings` / `formatSetting` | 设置目录 |

> **打包边界**：插件侧 bundle 只 import `erb/builtins.js`（esbuild 只把主表 + 方言差集打进去，
> 约 17KB）；`opcodes` / `funcodes` 只留在核心库。兄弟项目若也做插件打包，请遵守同一口径，别把
> 三张全量词表都灌进 bundle。
>
> **别混两层判定**：`findBuiltinArity(name)` 判「是不是内建**函数**」（377 条），`isOpcodeName(name)`
> 判「是不是**语句/指令**名」——同一个名字只会落在其中一层（`ABS` 是函数、`SET` 是语句），
> 拿错层查会得到意料外的 false。

### 2.4 行为约定（引用前先读）

- `readLogicalLines` 是**诊断收集器**（上游 emuera-lsp 首错即停，本库收集全部）；`physSpan`
  只透传给调用方、不参与判定。规格见 `docs/erb-logical-line.md` §9。
- `readTextFile` 单次上限 **256KB**（超出按行截断，`truncated: true` + `totalBytes`）；
  `lossy: true` 表示有不可解码字节被替换符替代（UTF-32 尾残字节如实标注）。
- 抑制名单 `arity-suppress.ts`：`POWER` / `RESUMETEXTBOX` / `SAVENOS` 等词表与手册真歧义的名字
  **不出参数行**（`isAritySuppressed`），兄弟项目复用 `formatReferenceEntry` 时自动生效，不要绕过。

## 3. 方式 C：只取数据与生成物（不引运行时）

```bash
cd "era-harness-plugin/packages/era-harness-core"

# 词表（Kotera TSV → TS 常量；换上游版本时同步改脚本内 SOURCE_COMMIT）
npm run build:erb-tables -- <Kotera 克隆>/tools/erbcc-rs/tests/data
# era-core snake 方言差集（106 键快照 + 45 函数参数 + 12 指令）
npm run build:era-core-dialect -- <era-core 克隆>
# 指令手册快照（emuera.sk.doc 365 页 → 410 条；--offline 只用缓存重渲染）
npm run build:reference            # 联网抓取
npm run build:reference -- --offline
```

取走的生成物（`src/erb/tables/*.generated.ts`、`src/reference/data/*.ts`）**许可随上游走**
（MIT / Emuera 式 / CC BY-NC 4.0，见 §5），文件顶部声明与 `NOTICE/` 必须一并带走。

## 4. 接入后自检清单

```
□ core 侧：npm run typecheck && npm test 全绿（276+ 例；语料闸需 ERA_PROJECT_PATH）
□ MCP 宿主：列工具能出 8 个 → lookup_reference 查 LOCALSIZE 有结果 → parse_emuera_log 吃一份真日志
□ 直引：sibling-demo 五段 import 全部可编译运行（先跑通再改造）
□ 许可：四份 NOTICE（sk-doc / lsp-port / era-core-dialect / knowledge-sources）随分发保留
□ 边界：没把游戏文本/资源带进兄弟项目；词表 bundle 没超口径
```

## 5. 许可与分发边界（兄弟项目再分发时）

| 内容 | 许可 | 兄弟项目义务 |
|---|---|---|
| core 自有代码（`src/log` `src/encoding` `src/profile` `src/reference/parse|query|online` 等） | **MITNC-1.1**（source-available，非 OSI） | 保留 `LICENSE` 与版权行；No Capture 条款全文见根 `LICENSE` |
| 上游 Cline / Cline Chinese 派生部分 | **Apache-2.0** | 保留 `LICENSE-APACHE` |
| `src/erb/` 移植代码与主词表 | **MIT**（emuera-lsp / Kotera） | 保留 `NOTICE/NOTICE-emuera-lsp-port.md` |
| `src/erb/tables/era-core-snake.generated.ts` | **Emuera 式宽松许可** | 保留 `NOTICE/NOTICE-era-core-dialect.md`（不得虚称原创） |
| `src/reference/data/` 内置指令数据 + B 类知识条目 | **CC BY-NC 4.0** | 保留 `NOTICE/NOTICE-emuera-sk-doc.md`、`NOTICE-knowledge-sources.md`；**禁止商用** |

> 四份 `NOTICE/` 的事实源在 `packages/era-harness-core/`，`npm run sync:notices` 会逐字节同步到
> 仓库根 `NOTICE/`——兄弟项目打包前跑一次即可拿到最新副本。**⛔ 任何形态的接入都不携带游戏
> 脚本/台词/图片/存档**；`ERA_HARNESS_MCP_ROOTS` 只是运行时门控，不是分发许可。

---

*建立：2027-01-01（来源：#331/#332 落地批后用户指令「为兄弟项目引入 core 作参考」；示例代码在
core 当前源码上实际验证后落笔，导出名与数字与 `test/*.test.ts` 断言同口径）*

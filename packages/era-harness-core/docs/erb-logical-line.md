# ERB 逻辑行读取与宏表预扫行为规格

> **来源**：移植自 [emuera-lsp](https://github.com/Poboking/emuera-lsp)（MIT）`crates/erbcc-lang/src/logical.rs`
> 与 `src/lang/mod.rs` 的改名替换；上游是 Kotlin（Kotera core-vm）对引擎
> `ErbLoader.cs:39-167 AddKeyWord`、`EraStreamReader.cs:179`、`LexicalAnalyzer.cs:315-328,647-690`
> 的移植。语义基线 = Emuera 1.824 + eraTW 4.981。
> **适用范围**：本核心库 `src/erb/`（`identifier.ts` / `logical-line.ts` / `macros.ts` / `rename.ts`）。
> **许可**：移植代码随本库以 MITNC-1.1 发布（上游 MIT 授权不变）；上游出处与版权行见包根 `NOTICE-emuera-lsp-port.md`。
> **更新**：2026-12-13（来源：上游源码逐条对照 + 真实工程只读实测）；2027-01-01（对齐 emuera-lsp `dfae8eec`：新增 `physSpan`、宏名/`#` 指令关键字改用 JDK 17 口径大写折叠 `javaUpper`）

## 1. 职责与边界

- 本层只负责「**文本 → 物理行 → 逻辑行**」与 `[[原名]]` 改名替换；**编码解码不在这一层**，
  调用方先用 `src/encoding/`（`readTextFile`）拿到 UTF-8 文本。
- 词法级的东西（token 化、语句解析、关键字折叠）也**不在这一层**——那是后续接线的事。
- 全部为纯函数，零运行时依赖，可在 Node 与浏览器打包环境运行。

## 2. 物理行（`splitLines`）

- 按 CR / LF / CRLF 拆行，与 .NET `ReadAllLines` 同口径：`"a\r\nb\rc"` → `["a","b","c"]`；
  `"a\n"` → `["a"]`（结尾无换行也有末行）；`""` → `[]`。
- 首物理行只剥**一个**前导 U+FEFF（若调用方的解码层已剥过则无操作）。

## 3. 行首空白与注释（`skipWs`）

按序只认这些为「可跳过」：

| 输入 | 行为 |
|---|---|
| `' '` `\t` | 跳过 |
| U+3000（全角空格） | `allowFullSpace`（出厂 true；目标工程 config 为 NO）时跳过 |
| `;!;` `;^;` | 跳过 3 字符后继续 |
| `;#;` | 仅 `debugMode` 时跳过（调试专用标记） |
| 其余 `;` | **整行剩余**视为注释，行到此结束 |
| 其余字符 | 停在此处（`content` 从这里开始） |

引擎口径：`;` 注释行、空行、纯空白行不产逻辑行。

## 4. 行分类

首字符分类（0 基物理行号随行给出；`{}` 块取**闭合行** `}` 的行号）。每行另带 0 基物理行跨度
`physSpan: [首行, 末行]`（与上游 `LogicalLine.phys_span` 同口径）：非块行首末相等，`{}` 块为
`{` 所在行 ..= `}` 所在行——`lineNo` 仍是上游原版语义（落 `}` 行），`physSpan` 只供位置换算：

| 首字符 | kind |
|---|---|
| `#` | `sharp`（预处理指令行） |
| `@` | `function-label`（函数标签） |
| `$` | `goto-label`（跳转标签） |
| 其余 | `code` |

### 4.1 处置统计（`ErbReadResult.stats`，本仓库附加）

每个物理行恰好落进一个处置桶，七桶之和恒等于 `totalPhysicalLines`（守恒不变量）：

| 桶 | 计什么 |
|---|---|
| `logical` | 产出逻辑行的物理行（`{}` 块整块记 1，物理行取闭合行）；恒等于 `lines.length` |
| `blankOrComment` | 空行 / 纯空白行 / 纯注释行（含块内全空白时不产逻辑行的闭合行） |
| `preprocessor` | 预处理行 `[关键字]`（禁用区里也照常处理，一律记这里） |
| `disabled` | 禁用区内容行（SKIP 块 / 未命中的 IF 分支 / IF_DEBUG 块） |
| `braceOpen` | 成功合并的 `{}` 块的 `{` 起始行 |
| `braceInner` | 成功合并的 `{}` 块的内部续行（不含 `{` 与闭合行） |
| `discarded` | 因结构问题被丢弃的物理行（坏块整块计，含 `{`、已读续行与触发行） |

另有不变量 `discarded ≥ issues.length`。语料回归闸（`test/erb-corpus.test.ts`）逐文件断言
守恒，并用测试内**独立**实现的状态机核对「发出/隐藏」判定（交叉表）。

## 5. `{}` 行连续块

- 只在**未禁用**（不在 SKIP 块 / 未命中的 IF 分支里）时生效。
- 块起始行的首个非空白字符必须是 `{` 且整行 `trim` 后恰为 `{`，否则记
  `dirty-open-brace`；行首 `}` 记 `stray-close-brace`；闭合行 `}` 带其余内容记
  `dirty-close-brace`；块内又遇独占 `{` 记 `nested-open-brace`；EOF 仍未闭合记
  `unclosed-open-brace`（行号取 `{` 所在行）。
- 块内容按 `replaceContinuationBr`（出厂 `"\" "`，使用时去掉引号 ⇒ 单个空格）拼接：
  块内**每个**物理行（空行也不例外）之后都补一个该分隔串——`{\nA\n\nB\n}` 拼成
  `'A  B '`（A 后一个、空行一个，共两个空格，行尾多一个）。**块内全空白不产逻辑行**
  （原版把 EOS 交回，ParseLine 弃掉）。

## 6. 预处理状态机 `[...]`

- 识别行首 `[关键字]` / `[关键字 参数]`（参数 = 第二个标识符；`[[` 开头是改名引用，不进状态机）。
- `[...]` 行**在禁用区里也照常处理**——否则 `[ELSE]`/`[ENDIF]` 无法结束禁用。
- 关键字与栈行为（上游 `ErbLoader.cs AddKeyWord` 逐条对齐，含「栈记号不匹配即丢弃弹出值」的怪癖）：

| 关键字 | 行为 |
|---|---|
| `[SKIPSTART]` | 入栈 `SKIPEND`，压状态栈，进入跳过（已在跳过中则忽略） |
| `[SKIPEND]` | 弹栈恢复（栈顶不是 `SKIPEND` 时仅丢弃弹值、状态不变） |
| `[IF 宏]` | 宏名在 ERH 宏表中 ⇒ 进正文，否则禁用；入栈 `ELSEIF` |
| `[ELSEIF 宏]` | 已有分支命中过则保持禁用；否则按宏表判 |
| `[ELSE]` | 取未命中分支；入栈改 `ENDIF` |
| `[ENDIF]` | 弹栈恢复 |
| `[IF_DEBUG]` | 恒禁用（release 引擎口径） |
| `[IF_NDEBUG]` | 恒进正文 |

- 文件结束仍有未闭合栈记号时，`unbalanced` 给出（`ELSEIF` 记作 `ENDIF`）。上游此时只发警告。
- 宏名折叠走 `src/erb/upper.ts` 的 `javaUpper`（上游 `java_unicode_upper.rs`）：JDK 17 的大写表
  对 95 个较新 Unicode 码点保持原样，而新版 Node/Rust 会映射为大写；不用覆盖表会让宏键与引擎分叉。
- **已知怪癖（锁在测试里）**：SKIP 块里散落的 `[IF]` 会把栈顶顶掉，随后的 `[SKIPEND]`
  配不上、跳过态无法解除——这是引擎同款行为，不是本移植的缺陷。

## 7. ERH `#DEFINE` 宏表预扫（`macros.ts`）

- `stripLeadingWs`：只跳 `' '`/`\t`；`;!;`/`;^;` 继续；其余 `;` 整行废弃；
  **U+3000 不算空白**（目标工程 `allow_full_space=NO`，上游按语料口径写死）。
- `erhLogicalLines`：切行 + `{}` 块合并（非空行以单空格连接、行号取闭合行、1 基行号）；
  注释行整体消失，不算「非 # 起头行」。预处理状态机**不参与**（宏名是 `[IF]` 的输入，先有表才谈分支）。
- `cutDefineComment`：双引号内的 `;` 是字符串内容；`;!;` 继续；其余 `;`（含 `;^;`）起即注释。
- `collectDefineMacros`：只认 `#DEFINE`；宏名 = 首个标识符终止符之前的一段（大写归一）；
  名后紧跟 `(` = 参数化宏；重名**先到者胜**（`prior` = 先前装载的 ERH）。
  非 `#` 起头行、`#` 后无指令名、缺宏名、参数化宏、重名都是**链级错误**
  （原版中止整条 ERH 链；`stopAtChainError=false` 时只记 `issues` 继续扫）。
- `collectErhMacros(files)`：多文件依序预扫（顺序 = 装载顺序，上游用路径排序），
  遇链级错误停手并记 `abortedAt`。文件枚举与解码归调用方。

## 8. 改名表 `_Rename.csv`（`rename.ts`）

- 真实文件形态（2026-12-13 只读核实目标工程）：UTF-8 带 BOM；`;` 注释；每行**恰好两列**，
  第 1 列 = 置换名，第 2 列 = **裸原名**（`[[ ]]` 是使用侧语法，CSV 里不带括号）。
- `parseRenameCsv` 口径（上游 `rename_dict`）：按 `\n`/`\r` 双切分（不是 CSV 规范解析）；
  每段剥前导 BOM 后 trim；空行与 `;` 跳过；`split(',')` 恰两列才登记；
  重复键**后值覆盖、保留首现位置**。返回 `Map<原名, 置换名>`。
- `applyRename`：单趟扫描 `[[`…`]]`，按原名查表替换；查不到原样保留。表空或行内无 `[[`
  时原串返回。每处替换记 `RenameSpan { newPos, oldPos, newLen, oldLen }`。
- `mapRenamedOffsetToOriginal`：替换后偏移 → 原文偏移；落在替换内部的偏移映到该替换的起点
  （原文 `[[` 的位置）；只夹到 ≥0，不夹上界（与上游一致）。
- **偏移单位是 UTF-16 码元**（JS 串的自然下标；上游是 UTF-8 字节）。模块内自洽，
  与其它模块换算时注意。

## 9. 与上游的有意差异（都是本仓库的决策，不是走样）

1. **诊断收集器 vs 首错即停**：上游 `read_logical_line` 首个结构错误抛错中止整个文件；
   本层 `readLogicalLines` 把问题收进 `issues` 后继续，一处缺陷只报**一条**（嵌套 `{` 时
   整块吃到独占 `}` 为止按 `discarded` 丢弃，不级联第二条），供语料回归闸一次拿到
   全文件的问题。要「首错即停」口径的调用方取 `issues[0]` 后自停。
2. **未闭合块的行号**：上游记 EOF 之后（无用），本层记 `{` 所在行。
3. **预扫纯函数化**：上游 `load_erh_macros` 自己枚举文件读盘；本层 `collectErhMacros`
   只吃已解码文本，文件枚举/解码/读盘失败处理归调用方（便于测试与复用编码层）。
4. **处置统计 `stats`**：上游无此概念；本仓库为守恒检查与语料交叉表而加（§4.1）。
5. **`physSpan` 只读透出**：上游把 `phys_span` 接进 LSP 位置模型与诊断；本库尚未接线三套解析器，
   只在 `ErbLogicalLine` 上透出该字段（内容与上游同口径），判定逻辑不依赖它。

## 10. 已知边界

- BOM 探测与编码回退在 `src/encoding/`（UTF-8/UTF-16/UTF-32 BOM、CP932 回退；见 `docs/encoding.md`）。
- 宏表只存原文，**不做装载期展开**（上游 D.8 纪律：erbcc 不折宏）；展开属于词法层，未移植。
- 改名表键是**大小写敏感**的裸名（引擎查 `[[名字]]` 时是否做大小写折叠 ⚠️ 待验证——
  目标工程 `_Rename.csv` 键全大写、正文引用也全大写，两口径在本语料无法区分；已登记
  `知识库/08` 待修复清单，拿非大写语料或引擎源码确认前不写成确定结论）。
- 测试 fixture 全部为合成内容，不含真实工程文本；真实工程的回归口径见
  `test/erb-corpus.test.ts`（`ERA_PROJECT_PATH` 门控）。

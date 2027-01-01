# 第三方代码移植声明：emuera-lsp / Kotera（ERB 引擎口径的读取器与词表）

本文件声明核心库 `src/erb/` 的移植来源、许可与更新方式。

**移植的代码与词表数据遵循其上游许可（均为 MIT），与本仓库自有代码（MITNC-1.1，见根 `LICENSE`）分开标注；本仓库对移植代码的修改以 MITNC-1.1 发布，上游 MIT 代码本身的授权不变。**

## 来源

| 项 | 内容 |
|---|---|
| 上游仓库 | <https://github.com/Poboking/emuera-lsp>（纯 Rust 的 ERB 语言服务器） |
| 版本 | `dfae8eec368152aade62201b93e5f2f810f4bd13`（2027-01-01 `main` HEAD；原移植基线 `407ef8f0422f8ef0eeee92822376647f8d993c97`，2026-12-13） |
| 抓取时间 | 2026-12-13（浅克隆到系统临时目录做只读移植）；2027-01-01 增量复核（`logical.rs` / `lexer.rs` / `src/lang/mod.rs` 对照） |
| 许可 | MIT（全文见下） |
| 上游血缘 | emuera-lsp 的语言前端又是 Kotera（`Poboking/Kotera`，MIT）`tools/erbcc-rs` 的抽取；Kotera 再往上是 Emuera 引擎（`ErbLoader.cs` / `LexicalAnalyzer.cs` / `EraStreamReader.cs` 等）行为的移植。本库移植的是「引擎口径的**事实**」——BOM 顺序、注释与标记、行连接、预处理状态机、`_Rename.csv` 语义、词表 |

> **2027-01-01 增量复核**：`407ef8f0..dfae8eec` 有 27 个提交。与本库移植面相关的变化：
> ① `logical.rs` 给逻辑行新增 `phys_span` 物理行跨度字段 → 已同步为本库 `ErbLogicalLine.physSpan`；
> ② `lexer.rs` 的大写归一从 `to_uppercase()` 改为 `java_unicode_upper::uppercase_str`（JDK 17 大写表差异补丁）
> → 已同步为 `src/erb/upper.ts` 并用于宏名/`#` 指令关键字折叠（`logical-line.ts` / `macros.ts`）。
> 其余变动（位置模型、索引、补全/导航、README 等 LSP 能力）不在本库移植面内；
> `src/lang/mod.rs` 的 `rename_line` 未变。

### 词表数据的单源：Kotera

emuera-lsp `tests/data/` 里的三份词表 TSV 的**最终单源**是 Kotera（`Poboking/Kotera`）的
`specs/`（core-vm `Builtins.registry` / 语句表 / 内建变量表的导出）。生成器
`scripts/build-erb-tables.ts` 现在直接以 Kotera 的 `tools/erbcc-rs/tests/data/*.tsv` 为输入
（2027-01-01 起；此前取 emuera-lsp `crates/erbcc-lang/tests/data/*.tsv`，两份在旧基线逐行相同），
本节按 MIT 要求同段署名 Kotera：

| 项 | 内容 |
|---|---|
| 仓库 | <https://github.com/Poboking/Kotera>（Kotlin 的 era 引擎/工具链） |
| 版本 | `38306072da7c4c68be60587ec73444dd90ac4b34`（2027-01-01 `main` HEAD；原判断基线 `1543e29f3a7cf463b66178ca170229d116a23ff1`，2026-12-13） |
| 许可 | MIT（全文见下，与 emuera-lsp 的文本仅版权行不同） |
| 版权行 | `Copyright (c) 2026 Poboking and Kotera contributors` |
| 用到了什么 | 仅词表数据语义：`builtins.tsv` / `opcodes.tsv` / `funcodes.tsv` 的行集；未移植 Kotera 任何代码 |
| 增量 | `builtins.tsv` / `funcodes.tsv` 更新：新增内建函数/方法 `CBGSETCIMG`，`CBGSETSPRITE` 参数从定长 4 个改为 1..8 个；`opcodes.tsv` 不变（内置词表 331→332、func 331→332、method 331→332） |

### 移植对照（本库文件 ← 上游出处）

| 本库文件 | 上游出处 |
|---|---|
| `src/erb/identifier.ts` | `crates/erbcc-lang/src/lexer.rs` `is_identifier_terminator` |
| `src/erb/logical-line.ts` | `crates/erbcc-lang/src/logical.rs`（`split_lines` / `Preprocessor` / `LogicalLineReader` / `phys_span`）+ `lexer.rs` `skip_white_space` |
| `src/erb/macros.ts` | `logical.rs` 的 ERH `#DEFINE` 预扫（`strip_leading_ws` / `erh_logical_lines` / `cut_define_comment` / `collect_define_macros` / `load_erh_macros`） |
| `src/erb/rename.ts` | `crates/erbcc-lang/src/scan.rs` `rename_dict` + `src/lang/mod.rs` `rename_line` / `map_col_to_original` |
| `src/erb/upper.ts` | `crates/erbcc-lang/src/java_unicode_upper.rs`（JDK 17 大写表覆盖 + `uppercase_str`） |
| `src/erb/tables/*.generated.ts` | Kotera `tools/erbcc-rs/tests/data/{builtins,opcodes,funcodes}.tsv`（经 `scripts/build-erb-tables.ts` 生成） |

**有意差异**（都是本库决策，非走样）：`readLogicalLines` 是诊断收集器（上游首错即停）；未闭合块记 `{` 所在行（上游记 EOF）；宏表预扫纯函数化（文件枚举与解码归调用方）；UTF-32 尾部残字节如实标 lossy（上游静默丢弃）；`physSpan` 仅透出给调用方、不参与判定。逐条见 `docs/erb-logical-line.md` §9。

**评估过但未收录**：Kotera `specs/error-texts.yaml`（104 条引擎错误文案，zhs 译文源自 Emuera 语言表）。2026-12-13 对真实工程日志实测命中率 12/2,651 消息类，低于收录门槛，未落数据——结论与读数见知识库 `03-日志格式与解析.md`。本库不含该文件的任何内容。

## 许可

### emuera-lsp（MIT）

MIT License

Copyright (c) 2026 Poboking and emuera-lsp contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### Kotera（MIT）

MIT License

Copyright (c) 2026 Poboking and Kotera contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## 署名

移植来源的著作权归 Poboking 及 emuera-lsp / Kotera 贡献者所有；
词表数据语义的最终源头是 Emuera 引擎（MinorShift 及后续维护者）的行为。
再分发本库时请保留本声明。

## 如何更新

```bash
# 按固定提交取上游快照到新的空目录，然后重跑生成器（把上游测试数据路径当数据读）。
# 全量克隆 + checkout 的写法对任意 Git 版本可用；`git clone --revision <commit>`
# 是浅量等价形式，但需要 Git ≥ 2.49。
git clone https://github.com/Poboking/Kotera <空目录>
git -C <空目录> checkout <commit>
cd "era-harness-plugin/packages/era-harness-core"
npm run build:erb-tables -- <克隆目录>/tools/erbcc-rs/tests/data
npm run typecheck && npm test
```

更新后请：① 同步本文件「版本」行与 `scripts/build-erb-tables.ts` 里的 `SOURCE_COMMIT`；
② 跑 `npm test`（`test/erb-tables.test.ts` 的规模断言要对上新数字）；③ 复查
`docs/erb-logical-line.md` 与知识库 `35` 的口径记录是否仍然成立。
移植源文件（非词表）更新时另按 emuera-lsp 对照 `crates/erbcc-lang/src/{lexer,logical,scan,java_unicode_upper}.rs`
与 `src/lang/mod.rs`，逐条核对 `docs/erb-logical-line.md` §9 的有意差异清单。

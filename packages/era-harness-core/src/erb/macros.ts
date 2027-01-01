/**
 * ERH `#DEFINE` 宏表预扫 —— 移植自 emuera-lsp（MIT）`crates/erbcc-lang/src/logical.rs`
 * 的 `strip_leading_ws` / `erh_logical_lines` / `cut_define_comment` / `collect_define_macros`
 * （源头是 Kotlin `Symbols.kt:1228-1809`，再往上是引擎 `ErhLoader.cs:96-171` 与
 * `LexicalAnalyzer.cs:315-328,647-690`）。
 *
 * 口径要点：
 * - 只认 `.erh` 里的 `#DEFINE`（其余 `#` 指令不归宏表管）；宏名大写归一（引擎 StrComper）。
 * - 非 `#` 起头行、缺宏名、参数化宏、重名都是**链级错误**：原版会中止整条 ERH 链的装载；
 *   `stopAtChainError` 为真时本层同样停手（装载口径用真）。
 * - 重名**先到者胜**（同文件内或先前装载的 ERH 已定义均算），后到者弃并留痕。
 * - 体 = 名之后的剩余原文剥注释（可空：`#DEFINE 名` 存空替换式）；体里的名字不在装载期展开。
 * 许可与来源登记见包根 `NOTICE-emuera-lsp-port.md`。
 */
import { isIdentifierTerminator } from './identifier.js';
import { splitLines } from './logical-line.js';
import { javaUpper } from './upper.js';

/** 一条已切好的 ERH 逻辑行（行号为 **1 基**物理行号，与上游 `erh_logical_lines` 一致）。 */
export interface ErhLogicalLine {
  lineNo: number;
  content: string;
}

/** 宏表预扫的留痕（不改成败；原版 level 1/2 告警在这里只记不算）。 */
export interface ErhIssue {
  lineNo: number;
  message: string;
}

/** 多份 ERH 的宏表预扫结果。 */
export interface ErhMacroTable {
  /** 宏名（大写）→ 替换体；迭代顺序 = 首现顺序。 */
  macros: Map<string, string>;
  issues: ErhIssue[];
  /** 遇到链级错误而停手时的文件路径（装载口径）。 */
  abortedAt?: string;
  files: number;
}

/** 多份 ERH 的输入（文本已解码为 UTF-8；路径只用于 `abortedAt` 留痕）。 */
export interface ErhSourceFile {
  path: string;
  text: string;
}

/**
 * 行首空白/注释剥离（上游 `strip_leading_ws`，`LexicalAnalyzer.cs:647-690 SkipWhiteSpace` 口径）：
 * 只跳 `' '`、`'\t'`；`;!;`/`;^;` 跳过继续；其余 `;` 起整行废弃（返回空串）；
 * **U+3000 不算空白**（本游戏 `allow_full_space=NO`，上游按语料口径写死），遇到即原样返回其后内容。
 */
export function stripLeadingWs(line: string): string {
  const n = line.length;
  let i = 0;
  while (i < n) {
    const c = line.charCodeAt(i);
    if (c === 0x20 || c === 0x09) {
      i += 1;
      continue;
    }
    if (c === 0x3b /* ';' */) {
      if (line.startsWith(';!;', i) || line.startsWith(';^;', i)) {
        i += 3;
        continue;
      }
      return '';
    }
    return line.slice(i);
  }
  return '';
}

/**
 * ERH 文本 → 逻辑行（上游 `erhLogicalLineSequence`）。
 * 只做两件事：按 .NET ReadAllLines 口径切行；把独占一行的 `{` 起的连续块合并成一条
 * （块内空行与 `{` 跳过、非空行以单空格连接，行号取**闭合行**）。行首空白与注释按
 * `stripLeadingWs` 剥（注释行整体消失，不当「非 # 起头行」）。预处理状态机不参与——
 * 宏名本身是 `[IF 宏]` 的输入，先有表才谈分支。与主读取器不同，这里不剥首行 BOM
 * （上游由解码层剥；本仓库调用方走 `readTextFile`，同样已剥）。
 */
export function erhLogicalLines(text: string): ErhLogicalLine[] {
  const raw = splitLines(text);
  const out: ErhLogicalLine[] = [];
  let i = 0;
  while (i < raw.length) {
    const line = stripLeadingWs(raw[i] ?? '');
    i += 1; // 此后 i == 刚消费那行的 1 基行号
    if (line.length === 0) continue;
    if (line.trim() !== '{') {
      out.push({ lineNo: i, content: line });
      continue;
    }
    let joined = '';
    while (i < raw.length) {
      const t = (raw[i] ?? '').trim();
      i += 1;
      if (t === '}') break;
      if (t.length === 0 || t === '{') continue;
      if (joined.length > 0) joined += ' ';
      joined += t;
    }
    if (joined.length > 0) out.push({ lineNo: i, content: joined });
  }
  return out;
}

/**
 * 剥首个顶层 `;` 注释（上游 `cut_define_comment`）：双引号内的 `;` 是字符串内容；
 * `;!;` 跳过继续；其余 `;`（**含 `;^;`**，那只行首 SkipWhiteSpace 认）起即注释。
 * 返回裁掉尾随空白的结果。
 */
export function cutDefineComment(s: string): string {
  let inStr = false;
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s.charAt(i);
    if (inStr) {
      if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
    } else if (c === ';') {
      if (s.startsWith(';!;', i)) {
        i += 3;
        continue;
      }
      return s.slice(0, i).trimEnd();
    }
    i += 1;
  }
  return s;
}

/** 首个空白字符的位置（Rust `split_once(char::is_whitespace)` 的近似：空白取常用空白集）。 */
function firstWsIndex(s: string): number {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c === 0x20 || c === 0x09 || (c >= 0x0a && c <= 0x0d) || c === 0x3000) return i;
  }
  return -1;
}

/**
 * 从一份 ERH 的已切好逻辑行里抽 `#DEFINE`（上游 `collect_define_macros`）。
 *
 * - `prior`：先前装载的 ERH 已定义的宏名（大写）；`seen`：本文件累积写入的表。
 * - 返回是否遇到链级错误；`stopAtChainError` 为真时遇错即停，否则记完留痕继续扫完。
 */
export function collectDefineMacros(
  logicalLines: readonly ErhLogicalLine[],
  prior: ReadonlyMap<string, string>,
  seen: Map<string, string>,
  issues: ErhIssue[],
  stopAtChainError: boolean,
): boolean {
  let aborted = false;
  for (const { lineNo, content: logical } of logicalLines) {
    if (aborted && stopAtChainError) break;
    if (!logical.startsWith('#')) {
      issues.push({
        lineNo,
        message: `ERH 非 # 起头行（原版 level 2 报错并中止 ERH 装载）: ${logical.slice(0, 80)}`,
      });
      aborted = true;
      continue;
    }
    const body = logical.slice(1).trim();
    const wsAt = firstWsIndex(body);
    const kw = javaUpper(wsAt === -1 ? body : body.slice(0, wsAt));
    const rest = wsAt === -1 ? '' : body.slice(wsAt + 1).trim();
    if (kw.length === 0) {
      issues.push({ lineNo, message: 'ERH 的 # 后无指令名（原版告警并中止 ERH 装载）' });
      aborted = true;
      continue;
    }
    if (kw !== 'DEFINE') continue;
    if (rest.length === 0) {
      issues.push({ lineNo, message: '#DEFINE 缺宏名（原版 CodeEE: 置換元がありません）' });
      aborted = true;
      continue;
    }
    // 名 = 首个标识符终止符之前的一段（`LexicalAnalyzer.cs:315-328` 同表）。
    let nameLen = rest.length;
    for (let i = 0; i < rest.length; i += 1) {
      if (isIdentifierTerminator(rest.charAt(i))) {
        nameLen = i;
        break;
      }
    }
    const name = rest.slice(0, nameLen);
    if (name.length === 0) {
      issues.push({ lineNo, message: '#DEFINE 缺宏名（原版 CodeEE: 置換元がありません）' });
      aborted = true;
      continue;
    }
    const tail = rest.slice(nameLen);
    if (tail.startsWith('(')) {
      issues.push({ lineNo, message: `#DEFINE ${name}(…) 参数化宏（原版 CodeEE: 関数型マクロは宣言できません）` });
      aborted = true;
      continue;
    }
    const key = javaUpper(name);
    if (prior.has(key) || seen.has(key)) {
      issues.push({ lineNo, message: `#DEFINE ${name} 重名（先到者胜，本条被弃）` });
      aborted = true;
      continue;
    }
    seen.set(key, cutDefineComment(tail.trim()));
  }
  return aborted;
}

/**
 * 多份 ERH 依序预扫（上游 `load_erh_macros` 的纯函数化：文件枚举、解码、读盘失败处理归调用方）。
 * 顺序即装载顺序（上游用路径排序；仅跨文件重名时影响「谁先到」）。遇链级错误即止并记 `abortedAt`。
 */
export function collectErhMacros(files: readonly ErhSourceFile[]): ErhMacroTable {
  const table: ErhMacroTable = { macros: new Map(), issues: [], files: files.length };
  for (const file of files) {
    const lines = erhLogicalLines(file.text);
    // 先到者胜：把「先前装载的 ERH 已定义的名字」快照给本文件用。
    const prior = new Map(table.macros);
    const aborted = collectDefineMacros(lines, prior, table.macros, table.issues, true);
    if (aborted) {
      table.abortedAt = file.path;
      break;
    }
  }
  return table;
}

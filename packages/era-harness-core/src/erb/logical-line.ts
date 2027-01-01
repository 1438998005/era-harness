/**
 * ERB 逻辑行读取器 —— 移植自 emuera-lsp（MIT）`crates/erbcc-lang/src/logical.rs`
 * （源头是 Kotlin core-vm 的 LogicalLineReader，再往上是引擎 `ErbLoader.cs:39-167 AddKeyWord`）。
 *
 * 负责「文本 → 物理行 → 逻辑行」：CR/LF/CRLF 拆行、首行 BOM 剥离、`;` 注释与 `;!;`/`;^;`
 * （调试模式加 `;#;`）行首标记、`{}` 行连续块合并、`[SKIPSTART]`/`[IF 宏]`/`[ELSE]`/`[ENDIF]`
 * 预处理状态机（带栈）、行分类（`#`/`@`/`$`/代码）。编码解码不在这层：调用方先用
 * `encoding/` 拿到 UTF-8 文本，本模块只认文本。
 *
 * 与上游的一处**有意差异**：上游 `read_logical_line` 首个结构错误即抛错中止整个文件；
 * 本模块的 `readLogicalLines` 是**诊断收集器**——把结构错误记进 `issues` 后跳过该行继续，
 * 供语料回归闸一次拿到全文件的全部问题。需要「首错即停」口径的调用方取 `issues[0]` 后自停。
 * 未闭合块的上游报错行号指向 EOF 之后（无用），本模块记 `{` 所在行。
 * 许可与来源登记见包根 `NOTICE-emuera-lsp-port.md`。
 */
import { isIdentifierTerminator } from './identifier.js';
import { javaUpper } from './upper.js';

/** 逻辑行种类（上游 LineKind：CODE / FUNCTION_LABEL / GOTO_LABEL / SHARP）。 */
export type ErbLineKind = 'code' | 'function-label' | 'goto-label' | 'sharp';

export interface ErbLogicalLine {
  kind: ErbLineKind;
  filename: string;
  /** 0 基物理行号（与上游一致，显示时 +1）；`{}` 块取**闭合行** `}` 的行号。 */
  lineNo: number;
  /** 物理行跨度 `[首行, 末行]`（0 基，与 `lineNo` 同尺）：非块行首末相等；`{}` 块为 `{` 行 ..= `}` 行。 */
  physSpan: readonly [number, number];
  content: string;
}

/** 行连续块的结构问题（上游按 LexError 抛出并中止；消息保留引擎日文原文以便与日志对账）。 */
export type ErbStructureIssueKind =
  | 'stray-close-brace'
  | 'dirty-open-brace'
  | 'unclosed-open-brace'
  | 'dirty-close-brace'
  | 'nested-open-brace';

export interface ErbStructureIssue {
  kind: ErbStructureIssueKind;
  /** 0 基物理行号；`unclosed-open-brace` 记 `{` 所在行（上游记 EOF，此处更有用）。 */
  lineNo: number;
  /** 引擎日文原文（`LogicalLineReader.kt` / `EraStreamReader.cs` 口径）。 */
  message: string;
}

export interface ErbReadOptions {
  /** 逻辑行归属的文件名（只进结果，不参与解析）。 */
  filename?: string;
  /** 全角空格（U+3000）算不算空白。引擎出厂 true，目标工程 emuera.config 为 NO。 */
  allowFullSpace?: boolean;
  /** 调试模式：行首 `;#;` 标记也跳过（否则 `;#;` 起整行当注释）。 */
  debugMode?: boolean;
  /** 行连续块的续行分隔串（出厂 `"\" "`，使用时去掉引号 ⇒ 一个空格）。 */
  replaceContinuationBr?: string;
  /** `[IF 宏]` 可用的宏名（来自 ERH `#DEFINE` 预扫，大小写不敏感）。 */
  macros?: readonly string[];
}

/** 物理行处置统计 —— 守恒检查用：七桶之和恒等于 `totalPhysicalLines`。 */
export interface ErbLineStats {
  /** 产出逻辑行的物理行数（`{}` 块整块记 1，物理行取闭合行 `}`）。恒等于 `lines.length`。 */
  logical: number;
  /** 空行 / 纯空白行 / 纯注释行（含块内全空白时不产逻辑行的闭合行）。 */
  blankOrComment: number;
  /** 预处理行 `[关键字]`（禁用区里也照常处理，一律记这里）。 */
  preprocessor: number;
  /** 禁用区内容行（SKIP 块 / 未命中的 IF 分支 / IF_DEBUG 块）。 */
  disabled: number;
  /** 成功合并的 `{}` 块的 `{` 起始行。 */
  braceOpen: number;
  /** 成功合并的 `{}` 块的内部续行（不含 `{` 与闭合行）。 */
  braceInner: number;
  /** 因结构问题被丢弃的物理行（坏块整块计，含 `{`、已读续行与触发行）。 */
  discarded: number;
}

export interface ErbReadResult {
  lines: ErbLogicalLine[];
  issues: ErbStructureIssue[];
  /** 文件结束时仍未闭合的预处理标记（`"SKIPEND"` = 有 SKIPSTART 没收尾；`"ENDIF"` = IF 族没收尾）。 */
  unbalanced: string[];
  /** 物理行总数（`splitLines` 口径）。 */
  totalPhysicalLines: number;
  /** 各物理行的处置去向（不变量：七桶之和 = `totalPhysicalLines`；`discarded ≥ issues.length`）。 */
  stats: ErbLineStats;
}

/** 按 CR / LF / CRLF 拆物理行 —— 上游 `split_lines`（.NET ReadAllLines 口径：结尾无换行也有末行）。 */
export function splitLines(text: string): string[] {
  const result: string[] = [];
  let start = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 0x0d) {
      result.push(text.slice(start, i));
      i += i + 1 < n && text.charCodeAt(i + 1) === 0x0a ? 2 : 1;
      start = i;
    } else if (c === 0x0a) {
      result.push(text.slice(start, i));
      i += 1;
      start = i;
    } else {
      i += 1;
    }
  }
  if (start < n) {
    result.push(text.slice(start));
  }
  return result;
}

/**
 * 行首空白/注释跳过（上游 `skip_ws_fast`，语义与词法器 `skip_white_space` 一致）：
 * 只跳 `' '`/`'\t'`（allowFullSpace 时加 U+3000）；`;!;`/`;^;`（debugMode 时 `;#;`）跳过继续；
 * 其余 `;` 起**整行剩余**视为注释（返回行长）；其余字符停在原处。
 */
function skipWs(s: string, from: number, allowFullSpace: boolean, debugMode: boolean): number {
  const n = s.length;
  let i = from;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c === 0x20 || c === 0x09) {
      i += 1;
      continue;
    }
    if (c === 0x3b /* ';' */) {
      if (debugMode && s.startsWith(';#;', i)) {
        i += 3;
        continue;
      }
      if (s.startsWith(';!;', i) || s.startsWith(';^;', i)) {
        i += 3;
        continue;
      }
      return n;
    }
    if (c === 0x3000 && allowFullSpace) {
      i += 1;
      continue;
    }
    return i;
  }
  return i;
}

/** 读一个标识符：从 from 起到首个终止符之前（上游 `read_single_identifier`）。 */
function readSingleIdentifier(s: string, from: number): string {
  let i = from;
  while (i < s.length && !isIdentifierTerminator(s.charAt(i))) {
    i += 1;
  }
  return s.slice(from, i);
}

/** 引擎日文原文（与日志文本可逐字对账）。 */
const ISSUE_MESSAGES = {
  'stray-close-brace': "予期しない行連結終端記号'}'が見つかりました",
  'dirty-open-brace': "行連結始端記号'{'の行に'{'以外の文字を含めることはできません",
  'unclosed-open-brace': "行連結始端記号'{'が使われましたが終端記号'}'が見つかりません",
  'dirty-close-brace': "行連結終端記号'}'の行に'}'以外の文字を含めることはできません",
  'nested-open-brace': "予期しない行連結始端記号'{'が見つかりました",
} as const;

/**
 * 预处理状态机 —— 上游 `Preprocessor`（`ErbLoader.cs:39-167 AddKeyWord` 的移植）。
 * `[...]` 行**在禁用区里也照常处理**（否则 `[ELSE]`/`[ENDIF]` 无法结束禁用）；
 * 栈记号不匹配时上游直接丢弃弹出的记号并返回，本移植逐字保留这个行为。
 */
class ErbPreprocessor {
  private readonly macroKeys: Set<string>;
  private skip = false;
  private done = false;
  private disabled = false;
  private readonly disabledStack: boolean[] = [];
  private readonly doneStack: boolean[] = [];
  private readonly ppMatch: string[] = [];

  constructor(macroNames: readonly string[]) {
    this.macroKeys = new Set(macroNames.map((m) => javaUpper(m)));
  }

  get isDisabled(): boolean {
    return this.disabled;
  }

  /** 文件结束仍未闭合的标记（上游 file_end 只发警告；ELSEIF 视作没等到 ENDIF）。 */
  pendingMarkers(): string[] {
    return this.ppMatch.map((m) => (m === 'ELSEIF' ? 'ENDIF' : m));
  }

  private isMacroDefined(token: string): boolean {
    return this.macroKeys.has(javaUpper(token));
  }

  addKeyword(token: string, token2: string): void {
    switch (token) {
      case 'SKIPSTART': {
        if (token2.length > 0 || this.skip) return;
        this.ppMatch.push('SKIPEND');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.skip = true;
        this.disabled = true;
        this.done = false;
        break;
      }
      case 'IF_DEBUG': {
        if (token2.length > 0) return;
        this.ppMatch.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        // 上游按装载口径固定 disabled = true（引擎 release 构建 ⇒ 调试块不进正文）。
        this.disabled = true;
        this.done = !this.disabled;
        break;
      }
      case 'IF_NDEBUG': {
        if (token2.length > 0) return;
        this.ppMatch.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.disabled = false;
        this.done = !this.disabled;
        break;
      }
      case 'IF': {
        if (token2.length === 0) return;
        this.ppMatch.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.disabled = !this.isMacroDefined(token2);
        this.done = !this.disabled;
        break;
      }
      case 'ELSEIF': {
        if (token2.length === 0) return;
        if (this.ppMatch.pop() !== 'ELSEIF') return;
        this.ppMatch.push('ELSEIF');
        this.disabled = this.done || !this.isMacroDefined(token2);
        this.done = this.done || !this.disabled;
        break;
      }
      case 'ELSE': {
        if (token2.length > 0) return;
        if (this.ppMatch.pop() !== 'ELSEIF') return;
        this.ppMatch.push('ENDIF');
        this.disabled = this.done;
        this.done = true;
        break;
      }
      case 'SKIPEND': {
        if (token2.length > 0) return;
        const last = this.ppMatch.pop() ?? '';
        if (last !== 'SKIPEND') return;
        this.skip = false;
        this.disabled = this.disabledStack.pop() ?? false;
        this.done = this.doneStack.pop() ?? false;
        break;
      }
      case 'ENDIF': {
        if (token2.length > 0) return;
        const last = this.ppMatch.pop() ?? '';
        if (last !== 'ENDIF' && last !== 'ELSEIF') return;
        this.disabled = this.disabledStack.pop() ?? false;
        this.done = this.doneStack.pop() ?? false;
        break;
      }
      default:
        return;
    }
    if (this.skip) {
      this.disabled = true;
    }
  }
}

/**
 * 文本 → 逻辑行（诊断收集口径，见文件头注释）。
 * 空行、纯注释行、预处理行不产逻辑行；禁用区（SKIP 块、未命中的 IF 分支、IF_DEBUG 块）的
 * 内容行全部跳过；`{}` 块把续行按替换串拼接（行号取 `}` 行），块内全空白不产逻辑行。
 */
export function readLogicalLines(text: string, options: ErbReadOptions = {}): ErbReadResult {
  const filename = options.filename ?? '';
  const allowFullSpace = options.allowFullSpace ?? true;
  const debugMode = options.debugMode ?? false;
  const replaceBr = (options.replaceContinuationBr ?? '" "').replaceAll('"', '');
  const pp = new ErbPreprocessor(options.macros ?? []);

  const physical = splitLines(text);
  // 首物理行只剥一个前导 BOM（上游 LogicalLineReader.kt:169；输入若已剥过则无操作）。
  const firstPhysical = physical[0];
  if (firstPhysical !== undefined && firstPhysical.startsWith('\uFEFF')) {
    physical[0] = firstPhysical.slice(1);
  }

  const lines: ErbLogicalLine[] = [];
  const issues: ErbStructureIssue[] = [];
  const stats: ErbLineStats = {
    logical: 0,
    blankOrComment: 0,
    preprocessor: 0,
    disabled: 0,
    braceOpen: 0,
    braceInner: 0,
    discarded: 0,
  };
  let idx = 0;
  let curNo = 0;

  const readLine = (): string | null => {
    curNo = idx;
    if (idx >= physical.length) return null;
    const t = physical[idx];
    idx += 1;
    return t ?? null;
  };

  for (;;) {
    const raw = readLine();
    if (raw === null) break;
    if (raw.length === 0) {
      stats.blankOrComment += 1;
      continue;
    }
    let text0 = raw;
    let ws = skipWs(text0, 0, allowFullSpace, debugMode);
    if (ws >= text0.length) {
      stats.blankOrComment += 1;
      continue;
    }
    let first = text0.charAt(ws);
    let physSpan: [number, number] = [curNo, curNo];

    // `{}` 行连续块 —— 只在未禁用时生效。
    if (!pp.isDisabled) {
      if (first === '}') {
        issues.push({ kind: 'stray-close-brace', lineNo: curNo, message: ISSUE_MESSAGES['stray-close-brace'] });
        stats.discarded += 1;
        continue;
      }
      if (first === '{') {
        if (text0.trim() !== '{') {
          issues.push({ kind: 'dirty-open-brace', lineNo: curNo, message: ISSUE_MESSAGES['dirty-open-brace'] });
          stats.discarded += 1;
          continue;
        }
        const openLine = curNo;
        const parts: string[] = [];
        let innerLines = 0;
        let closed = false;
        let failure: ErbStructureIssueKind | null = null;
        let failureLine = 0;
        for (;;) {
          const t = readLine();
          if (t === null) {
            failure = 'unclosed-open-brace';
            failureLine = openLine;
            break;
          }
          const span = t.trimStart();
          if (span.length > 0) {
            if (span.startsWith('}')) {
              if (span.trim() === '}') {
                closed = true;
                break;
              }
              failure = 'dirty-close-brace';
              failureLine = curNo;
              break;
            }
            if (span === '{') {
              failure = 'nested-open-brace';
              failureLine = curNo;
              break;
            }
          }
          parts.push(t);
          parts.push(replaceBr);
          innerLines += 1;
        }
        if (failure !== null) {
          issues.push({ kind: failure, lineNo: failureLine, message: ISSUE_MESSAGES[failure] });
          // 一处缺陷只报一条：坏块整块按 discarded 计（{ 行 + 已读续行；unclosed 无触发行）。
          if (failure === 'unclosed-open-brace') {
            stats.discarded += 1 + innerLines;
          } else {
            stats.discarded += 1 + innerLines + 1; // 触发行（脏 } / 嵌套 {）也已消费
          }
          if (failure === 'nested-open-brace') {
            // 嵌套 { ：继续吃到下一个独占 } 行（含）或文件尾，避免级联第二条问题。
            for (;;) {
              const t = readLine();
              if (t === null) break;
              stats.discarded += 1;
              if (t.trim() === '}') break;
            }
          }
          continue; // 块内容不完整：丢弃已累积部分，从下一物理行继续
        }
        stats.braceOpen += 1;
        stats.braceInner += innerLines;
        physSpan = [openLine, curNo];
        text0 = parts.join('');
        ws = skipWs(text0, 0, allowFullSpace, debugMode);
        // 块内全空白：原版照样把 EOS 交回，不产逻辑行；闭合行按空行计。
        if (ws >= text0.length) {
          stats.blankOrComment += 1;
          continue;
        }
        first = text0.charAt(ws);
      }
    }

    // 预处理行 `[...]`（`[[` 开头的改名引用不算）；禁用区里也照常处理。
    if (first === '[' && text0.charAt(ws + 1) !== '[') {
      let pos = skipWs(text0, 0, allowFullSpace, debugMode);
      pos += 1; // 消费 '['
      const keyword = readSingleIdentifier(text0, pos);
      pos += keyword.length;
      pos = skipWs(text0, pos, allowFullSpace, debugMode);
      const token2 = readSingleIdentifier(text0, pos);
      pp.addKeyword(keyword, token2);
      // 上游对「`]` 不在位 / 行尾有多余内容」只发警告，本层同不收。
      stats.preprocessor += 1;
      continue;
    }

    if (pp.isDisabled) {
      stats.disabled += 1;
      continue;
    }
    const kind: ErbLineKind =
      first === '#' ? 'sharp' : first === '@' ? 'function-label' : first === '$' ? 'goto-label' : 'code';
    lines.push({ kind, filename, lineNo: curNo, physSpan, content: text0.slice(ws) });
    stats.logical += 1;
  }

  return {
    lines,
    issues,
    unbalanced: pp.pendingMarkers(),
    totalPhysicalLines: physical.length,
    stats,
  };
}

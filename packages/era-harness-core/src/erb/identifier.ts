/**
 * 标识符终止字符集 —— 移植自 emuera-lsp（MIT）`crates/erbcc-lang/src/lexer.rs` 的
 * `is_identifier_terminator`（上游唯一声明处，源头是 Emuera 的 LexicalAnalyzer.kt:39-40）。
 *
 * 「词」的边界由引擎的这张表定义：`CFLAG:夢子` 里 CFLAG 与 夢子 是两个词，`A_B1` 是一个词，
 * `[[原名]]` 的 `[[` 与 `]]` 都会把词切断。预处理的 `[IF 宏]`、`#DEFINE` 宏名抽取用的也是同一张表。
 * 许可与来源登记见包根 `NOTICE-emuera-lsp-port.md`。
 */

/** 终止字符全集（单码元；`\u3000` 为全角空格）。与上游 `matches!` 表逐项一致。 */
const TERMINATORS = new Set([
  ' ',
  '\u3000',
  '.',
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '!',
  '<',
  '>',
  '|',
  '&',
  '^',
  '~',
  '?',
  '#',
  ')',
  '}',
  ']',
  ',',
  ':',
  '(',
  '{',
  '[',
  '$',
  '\\',
  "'",
  '"',
  '@',
  ';',
  '\t',
]);

/**
 * 该字符是否终止一个标识符。
 *
 * 按 UTF-16 码元判定：终止符全是 BMP 单码元字符；增补平面字符的两个代理码元都不在表内，
 * 因此按码元逐个判与按码点判等价（词不会在增补平面字符中间断开）。
 */
export function isIdentifierTerminator(ch: string): boolean {
  return TERMINATORS.has(ch);
}

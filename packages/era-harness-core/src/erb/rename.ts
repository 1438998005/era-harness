/**
 * `_Rename.csv` 改名表 —— 移植自 emuera-lsp（MIT）`crates/erbcc-lang/src/scan.rs` 的
 * `rename_dict`（源头 Main.kt `loadRenameDic`）与 `src/lang/mod.rs` 的 `rename_line` /
 * `map_col_to_original`（带偏移映射的 `[[原名]]` → 置换名替换）。
 *
 * 为什么需要偏移映射：`[[原名]]` 换成短名会改变行内长度，引擎给的错误列是**替换后**的列，
 * 而编辑器/原文里的列是**替换前**的列——拿替换后的偏移去原文定位会偏。`applyRename` 记下
 * 每处替换的坐标，`mapRenamedOffsetToOriginal` 就能把替换后偏移映回原文。
 * 本模块的偏移单位是 **UTF-16 码元**（JS 串的自然下标；上游是 UTF-8 字节），模块内自洽。
 * 许可与来源登记见包根 `NOTICE-emuera-lsp-port.md`。
 */

/**
 * 解析 `_Rename.csv` **文本**（上游 `rename_dict`）。
 *
 * 口径（逐条对齐上游，它不是 CSV 规范解析）：
 * - 按 `\n` 或 `\r` 双切分（CRLF 会多出一个空段，空段自然跳过）；
 * - 每段剥**前导 BOM**（`\uFEFF`，可重复）后 trim；空行与 `;` 开头跳过；
 * - `split(',')` **恰好两列**才登记（三列以上的行整行忽略）；
 * - 键 = 第 2 列 trim（原名，即 `[[名字]]` 方括号内）；值 = 第 1 列 trim（置换后名字）；
 * - 重复键**后值覆盖**、保留首现位置（JS Map.set 与 Kotlin LinkedHashMap.put 同语义）。
 * 返回的 Map：原名 → 置换名，迭代顺序 = 首现顺序。
 */
export function parseRenameCsv(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const segment of text.split(/[\n\r]/)) {
    const t = segment.replace(/^\uFEFF+/, '').trim();
    if (t.length === 0 || t.startsWith(';')) continue;
    const parts = t.split(',');
    if (parts.length !== 2) continue;
    const key = (parts[1] ?? '').trim();
    const value = (parts[0] ?? '').trim();
    map.set(key, value);
  }
  return map;
}

/** 一处改名替换的坐标：`newPos`/`oldPos` 是各自串里的码元起点。 */
export interface RenameSpan {
  newPos: number;
  oldPos: number;
  newLen: number;
  oldLen: number;
}

export interface RenameApplyResult {
  text: string;
  spans: RenameSpan[];
}

/**
 * 对一行文本做 `[[原名]]` → 置换名替换（上游 `rename_line`）。
 *
 * 与上游「逐键全量替换」等价但更快：改名表的键恒为 `[[名字]]` 全串，于是单趟扫描
 * `[[` … `]]` 再按原名查表即可，O(行长) 而不是 O(行长 × 键数)。查不到的 `[[…]]`
 * 原样保留。表为空或行内没有 `[[` 时直接原串返回。
 */
export function applyRename(s: string, table: ReadonlyMap<string, string>): RenameApplyResult {
  if (table.size === 0 || !s.includes('[[')) {
    return { text: s, spans: [] };
  }
  let out = '';
  const spans: RenameSpan[] = [];
  let i = 0;
  const n = s.length;
  while (i < n) {
    if (s.charCodeAt(i) === 0x5b /* [ */ && i + 1 < n && s.charCodeAt(i + 1) === 0x5b) {
      const closeAbs = s.indexOf(']]', i + 2);
      if (closeAbs !== -1) {
        const inner = s.slice(i + 2, closeAbs);
        const value = table.get(inner);
        if (value !== undefined) {
          spans.push({
            newPos: out.length,
            oldPos: i,
            newLen: value.length,
            oldLen: inner.length + 4,
          });
          out += value;
          i = closeAbs + 2;
          continue;
        }
      }
    }
    out += s.charAt(i);
    i += 1;
  }
  return { text: out, spans };
}

/**
 * 把「替换后」的码元偏移映回「原文」的码元偏移（上游 `map_col_to_original`）。
 * 落在某处替换内部的偏移（例如错误正好指向替换出来的数字）映到该替换的起点——
 * 那是原文里 `[[名字]]` 的位置，一眼能对上。
 */
export function mapRenamedOffsetToOriginal(spans: readonly RenameSpan[], newOffset: number): number {
  let delta = 0;
  for (const sp of spans) {
    if (newOffset < sp.newPos) break;
    if (newOffset < sp.newPos + sp.newLen) {
      return sp.oldPos;
    }
    delta += sp.newLen - sp.oldLen;
  }
  return Math.max(0, newOffset - delta);
}

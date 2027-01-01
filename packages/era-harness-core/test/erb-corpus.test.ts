import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { readTextFile } from '../src/encoding/encoding.js';
import { configGetBoolean, parseEmueraConfig } from '../src/profile/config.js';
import { readLogicalLines, splitLines } from '../src/erb/logical-line.js';
import type { ErbLineKind } from '../src/erb/logical-line.js';
import { collectErhMacros } from '../src/erb/macros.js';
import { parseRenameCsv } from '../src/erb/rename.js';

// ── 语料回归闸（emuera-lsp tests/corpus.rs 的同思路移植）────────────────────
// 拿真实工程当「必须零问题」的黄金基准：逻辑行读取器在全量 ERB 上必须
// ① 处置守恒（每物理行恰好落进一个处置桶，七桶之和 = 物理行数）
// ② 无结构问题 ③ 发出/隐藏与测试内**独立**状态机的判定一致 ④ 代码上下文的 `[[改名]]` 全部可解析。
// 环境变量门控：未设 ERA_PROJECT_PATH 时跳过（无语料的机器不假绿）。
// 失败信息注明「可能是工程当前的工作中状态」——这个闸盯的是本库回归，不是用户工程的对错。
// 规模下限的基线读数：2027-01-01 只读实测（ERB 4,505 .erb / 247 .erh；`{` 起始行 615；
// SKIPSTART 2,310；改名命中 18,980（表内键 2,131）；ERH 宏 24）。
// 历史基线（2026-12-13）：ERB 4,181 .erb / 215 .erh、`{` 610、SKIPSTART 2,363、改名约 2.0 万、宏 22。

const projectRoot = process.env.ERA_PROJECT_PATH;

interface CorpusScan {
  erbCount: number;
  erhCount: number;
  braceOpen: number;
  skipStart: number;
  renameResolved: number;
  macroCount: number;
  macroAbortedAt?: string;
  /** 处置守恒破坏：七桶之和 ≠ 物理行数 等不变量被破坏的文件 */
  statsViolations: string[];
  /** 独立交叉表违规（截留前 10 条）：发出的行首字符与种类不符 / 隐藏行归因不了 */
  attributionViolations: Array<{ file: string; lineNo: number; why: string }>;
  attributionTotal: number;
  /** 结构问题（截留前 10 条） */
  issues: Array<{ file: string; lineNo: number; kind: string }>;
  issueTotal: number;
  /** 文件结束时未闭合的预处理标记 */
  unbalanced: Array<{ file: string; markers: string[] }>;
  /** 代码上下文解析不到的 `[[…]]`（截留前 10 条） */
  renameMisses: Array<{ file: string; lineNo: number; name: string }>;
  renameMissTotal: number;
}

function isErbLike(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.erb') || lower.endsWith('.erh');
}

async function walkErbTree(dir: string, out: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkErbTree(full, out);
    } else if (entry.isFile() && isErbLike(entry.name)) {
      out.push(full);
    }
  }
}

interface LineRenameScan {
  resolved: number;
  misses: string[];
}

/** 行内一趟扫描：跳过双引号字符串与顶层 `;` 注释，分「可解析 / 解析不到」的 `[[…]]`。 */
function scanLineRenames(content: string, table: ReadonlyMap<string, string>): LineRenameScan {
  const out: LineRenameScan = { resolved: 0, misses: [] };
  let inQuote = false;
  let i = 0;
  while (i < content.length) {
    const c = content.charAt(i);
    if (inQuote) {
      if (c === '"') inQuote = false;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuote = true;
      i += 1;
      continue;
    }
    if (c === ';') break; // 行内顶层注释，剩余不查
    if (c === '[' && content.charAt(i + 1) === '[') {
      const close = content.indexOf(']]', i + 2);
      if (close === -1) {
        i += 2;
        continue; // 未闭合，不属改名候选
      }
      const inner = content.slice(i + 2, close);
      if (table.has(inner)) {
        out.resolved += 1;
      } else {
        out.misses.push(inner);
      }
      i = close + 2;
      continue;
    }
    i += 1;
  }
  return out;
}

// ── 独立交叉表镜像（不复用读取器内部状态）────────────────────────────────────
// 测试内自走一套简化状态机，逐一判「这行该被读取器发出还是隐藏」，再与读取器结果对表。
// 镜像与读取器的行为对齐点：`;!;`/`;^;` 标记、`;` 整行注释、`[关键字 [参数]]` 预处理行
// （关键字区分大小写——读取器的 switch 就是原文匹配；宏名查表才大小写不敏感）、
// SKIP / IF / ELSEIF / ELSE / ENDIF 栈语义（含「栈顶不配即丢弃弹值」「skip 态强制 disabled」）。
// 已知边界（刻意从严）：块内 `[` 起头行读取器按合并语义在闭合行处理，镜像按「块内隐藏」
// 归因、不推进预处理状态——该形态在黄金语料为 0（2026-12-13 实测）；若出现导致归因不了，
// 本闸宁可误报也不放过。

/** 独立镜像的预处理状态机（与读取器同语义，独立实现） */
class MirrorPreprocessor {
  private skip = false;
  private done = false;
  private disabled = false;
  private readonly disabledStack: boolean[] = [];
  private readonly doneStack: boolean[] = [];
  private readonly match: string[] = [];
  private readonly macros: ReadonlySet<string>;

  constructor(macros: ReadonlySet<string>) {
    this.macros = macros;
  }

  get isHidden(): boolean {
    return this.disabled;
  }

  apply(keyword: string, token2: string): void {
    switch (keyword) {
      case 'SKIPSTART':
        if (token2.length > 0 || this.skip) return;
        this.match.push('SKIPEND');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.skip = true;
        this.disabled = true;
        this.done = false;
        break;
      case 'IF_DEBUG':
        if (token2.length > 0) return;
        this.match.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.disabled = true; // release 引擎口径
        this.done = !this.disabled;
        break;
      case 'IF_NDEBUG':
        if (token2.length > 0) return;
        this.match.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.disabled = false;
        this.done = !this.disabled;
        break;
      case 'IF':
        if (token2.length === 0) return;
        this.match.push('ELSEIF');
        this.disabledStack.push(this.disabled);
        this.doneStack.push(this.done);
        this.disabled = !this.macros.has(token2.toUpperCase());
        this.done = !this.disabled;
        break;
      case 'ELSEIF':
        if (token2.length === 0) return;
        if (this.match.pop() !== 'ELSEIF') return;
        this.match.push('ELSEIF');
        this.disabled = this.done || !this.macros.has(token2.toUpperCase());
        this.done = this.done || !this.disabled;
        break;
      case 'ELSE':
        if (token2.length > 0) return;
        if (this.match.pop() !== 'ELSEIF') return;
        this.match.push('ENDIF');
        this.disabled = this.done;
        this.done = true;
        break;
      case 'SKIPEND': {
        if (token2.length > 0) return;
        const last = this.match.pop() ?? '';
        if (last !== 'SKIPEND') return;
        this.skip = false;
        this.disabled = this.disabledStack.pop() ?? false;
        this.done = this.doneStack.pop() ?? false;
        break;
      }
      case 'ENDIF': {
        if (token2.length > 0) return;
        const last = this.match.pop() ?? '';
        if (last !== 'ENDIF' && last !== 'ELSEIF') return;
        this.disabled = this.disabledStack.pop() ?? false;
        this.done = this.doneStack.pop() ?? false;
        break;
      }
      default:
        return; // 其余关键字不进状态机（但该行仍按预处理行隐藏）
    }
    if (this.skip) this.disabled = true;
  }
}

interface PhysicalShape {
  kind: 'blank' | 'comment' | 'pp' | 'braceOpen' | 'braceClose' | 'content';
  /** 位置分类后的首个有效字符（content / pp 时有值） */
  first: string;
  keyword: string;
  keyword2: string;
}

/** 物理行形态分类（独立实现：剥空白与 `;!;`/`;^;` 标记后看首字符） */
function classifyPhysical(line: string, allowFullSpace: boolean, isFirstLine: boolean): PhysicalShape {
  let rest = isFirstLine && line.startsWith('\uFEFF') ? line.slice(1) : line;
  for (;;) {
    rest = rest.replace(/^[ \t]+/, '');
    if (allowFullSpace) rest = rest.replace(/^\u3000+/, '');
    if (rest.startsWith(';!;') || rest.startsWith(';^;')) {
      rest = rest.slice(3);
      continue;
    }
    break;
  }
  if (rest.length === 0) return { kind: 'blank', first: '', keyword: '', keyword2: '' };
  const c = rest.charAt(0);
  if (c === ';') return { kind: 'comment', first: '', keyword: '', keyword2: '' };
  if (c === '{' && rest.trim() === '{') return { kind: 'braceOpen', first: c, keyword: '', keyword2: '' };
  if (c === '}' && rest.trim() === '}') return { kind: 'braceClose', first: c, keyword: '', keyword2: '' };
  if (c === '[' && rest.charAt(1) !== '[') {
    // 预处理行：`[关键字]` / `[关键字 参数]`（读取器对残缺行也按预处理行隐藏）。
    // 分隔符跟随 allowFullSpace（读取器的 skipWs 同款）；关键字原文匹配（读取器 switch 不折叠大小写）。
    const sep = allowFullSpace ? '[ \\t\\u3000]+' : '[ \\t]+';
    const kwMatch = new RegExp(`^\\[([A-Za-z0-9_]*)(?:${sep}([A-Za-z0-9_]*))?`).exec(rest);
    return { kind: 'pp', first: c, keyword: kwMatch?.[1] ?? '', keyword2: kwMatch?.[2] ?? '' };
  }
  return { kind: 'content', first: c, keyword: '', keyword2: '' };
}

/** 独立交叉表核对：返回违规列表（只记行号与形态记号，不回传行文本） */
function checkAttribution(
  physical: string[],
  emitted: ReadonlyMap<number, ErbLineKind>,
  allowFullSpace: boolean,
  macros: ReadonlySet<string>,
): Array<{ lineNo: number; why: string }> {
  const violations: Array<{ lineNo: number; why: string }> = [];
  const mirror = new MirrorPreprocessor(macros);
  let inBrace = false;
  for (let i = 0; i < physical.length; i++) {
    const line = physical[i] ?? '';
    const shape = classifyPhysical(line, allowFullSpace, i === 0);
    const kind = emitted.get(i);
    if (kind !== undefined) {
      // 发出核对：{} 闭合行是合并行，首字符属于块内首行，豁免
      if (shape.kind !== 'braceClose') {
        const expected: ErbLineKind =
          shape.first === '#' ? 'sharp' : shape.first === '@' ? 'function-label' : shape.first === '$' ? 'goto-label' : 'code';
        if (kind !== expected) {
          violations.push({ lineNo: i, why: `发出种类 ${kind} 与首字符形态（${shape.first || shape.kind}）不符` });
        }
      }
    } else {
      const attributable =
        shape.kind === 'blank' ||
        shape.kind === 'comment' ||
        shape.kind === 'pp' ||
        shape.kind === 'braceOpen' ||
        shape.kind === 'braceClose' ||
        inBrace ||
        mirror.isHidden;
      if (!attributable) {
        violations.push({ lineNo: i, why: `隐藏行归因不了（形态 ${shape.kind}，首字符 ${shape.first}）` });
      }
    }
    // 状态推进（处理完本行之后）
    if (shape.kind === 'pp') mirror.apply(shape.keyword, shape.keyword2);
    if (!inBrace && shape.kind === 'braceOpen') inBrace = true;
    else if (inBrace && shape.kind === 'braceClose') inBrace = false;
  }
  return violations;
}

let scanPromise: Promise<CorpusScan> | null = null;

function scanCorpus(): Promise<CorpusScan> {
  scanPromise ??= (async () => {
    const root = projectRoot as string;
    const erbDir = path.join(root, 'ERB');

    // emuera.config：全角空格开关（目标工程为 NO；缺文件按引擎出厂 true）
    let allowFullSpace = true;
    try {
      const cfgText = await readTextFile(path.join(root, 'emuera.config'));
      const cfg = parseEmueraConfig(cfgText.text);
      allowFullSpace = configGetBoolean(cfg, 'WHITESPACE INCLUDES FULL-WIDTH SPACE') ?? true;
    } catch {
      /* 缺配置按出厂值 */
    }

    // 改名表（CSV/_Rename.csv；缺文件 = 空表，后续改名断言自然失败并指向根因）
    let renameTable = new Map<string, string>();
    try {
      const csv = await readTextFile(path.join(root, 'CSV', '_Rename.csv'));
      renameTable = parseRenameCsv(csv.text);
    } catch {
      /* 缺表按空表 */
    }

    const erbFiles: string[] = [];
    await walkErbTree(erbDir, erbFiles);
    const isErh = (p: string) => p.toLowerCase().endsWith('.erh');
    const erbOnly = erbFiles.filter((p) => !isErh(p)).sort();
    const erhFiles = erbFiles.filter(isErh).sort();
    const erhCount = erhFiles.length;

    // 上游装载口径：.erh 按路径排序预扫宏表
    const macroTable = collectErhMacros(
      await Promise.all(erhFiles.map(async (p) => ({ path: p, text: (await readTextFile(p)).text }))),
    );
    const macroKeys = new Set([...macroTable.macros.keys()]);

    const scan: CorpusScan = {
      erbCount: erbOnly.length,
      erhCount,
      braceOpen: 0,
      skipStart: 0,
      renameResolved: 0,
      macroCount: macroTable.macros.size,
      macroAbortedAt: macroTable.abortedAt,
      statsViolations: [],
      attributionViolations: [],
      attributionTotal: 0,
      issues: [],
      issueTotal: 0,
      unbalanced: [],
      renameMisses: [],
      renameMissTotal: 0,
    };

    for (const file of erbOnly) {
      const text = (await readTextFile(file)).text;
      // 块起始 / SKIPSTART 计数按物理行（规模下限用，与读取器口径解耦）
      for (const raw of text.split(/\r\n|\r|\n/)) {
        const t = raw.trim();
        if (t === '{') scan.braceOpen += 1;
        if (/^\[\s*SKIPSTART\s*\]$/i.test(t)) scan.skipStart += 1;
      }
      const r = readLogicalLines(text, {
        filename: path.basename(file),
        allowFullSpace,
        macros: [...macroTable.macros.keys()],
      });
      // ① 处置守恒：七桶之和 = 物理行数；logical 桶 = 逻辑行数；discarded ≥ 问题数
      const s = r.stats;
      const bucketSum = s.logical + s.blankOrComment + s.preprocessor + s.disabled + s.braceOpen + s.braceInner + s.discarded;
      if (bucketSum !== r.totalPhysicalLines || r.lines.length !== s.logical || s.discarded < r.issues.length) {
        scan.statsViolations.push(
          `${path.basename(file)}: 和=${bucketSum} 物理=${r.totalPhysicalLines} logical=${r.lines.length}/${s.logical} discarded=${s.discarded}/问题=${r.issues.length}`,
        );
      }
      // ② 独立交叉表
      const emitted = new Map<number, ErbLineKind>();
      for (const line of r.lines) emitted.set(line.lineNo, line.kind);
      const attribution = checkAttribution(splitLines(text), emitted, allowFullSpace, macroKeys);
      scan.attributionTotal += attribution.length;
      for (const v of attribution) {
        if (scan.attributionViolations.length < 10) {
          scan.attributionViolations.push({ file: path.basename(file), lineNo: v.lineNo, why: v.why });
        }
      }
      scan.issueTotal += r.issues.length;
      for (const issue of r.issues) {
        if (scan.issues.length < 10) {
          scan.issues.push({ file: path.basename(file), lineNo: issue.lineNo, kind: issue.kind });
        }
      }
      if (r.unbalanced.length > 0 && scan.unbalanced.length < 10) {
        scan.unbalanced.push({ file: path.basename(file), markers: r.unbalanced });
      }
      for (const line of r.lines) {
        const renameScan = scanLineRenames(line.content, renameTable);
        scan.renameResolved += renameScan.resolved;
        scan.renameMissTotal += renameScan.misses.length;
        for (const name of renameScan.misses) {
          if (scan.renameMisses.length < 10) {
            scan.renameMisses.push({ file: path.basename(file), lineNo: line.lineNo, name });
          }
        }
      }
    }
    return scan;
  })();
  return scanPromise;
}

const note = '（可能是工程当前的工作中状态，不一定是本库回归；失败会给出文件与行号）';

test('corpus: 规模下限（防扫错目录假绿，基线 2027-01-01 实测）', { skip: projectRoot === undefined }, async () => {
  const s = await scanCorpus();
  assert.ok(s.erbCount >= 4000, `ERB 文件数 ${s.erbCount} 应 ≥ 4000`);
  assert.ok(s.erhCount >= 100, `ERH 文件数 ${s.erhCount} 应 ≥ 100`);
  assert.ok(s.braceOpen >= 600, `{} 行连续块起始行 ${s.braceOpen} 应 ≥ 600`);
  assert.ok(s.skipStart >= 2000, `[SKIPSTART] 行 ${s.skipStart} 应 ≥ 2000`);
  assert.ok(s.renameResolved >= 15000, `改名命中 ${s.renameResolved} 应 ≥ 15000（基线约 1.9 万）`);
  assert.ok(s.macroCount >= 1, `ERH 宏表 ${s.macroCount} 应 ≥ 1`);
});

test('corpus: 处置守恒——每物理行恰好落进一个处置桶', { skip: projectRoot === undefined }, async () => {
  const s = await scanCorpus();
  assert.deepEqual(
    s.statsViolations,
    [],
    `处置守恒被破坏${note}:\n${s.statsViolations.slice(0, 10).join('\n')}`,
  );
});

test('corpus: 独立交叉表——发出/隐藏与独立状态机一致', { skip: projectRoot === undefined }, async () => {
  const s = await scanCorpus();
  assert.equal(
    s.attributionTotal,
    0,
    `独立交叉表违规 ${s.attributionTotal} 处${note}:\n${s.attributionViolations
      .map((v) => `${v.file}:${v.lineNo} ${v.why}`)
      .join('\n')}`,
  );
});

test('corpus: 结构健康——无行连续块问题、无未闭合预处理', { skip: projectRoot === undefined }, async () => {
  const s = await scanCorpus();
  assert.equal(
    s.issueTotal,
    0,
    `行连续块结构问题 ${s.issueTotal} 处${note}:\n${s.issues.map((i) => `${i.file}:${i.lineNo} ${i.kind}`).join('\n')}`,
  );
  assert.deepEqual(
    s.unbalanced,
    [],
    `文件结束仍有未闭合预处理标记${note}:\n${s.unbalanced.map((u) => `${u.file}: ${u.markers.join(',')}`).join('\n')}`,
  );
});

test('corpus: 代码上下文的 `[[改名]]` 全部可解析（基线：字符串里的 35 处不查）', { skip: projectRoot === undefined }, async () => {
  const s = await scanCorpus();
  assert.equal(
    s.renameMissTotal,
    0,
    `代码上下文解析不到的改名引用 ${s.renameMissTotal} 处${note}:\n${s.renameMisses
      .map((m) => `${m.file}:${m.lineNo} [[${m.name}]]`)
      .join('\n')}`,
  );
});

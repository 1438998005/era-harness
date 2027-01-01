import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLogicalLines, splitLines } from '../src/erb/logical-line.js';
import type { ErbLineStats } from '../src/erb/logical-line.js';
import {
  collectDefineMacros,
  collectErhMacros,
  cutDefineComment,
  erhLogicalLines,
  stripLeadingWs,
  type ErhIssue,
} from '../src/erb/macros.js';

// —— 全部为程序化合成的脱敏 fixture，不含任何游戏文本 ——

test('splitLines: 与 .NET ReadAllLines 同口径', () => {
  assert.deepEqual(splitLines('a\n'), ['a']);
  assert.deepEqual(splitLines('\n'), ['']);
  assert.deepEqual(splitLines(''), []);
  assert.deepEqual(splitLines('a\r\nb\rc'), ['a', 'b', 'c']);
});

test('readLogicalLines: 行分类与 0 基行号', () => {
  const r = readLogicalLines('#DIM LOCAL 1\n@FUNC_MAIN\n$LBL_X\nPRINT A\n');
  assert.deepEqual(
    r.lines.map((l) => [l.kind, l.lineNo, l.content]),
    [
      ['sharp', 0, '#DIM LOCAL 1'],
      ['function-label', 1, '@FUNC_MAIN'],
      ['goto-label', 2, '$LBL_X'],
      ['code', 3, 'PRINT A'],
    ],
  );
});

test('readLogicalLines: 首行 BOM 只剥一次；空行不产逻辑行', () => {
  const r = readLogicalLines('\uFEFFPRINT A\n\n\nPRINT B');
  assert.deepEqual(
    r.lines.map((l) => l.content),
    ['PRINT A', 'PRINT B'],
  );
});

test('readLogicalLines: `;` 整行注释跳过，`;!;`/`;^;` 标记后的内容继续', () => {
  const r = readLogicalLines('; コメント\n;!;PRINT B\n;^;PRINT C\nPRINT A\n');
  assert.deepEqual(
    r.lines.map((l) => l.content),
    ['PRINT B', 'PRINT C', 'PRINT A'],
  );
});

test('readLogicalLines: `;#;` 只在 debugMode 时跳过', () => {
  assert.deepEqual(readLogicalLines(';#;PRINT D\n', { debugMode: false }).lines, []);
  assert.deepEqual(readLogicalLines(';#;PRINT D\n', { debugMode: true }).lines.map((l) => l.content), ['PRINT D']);
});

test('readLogicalLines: 全角空格按 allowFullSpace 决定算不算空白', () => {
  assert.deepEqual(readLogicalLines('\u3000PRINT A\n', { allowFullSpace: true }).lines.map((l) => l.content), [
    'PRINT A',
  ]);
  const strict = readLogicalLines('\u3000PRINT A\n', { allowFullSpace: false });
  assert.deepEqual(strict.lines.map((l) => l.content), ['\u3000PRINT A']);
  assert.equal(strict.lines[0]?.kind, 'code');
});

test('readLogicalLines: `{}` 行连续块合并、以空格分隔、行号取闭合行', () => {
  const r = readLogicalLines('PRINT X\n{\nA\n}\nB\n');
  assert.deepEqual(
    r.lines.map((l) => [l.lineNo, l.content]),
    [
      [0, 'PRINT X'],
      [3, 'A '],
      [4, 'B'],
    ],
  );
});

test('readLogicalLines: `{}` 块内全空白不产逻辑行', () => {
  const r = readLogicalLines('{\n; 注释\n}\nPRINT A\n');
  assert.deepEqual(r.lines.map((l) => l.content), ['PRINT A']);
  assert.equal(r.issues.length, 0);
});

test('readLogicalLines: 物理行跨度 physSpan（块 = { 行..} 行，非块首末相等）', () => {
  const r = readLogicalLines('{\nA\nB\n}\nC\n');
  assert.deepEqual(
    r.lines.map((l) => [l.lineNo, l.physSpan]),
    [
      [3, [0, 3]],
      [4, [4, 4]],
    ],
  );
  assert.equal(r.lines[0]?.content, 'A B ');
});

test('readLogicalLines: 行连续块的结构问题被收集而非中止（口径差异见模块头注释）', () => {
  const stray = readLogicalLines('}\nA\n');
  assert.equal(stray.issues[0]?.kind, 'stray-close-brace');
  assert.deepEqual(stray.lines.map((l) => l.content), ['A']);

  const dirtyOpen = readLogicalLines('{ PRINT A\n');
  assert.equal(dirtyOpen.issues[0]?.kind, 'dirty-open-brace');

  const unclosed = readLogicalLines('{\nA\nB\n');
  assert.equal(unclosed.issues[0]?.kind, 'unclosed-open-brace');
  assert.equal(unclosed.issues[0]?.lineNo, 0); // 记 { 所在行（上游记 EOF，此处更有用）
  assert.deepEqual(unclosed.lines, []);
  assert.deepEqual(unclosed.stats, {
    logical: 0,
    blankOrComment: 0,
    preprocessor: 0,
    disabled: 0,
    braceOpen: 0, // 坏块整块丢弃，不进 braceOpen
    braceInner: 0,
    discarded: 3, // { + A + B
  });

  const dirtyClose = readLogicalLines('{\nA\n} X\n');
  assert.equal(dirtyClose.issues[0]?.kind, 'dirty-close-brace');
  assert.deepEqual(dirtyClose.lines, []);
  assert.equal(dirtyClose.stats.discarded, 3); // { + A + 脏 } 行

  // 嵌套 { 只报一条问题；坏块（含嵌套行到独占 } 为止）整块丢弃，后续行照常解析。
  const nested = readLogicalLines('{\nA\n{\nB\n}\nPRINT C\n');
  assert.equal(nested.issues.length, 1);
  assert.equal(nested.issues[0]?.kind, 'nested-open-brace');
  assert.equal(nested.issues[0]?.lineNo, 2);
  assert.deepEqual(nested.lines.map((l) => l.content), ['PRINT C']);
  assert.equal(nested.stats.discarded, 5); // { + A + 嵌套 { + B + 闭合 }
});

test('readLogicalLines: 处置统计守恒——七桶之和等于物理行数（手算样例逐桶断言）', () => {
  const r = readLogicalLines('}\nA = 1\n[SKIPSTART]\nX\n[SKIPEND]\n{\nB\n}\nPRINT C\n;c\n\n');
  assert.deepEqual(r.stats, {
    logical: 3, // A = 1、{} 合并行（闭合行）、PRINT C
    blankOrComment: 2, // ;c 与末尾空行
    preprocessor: 2, // [SKIPSTART] [SKIPEND]
    disabled: 1, // X
    braceOpen: 1,
    braceInner: 1, // B
    discarded: 1, // 游离 }
  });
  assert.equal(r.totalPhysicalLines, 11);
  assert.equal(r.lines.length, r.stats.logical);
  assert.deepEqual(r.lines.map((l) => l.content), ['A = 1', 'B ', 'PRINT C']);
});

test('readLogicalLines: 处置统计不变量——确定性伪随机 fuzz 2 万次', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pool = [
    '{',
    '}',
    '} X',
    '{ Y',
    'A',
    ';c',
    '',
    '[SKIPSTART]',
    '[SKIPEND]',
    '[IF X]',
    '[ENDIF]',
    '[ELSE]',
    '\tB',
    '$L',
    '@F',
  ];
  const sum = (s: ErbLineStats): number =>
    s.logical + s.blankOrComment + s.preprocessor + s.disabled + s.braceOpen + s.braceInner + s.discarded;
  for (let n = 0; n < 20000; n++) {
    const len = 1 + Math.floor(rnd() * 8);
    const parts: string[] = [];
    for (let k = 0; k < len; k++) parts.push(pool[Math.floor(rnd() * pool.length)] ?? 'A');
    const input = parts.join('\n') + (rnd() < 0.3 ? '\n' : '');
    const r = readLogicalLines(input);
    assert.equal(sum(r.stats), r.totalPhysicalLines, `七桶之和 ≠ 物理行数: input=${JSON.stringify(input)}`);
    assert.equal(r.lines.length, r.stats.logical, `logical 桶 ≠ 行数: input=${JSON.stringify(input)}`);
    assert.ok(r.stats.discarded >= r.issues.length, `discarded 应 ≥ 问题数: input=${JSON.stringify(input)}`);
  }
});

test('readLogicalLines: `[IF 宏]` 宏表为空 ⇒ 分支整体跳过', () => {
  const r = readLogicalLines('[IF TEST]\nA = 1\n[ENDIF]\nB = 2\n');
  assert.deepEqual(r.lines.map((l) => l.content), ['B = 2']);
  assert.deepEqual(r.unbalanced, []);
});

test('readLogicalLines: `[IF 宏]` 宏已定义 ⇒ 分支进正文', () => {
  const r = readLogicalLines('[IF TEST]\nA = 1\n[ENDIF]\nB = 2\n', { macros: ['TEST'] });
  assert.deepEqual(r.lines.map((l) => l.content), ['A = 1', 'B = 2']);
});

test('宏名大写折叠按 Java 17 口径（新版 Unicode 才补的大写映射不折）', () => {
  // ƛ (U+019B) 在 JDK 17 保持原样，Node 会大写为 Ƛ (U+A7DC)：两者不能互相命中
  const matched = readLogicalLines('[IF ƛ]\nPRINT ƛ\n[ENDIF]\n', { macros: ['ƛ'] });
  assert.deepEqual(
    matched.lines.map((l) => l.content),
    ['PRINT ƛ'],
  );
  const crossed = readLogicalLines('[IF Ƛ]\nPRINT X\n[ENDIF]\n', { macros: ['ƛ'] });
  assert.deepEqual(crossed.lines, []);

  const issues: ErhIssue[] = [];
  const seen = new Map<string, string>();
  collectDefineMacros([{ lineNo: 1, content: '#DEFINE ƛ 1' }], new Map(), seen, issues, true);
  assert.deepEqual([...seen.keys()], ['ƛ']);
});

test('readLogicalLines: SKIPSTART 块跳过、SKIPEND 恢复', () => {
  const r = readLogicalLines('[SKIPSTART]\nA\n[SKIPEND]\nB\n');
  assert.deepEqual(r.lines.map((l) => l.content), ['B']);
});

test('readLogicalLines: SKIP 块里的散落 `[IF]` 会让 SKIPEND 配不上（上游同款行为，锁住防回归）', () => {
  const r = readLogicalLines('[SKIPSTART]\n[IF X]\n[SKIPEND]\nB\n');
  assert.deepEqual(r.lines.map((l) => l.content), []);
  assert.deepEqual(r.unbalanced, ['SKIPEND']);
});

test('readLogicalLines: 文件结束时未闭合的块记进 unbalanced', () => {
  assert.deepEqual(readLogicalLines('[SKIPSTART]\nA\n').unbalanced, ['SKIPEND']);
  assert.deepEqual(readLogicalLines('[IF X]\nA\n').unbalanced, ['ENDIF']);
});

test('readLogicalLines: IF_DEBUG 跳过、IF_NDEBUG 保留（release 引擎口径）', () => {
  assert.deepEqual(readLogicalLines('[IF_DEBUG]\nA = 1\n[ENDIF]\n').lines, []);
  assert.deepEqual(readLogicalLines('[IF_NDEBUG]\nA = 1\n[ENDIF]\n').lines.map((l) => l.content), ['A = 1']);
});

test('readLogicalLines: ELSE 取未命中分支', () => {
  const r = readLogicalLines('[IF X]\nA = 1\n[ELSE]\nB = 2\n[ENDIF]\n');
  assert.deepEqual(r.lines.map((l) => l.content), ['B = 2']);
});

test('readLogicalLines: 已命中的 IF 之后的 ELSEIF 不再进正文', () => {
  const r = readLogicalLines('[IF T]\nA = 1\n[ELSEIF T]\nC = 3\n[ENDIF]\n', { macros: ['T'] });
  assert.deepEqual(r.lines.map((l) => l.content), ['A = 1']);
});

test('readLogicalLines: `[[` 开头不是预处理行（改名引用照常成代码行）', () => {
  const r = readLogicalLines('CFLAG:[[sample_name]] = 1\n');
  assert.deepEqual(r.lines.map((l) => [l.kind, l.content]), [['code', 'CFLAG:[[sample_name]] = 1']]);
});

// ---------------- ERH `#DEFINE` 宏表预扫 ----------------

function scanMacros(text: string) {
  const lines = erhLogicalLines(text);
  const macros = new Map<string, string>();
  const issues: ErhIssue[] = [];
  const aborted = collectDefineMacros(lines, new Map(), macros, issues, true);
  return { macros, issues, aborted };
}

test('stripLeadingWs: 空白跳过、`;!;`/`;^;` 继续、其余 `;` 起整行废弃、全角空格不算空白', () => {
  assert.equal(stripLeadingWs('  X'), 'X');
  assert.equal(stripLeadingWs('\tX'), 'X');
  assert.equal(stripLeadingWs(';!;X'), 'X');
  assert.equal(stripLeadingWs(';^;X'), 'X');
  assert.equal(stripLeadingWs(';X'), '');
  assert.equal(stripLeadingWs('\u3000X'), '\u3000X');
  assert.equal(stripLeadingWs(''), '');
});

test('erhLogicalLines: `{}` 块合并、行号取闭合行、注释行整体消失', () => {
  const lines = erhLogicalLines('; 说明\n{\n#DEFINE BLK_A 1 +\n}\n#DEFINE B 2\n');
  assert.deepEqual(lines, [
    { lineNo: 4, content: '#DEFINE BLK_A 1 +' },
    { lineNo: 5, content: '#DEFINE B 2' },
  ]);
});

test('cutDefineComment: 引号内的 `;` 不当注释，顶层 `;` 起裁断', () => {
  assert.equal(cutDefineComment('1 + 2 ;尾注释'), '1 + 2');
  assert.equal(cutDefineComment('"a;b" ;c'), '"a;b"');
  assert.equal(cutDefineComment('plain'), 'plain');
});

test('collectDefineMacros: 简单/带引号/链式引用/后定义的宏', () => {
  const { macros, issues, aborted } = scanMacros(
    '#DEFINE M_INT 7\n#DEFINE M_STR "SUB_9"\n#DEFINE M_CHAIN M_INT2\n#DEFINE M_INT2 5\n',
  );
  assert.equal(aborted, false, `不该中止: ${JSON.stringify(issues)}`);
  assert.deepEqual(
    [...macros.entries()],
    [
      ['M_INT', '7'],
      ['M_STR', '"SUB_9"'],
      ['M_CHAIN', 'M_INT2'],
      ['M_INT2', '5'],
    ],
  );
});

test('collectDefineMacros: 顶层 `;` 注释裁断、空体存空串', () => {
  const { macros, aborted } = scanMacros('#DEFINE M_EXPR 1 + 2 ;尾注释\n#DEFINE M_EMPTY\n#DEFINE M_Q "a;b" ;c\n');
  assert.equal(aborted, false);
  assert.equal(macros.get('M_EXPR'), '1 + 2');
  assert.equal(macros.get('M_EMPTY'), '');
  assert.equal(macros.get('M_Q'), '"a;b"');
});

test('collectDefineMacros: 重名先到者胜，且是链级错误（后续行不再处理）', () => {
  const { macros, issues, aborted } = scanMacros('#DEFINE DUP 1\n#DEFINE DUP 2\n#DEFINE AFTER 3\n');
  assert.equal(aborted, true);
  assert.equal(macros.get('DUP'), '1');
  assert.equal(macros.has('AFTER'), false);
  assert.equal(issues.length, 1);
  assert.ok(issues[0]?.message.includes('先到者胜'));
});

test('collectDefineMacros: 参数化宏与缺宏名都是链级错误', () => {
  const p = scanMacros('#DEFINE MNAME(x) x\n#DEFINE OK 1\n');
  assert.equal(p.aborted, true);
  assert.ok(p.issues[0]?.message.includes('参数化'));
  assert.equal(p.macros.has('OK'), false);

  const dollar = scanMacros('#DEFINE $name 1\n');
  assert.equal(dollar.aborted, true);
  assert.ok(dollar.issues[0]?.message.includes('缺宏名'));

  assert.equal(scanMacros('#DEFINE\n').aborted, true);
});

test('collectDefineMacros: 注释行不中止装载；非 # 内容行中止', () => {
  const ok = scanMacros('; 说明行\n#DEFINE A 1\n');
  assert.equal(ok.aborted, false);
  assert.equal(ok.macros.get('A'), '1');

  const bad = scanMacros('#DEFINE A 1\nA = 2\n');
  assert.equal(bad.aborted, true);
  assert.ok(bad.issues[0]?.message.includes('非 # 起头行'));
});

test('collectDefineMacros: 其余 # 指令不归宏表管', () => {
  const { macros, aborted } = scanMacros('#DIM LOCAL 1\n#DEFINE A 1\n');
  assert.equal(aborted, false);
  assert.deepEqual([...macros.entries()], [['A', '1']]);
});

test('collectErhMacros: 多文件先到者胜，重名即停并留痕', () => {
  const table = collectErhMacros([
    { path: 'a.erh', text: '#DEFINE A 1\n#DEFINE B 2\n' },
    { path: 'b.erh', text: '#DEFINE C 3\n#DEFINE A 9\n' },
  ]);
  assert.equal(table.files, 2);
  assert.equal(table.abortedAt, 'b.erh');
  assert.deepEqual([...table.macros.entries()], [
    ['A', '1'],
    ['B', '2'],
    ['C', '3'],
  ]);
  assert.ok(table.issues.some((i) => i.message.includes('重名')));
});

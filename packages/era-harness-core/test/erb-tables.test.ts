import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_COUNT,
  DIALECT_FUNCTION_COUNT,
  findBuiltinArity,
  isAritySuppressed,
  KOTERA_BUILTIN_COUNT,
} from '../src/erb/builtins.js';
import { ARITY_SUPPRESS } from '../src/erb/tables/arity-suppress.js';
import {
  ERA_CORE_SNAKE_DIRECTIVE_NAMES,
  ERA_CORE_SNAKE_FUNCTION_ROWS,
  ERA_CORE_SNAKE_KEYS,
} from '../src/erb/tables/era-core-snake.generated.js';
import { BUILTIN_ROWS } from '../src/erb/tables/builtins.generated.js';
import {
  FUNCODE_BYNAME_COUNT,
  FUNCODE_CODE_COUNT,
  FUNCODE_FUNC_COUNT,
  FUNCODE_METHOD_COUNT,
  FUNCODE_VAR_COUNT,
  getBuiltinVariable,
} from '../src/erb/funcodes.js';
import {
  DIALECT_DIRECTIVE_COUNT,
  isOpcodeName,
  OPCODE_ALIAS_COUNT,
  OPCODE_COUNT,
} from '../src/erb/opcodes.js';
import { REFERENCE_ENTRIES } from '../src/reference/index.js';
import { findReference, formatReferenceEntry } from '../src/reference/query.js';
import type { ReferenceEntry } from '../src/reference/types.js';

// ── 词表规模与键唯一性（主词表与 Kotera@38306072 的 tools/erbcc-rs/tests/data 对表；
//    snake 方言差集与 LaoBro/era-core@38a0ec9 的 docs/reference/dialect-keys.md 对表）──

test('词表规模：builtins 332+45 / opcodes 250+别名 315+方言指令 12 / funcodes 317+315+332+332+161', () => {
  assert.equal(KOTERA_BUILTIN_COUNT, 332);
  assert.equal(DIALECT_FUNCTION_COUNT, 45);
  assert.equal(BUILTIN_COUNT, 377);
  assert.equal(OPCODE_COUNT, 250);
  assert.equal(OPCODE_ALIAS_COUNT, 315);
  assert.equal(DIALECT_DIRECTIVE_COUNT, 12);
  assert.equal(FUNCODE_CODE_COUNT, 317);
  assert.equal(FUNCODE_BYNAME_COUNT, 315);
  assert.equal(FUNCODE_FUNC_COUNT, 332);
  assert.equal(FUNCODE_METHOD_COUNT, 332);
  assert.equal(FUNCODE_VAR_COUNT, 161);
});

test('方言差集与主词表不相交（era-core 只补主词表缺的函数/指令）', () => {
  const overlapFunctions = Object.keys(ERA_CORE_SNAKE_FUNCTION_ROWS).filter(
    (name) => name in BUILTIN_ROWS,
  );
  assert.deepEqual(overlapFunctions, []);
  assert.equal(ERA_CORE_SNAKE_DIRECTIVE_NAMES.length, DIALECT_DIRECTIVE_COUNT);
});

// ── 方言覆盖率快照（KB 08 #332：钉 era-core@38a0ec9 的 106 个 snake 方言键）──

test('方言覆盖率快照：era-core snake 106 键全部进本库词表（85 函数 + 21 指令）', () => {
  assert.equal(ERA_CORE_SNAKE_KEYS.length, 106);
  const functions = ERA_CORE_SNAKE_KEYS.filter(([, kind]) => kind === 'function');
  const directives = ERA_CORE_SNAKE_KEYS.filter(([, kind]) => kind === 'directive');
  assert.equal(functions.length, 85);
  assert.equal(directives.length, 21);

  const missingFunctions = functions
    .filter(([name]) => findBuiltinArity(name) === undefined)
    .map(([name]) => name);
  assert.deepEqual(missingFunctions, [], '每个 snake 方言函数都要能查到参数个数');
  const missingDirectives = directives
    .filter(([name]) => !isOpcodeName(name))
    .map(([name]) => name);
  assert.deepEqual(missingDirectives, [], '每个 snake 方言指令都要被 isOpcodeName 认得');
});

test('方言函数参数个数抽样（与 era-core 源码的 argumentTypeArrayEx 一致）', () => {
  assert.deepEqual(findBuiltinArity('SIN'), { minArgs: 1, maxArgs: 1, variadic: '-' });
  assert.deepEqual(findBuiltinArity('ARGLEN'), { minArgs: 0, maxArgs: 0, variadic: '-' });
  assert.deepEqual(findBuiltinArity('BITSET'), { minArgs: 2, maxArgs: 4, variadic: '-' });
  assert.deepEqual(findBuiltinArity('DT_CELL_GETF'), { minArgs: 3, maxArgs: 4, variadic: '-' });
  assert.deepEqual(findBuiltinArity('MAP_VALUES'), { minArgs: 1, maxArgs: 3, variadic: '-' });
  assert.deepEqual(findBuiltinArity('MATCHALL'), { minArgs: 2, maxArgs: 5, variadic: '-' });
  assert.deepEqual(findBuiltinArity('MATCHALLEX'), { minArgs: 2, maxArgs: 5, variadic: '-' });
  assert.deepEqual(findBuiltinArity('GETMETHF'), { minArgs: 1, maxArgs: -1, variadic: '-' });
  assert.deepEqual(findBuiltinArity('TOSTRF'), { minArgs: 1, maxArgs: 2, variadic: '-' });
  // 方言指令并入语句名表
  assert.equal(isOpcodeName('CALLSTR'), true);
  assert.equal(isOpcodeName('NOT_A_DIRECTIVE_ZZZ'), false);
  assert.equal(isOpcodeName('SETIMAGELAYER'), true);
  assert.equal(isOpcodeName('STRICT_FONT_FALLBACK'), true);
});

test('findBuiltinArity: 大小写不敏感；定长与变长样例与上游一致', () => {
  assert.deepEqual(findBuiltinArity('ABS'), { minArgs: 1, maxArgs: 1, variadic: '-' });
  assert.deepEqual(findBuiltinArity('abs'), { minArgs: 1, maxArgs: 1, variadic: '-' });
  assert.deepEqual(findBuiltinArity('ALLSAMES'), { minArgs: 2, maxArgs: -1, variadic: '-' });
  assert.equal(findBuiltinArity('NOT_A_BUILTIN_ZZZ'), undefined);
});

test('isOpcodeName: 语句名与别名命中；内建函数名不是语句名', () => {
  assert.equal(isOpcodeName('SET'), true);
  assert.equal(isOpcodeName('set'), true);
  assert.equal(isOpcodeName('ABS'), false, 'ABS 是内建函数，不在语句表');
  assert.equal(isOpcodeName('NOT_AN_OPCODE_ZZZ'), false);
});

test('getBuiltinVariable: 按名字查内建变量（样例行 var A A INT 1 0 0）', () => {
  const v = getBuiltinVariable('A');
  assert.ok(v);
  assert.equal(v?.name, 'A');
  assert.equal(v?.ty, 'INT');
  assert.equal(v?.dimension, 1);
  assert.equal(v?.charData, 0);
  assert.equal(getBuiltinVariable('NOT_A_VAR_ZZZ'), undefined);
});

test('isAritySuppress: 名单外的名字不抑制', () => {
  assert.equal(isAritySuppressed('ABS'), false);
});

test('isAritySuppress: 名单内每个名字在手册输出里都不出参数行（结构性，随名单增长自动覆盖）', () => {
  for (const name of ARITY_SUPPRESS) {
    assert.ok(
      findBuiltinArity(name) !== undefined,
      `抑制名单里的 ${name} 应是内建函数词表里的名字（名单只用来压制词表行）`,
    );
    assert.equal(isAritySuppressed(name), true);
    const text = formatReferenceEntry(syntheticEntry([name]));
    assert.ok(!text.includes('参数个数'), `${name} 在抑制名单里，不应输出参数行: ${text}`);
  }
});

// ── formatReferenceEntry 的参数个数行（唯一的生产行为增量）────────────────────

function syntheticEntry(names: string[]): ReferenceEntry {
  return {
    id: names[0] ?? 'TEST',
    title: '测试条目',
    names,
    signatures: [],
    summary: '',
    body: '正文',
    sourcePath: 'docs/Reference/TEST.zh.md',
    localOnly: true,
  };
}

test('formatReferenceEntry: 命中内建函数表的名字补「参数个数」行', () => {
  const text = formatReferenceEntry(syntheticEntry(['ABS']));
  assert.ok(text.includes('参数个数（引擎词表）：ABS：1 个'), text);
});

test('formatReferenceEntry: 变长与无上限的名字带标记', () => {
  const text = formatReferenceEntry(syntheticEntry(['ALLSAMES']));
  assert.ok(text.includes('ALLSAMES：2–无上限 个'), text);
});

test('formatReferenceEntry: 不命中词表的名字不加行（语句名/虚构名）', () => {
  assert.ok(!formatReferenceEntry(syntheticEntry(['SETCOLOR'])).includes('参数个数'));
  assert.ok(!formatReferenceEntry(syntheticEntry(['ZZZ_NOT_REAL'])).includes('参数个数'));
  assert.ok(!formatReferenceEntry(syntheticEntry(['#LOCALSIZE'])).includes('参数个数'));
});

// ── 参数行只认签名名（names 里的交叉引用别名不查表）──────────────────────────

/** 带签名表的合成条目：签名名只给 signatureNames，names 可以混入任意别名 */
function syntheticSignedEntry(names: string[], signatureNames: string[]): ReferenceEntry {
  return {
    ...syntheticEntry(names),
    signatures: signatureNames.map((name) => ({
      name,
      params: '`int`',
      returns: '无',
      engines: ['emuera'],
      overloads: [],
    })),
  };
}

/** 抽出排版结果里的参数个数行（没有则 undefined） */
function arityLine(text: string): string | undefined {
  return text.split('\n').find((l) => l.startsWith('参数个数'));
}

test('formatReferenceEntry: 有签名时参数行只取签名名，交叉引用别名不查表', () => {
  const entry = syntheticSignedEntry(['GDASHSTYLE', 'GDRAWLINE'], ['GDASHSTYLE']);
  const line = arityLine(formatReferenceEntry(entry));
  assert.ok(line?.includes('GDASHSTYLE：3 个'), `应只印 GDASHSTYLE 的参数个数: ${line ?? '缺行'}`);
  assert.ok(!line?.includes('GDRAWLINE'), `别名 GDRAWLINE 不该出现在参数行: ${line ?? '缺行'}`);
});

test('formatReferenceEntry: 签名名重复出现时参数行只报一次', () => {
  const entry = syntheticSignedEntry(['ABS'], ['ABS', 'ABS']);
  assert.equal(arityLine(formatReferenceEntry(entry)), '参数个数（引擎词表）：ABS：1 个');
});

test('formatReferenceEntry: 有签名但签名名全不命中词表 ⇒ 不加行', () => {
  const entry = syntheticSignedEntry(['SAVEDATA', 'GETTIME'], ['SAVEDATA']);
  assert.equal(arityLine(formatReferenceEntry(entry)), undefined);
});

test('formatReferenceEntry: 真实数据——SAVEDATA/GETSECOND 页不再带 GETTIME 的参数行', () => {
  const savedata = findReference(REFERENCE_ENTRIES, 'SAVEDATA');
  assert.ok(savedata, 'SAVEDATA 应能查到条目');
  assert.equal(
    arityLine(formatReferenceEntry(savedata.entry)),
    undefined,
    'SAVEDATA 是语句（签名名不命中函数词表），不应有参数行',
  );

  const getsecond = findReference(REFERENCE_ENTRIES, 'GETSECOND');
  assert.ok(getsecond, 'GETSECOND 应能查到条目');
  const line = arityLine(formatReferenceEntry(getsecond.entry));
  assert.ok(line?.startsWith('参数个数（引擎词表）：GETSECOND：0 个'), line ?? '缺参数行');
});

test('formatReferenceEntry: 真实数据——GDASHSTYLE 页不再带 GDRAWLINE 的参数行', () => {
  const hit = findReference(REFERENCE_ENTRIES, 'GDASHSTYLE');
  assert.ok(hit, 'GDASHSTYLE 应能查到条目');
  const line = arityLine(formatReferenceEntry(hit.entry));
  assert.ok(line?.includes('GDASHSTYLE：3 个'), line ?? '缺参数行');
  assert.ok(!line?.includes('GDRAWLINE'), `别名 GDRAWLINE 不该出现在参数行: ${line ?? '缺行'}`);
});

test('formatReferenceEntry: 真实数据——era-core 方言函数入表后也出参数行（#332）', () => {
  // #331 修复后 SIN 能在 MATH_EXTENSION 页查到；#332 补入方言词表后应带参数行
  const sin = findReference(REFERENCE_ENTRIES, 'SIN');
  assert.ok(sin, 'SIN 应能查到手册条目');
  const line = arityLine(formatReferenceEntry(sin.entry));
  assert.ok(line?.includes('SIN：1 个'), line ?? '缺参数行');

  const bitset = syntheticEntry(['BITSET']);
  assert.ok(formatReferenceEntry(bitset).includes('BITSET：2–4 个'));
});

test('formatReferenceEntry: 全量条目——有签名条目的参数行名字都来自签名表（结构性）', () => {
  let checked = 0;
  for (const entry of REFERENCE_ENTRIES) {
    if (entry.signatures.length === 0) continue;
    const line = arityLine(formatReferenceEntry(entry));
    if (line === undefined) continue;
    const sigNames = new Set(entry.signatures.map((s) => s.name.trim().toUpperCase()));
    const body = line.replace(/^参数个数（引擎词表）：/, '');
    for (const part of body.split('；')) {
      const name = (part.split('：')[0] ?? '').trim().toUpperCase();
      assert.ok(sigNames.has(name), `${entry.id} 的参数行出现 ${name}，不在其签名表里`);
      checked += 1;
    }
  }
  assert.ok(checked >= 100, `参数行名字抽查 ${checked} 个应 ≥ 100`);
});

test('formatReferenceEntry: 参数行与上一段之间有空行', () => {
  const text = formatReferenceEntry(syntheticSignedEntry(['ABS'], ['ABS']));
  assert.ok(text.includes('\n\n参数个数（引擎词表）'), text);
});

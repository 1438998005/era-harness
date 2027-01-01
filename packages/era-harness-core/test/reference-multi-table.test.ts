import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReferencePage } from '../src/reference/parse.js';
import { findReference } from '../src/reference/query.js';
import { REFERENCE_ENTRIES } from '../src/reference/data/index.js';

test('parseReferencePage: 一页多张签名表全部解析，且都从正文剔除（#331）', () => {
  const entry = parseReferencePage(
    'MULTI',
    [
      '# 数学扩展',
      '',
      '| 函数名 | 参数 | 返回值 |',
      '| :--- | :--- | :--- |',
      '| [`ALPHA`](./ALPHA.zh.md) | `int` | `int` |',
      '',
      '第一段说明。',
      '',
      '| 函数名 | 参数 | 返回值 |',
      '| :--- | :--- | :--- |',
      '| [`BETA`](./BETA.zh.md) | `int` | `int` |',
      '|  | `int`, `int` | `int` |',
      '',
      '| 函数名 | 参数 | 返回值 |',
      '| :--- | :--- | :--- |',
      '| [`GAMMA`](./GAMMA.zh.md) | 无 | 无 |',
      '',
      '第二段说明。',
    ].join('\n'),
  );

  assert.deepEqual(
    entry.signatures.map((signature) => signature.name),
    ['ALPHA', 'BETA', 'GAMMA'],
  );
  // 同一张表内的重载续行仍挂到上一条
  assert.deepEqual(entry.signatures[1]!.overloads, ['`int`, `int`']);
  // 三张表都不留在正文里，表间说明保留
  assert.ok(!entry.body.includes('| 函数名 |'));
  assert.ok(!entry.body.includes('ALPHA'));
  assert.ok(!entry.body.includes('GAMMA'));
  assert.ok(entry.body.includes('第一段说明。'));
  assert.ok(entry.body.includes('第二段说明。'));
  for (const name of ['ALPHA', 'BETA', 'GAMMA']) {
    assert.ok(entry.names.includes(name), `${name} 应进 names`);
  }
});

test('parseReferencePage: 两张签名表紧贴（无空行）时第二张按新表解析，不污染重载', () => {
  const entry = parseReferencePage(
    'ADJACENT',
    [
      '# 相邻表',
      '',
      '| 函数名 | 参数 | 返回值 |',
      '| :--- | :--- | :--- |',
      '| [`ALPHA`](./ALPHA.zh.md) | `int` | `int` |',
      '| [`BETA`](./BETA.zh.md) | `string` | `string` |',
      '| 函数名 | 参数 | 返回值 |',
      '| :--- | :--- | :--- |',
      '| [`GAMMA`](./GAMMA.zh.md) | 无 | 无 |',
      '',
      '正文。',
    ].join('\n'),
  );

  assert.deepEqual(
    entry.signatures.map((signature) => signature.name),
    ['ALPHA', 'BETA', 'GAMMA'],
  );
  for (const signature of entry.signatures) {
    assert.deepEqual(signature.overloads, [], `${signature.name} 不该带上被误挂的重载`);
  }
  assert.ok(!entry.body.includes('GAMMA'));
  assert.ok(entry.body.includes('正文。'));
});

test('内置数据: 一页多张签名表的名字都能查到（MATH_EXTENSION / STRFORM，#331）', () => {
  for (const name of [
    'CBRT',
    'LOG',
    'LOG10',
    'EXPOMENT',
    'SIN',
    'COS',
    'TAN',
    'ASIN',
    'ACOS',
    'ATAN',
    'FLOOR',
    'CEIL',
    'ROUND',
  ]) {
    const hit = findReference(REFERENCE_ENTRIES, name);
    assert.ok(hit, `${name} 应能查到`);
    assert.equal(hit!.entry.id, 'MATH_EXTENSION', `${name} 应归 MATH_EXTENSION`);
  }
  const math = findReference(REFERENCE_ENTRIES, 'SIN')!.entry;
  assert.equal(math.signatures.length, 13);
  assert.ok(!math.body.includes('| 函数名 |'), 'MATH_EXTENSION 的三张签名表都应从正文剔除');

  // STRFORM 页第二张表（STRFORMCHECK）也要被解析并剔除
  const strformCheck = findReference(REFERENCE_ENTRIES, 'STRFORMCHECK');
  assert.ok(strformCheck, 'STRFORMCHECK 应能查到');
  assert.equal(strformCheck!.entry.id, 'STRFORM');
  assert.deepEqual(
    strformCheck!.entry.signatures.map((signature) => signature.name),
    ['STRFORM', 'STRFORMCHECK'],
  );
  assert.ok(!strformCheck!.entry.body.includes('| 函数名 |'));
});

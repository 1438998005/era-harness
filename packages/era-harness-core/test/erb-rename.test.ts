import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRename, mapRenamedOffsetToOriginal, parseRenameCsv } from '../src/erb/rename.js';

// —— 全部为程序化合成的脱敏 fixture，不含任何游戏文本 ——

test('parseRenameCsv: 第 2 列 = 原名（查表键），第 1 列 = 置换名', () => {
  const map = parseRenameCsv('NEWTALK,KEY_OLD\n');
  assert.equal(map.size, 1);
  assert.equal(map.get('KEY_OLD'), 'NEWTALK');
});

test('parseRenameCsv: BOM、`;` 注释与空行跳过；CR/LF 都能切分', () => {
  const map = parseRenameCsv('\uFEFF; 说明\nV1,K1\r\n\r\nV2,K2\rV3,K3');
  assert.equal(map.size, 3);
  assert.equal(map.get('K1'), 'V1');
  assert.equal(map.get('K2'), 'V2');
  assert.equal(map.get('K3'), 'V3');
});

test('parseRenameCsv: 恰好两列才登记（三列以上的行整行忽略）', () => {
  const map = parseRenameCsv('A,B,C\nD,E\n');
  assert.deepEqual([...map.entries()], [['E', 'D']]);
});

test('parseRenameCsv: 重复键后值覆盖、保留首现位置', () => {
  const map = parseRenameCsv('V1,K\nV2,K\nV3,J\n');
  assert.deepEqual([...map.entries()], [
    ['K', 'V2'],
    ['J', 'V3'],
  ]);
});

test('parseRenameCsv: 两列各自 trim；列数不足两列的行忽略', () => {
  const map = parseRenameCsv('  V  ,  K  \nONLYONE\n');
  assert.deepEqual([...map.entries()], [['K', 'V']]);
});

test('applyRename: `[[原名]]` 替换并记录坐标（偏移为 UTF-16 码元）', () => {
  const table = parseRenameCsv('88,OLD\n');
  const r = applyRename('CFLAG:[[OLD]] = 1', table);
  assert.equal(r.text, 'CFLAG:88 = 1');
  assert.deepEqual(r.spans, [{ newPos: 6, oldPos: 6, newLen: 2, oldLen: 7 }]);
});

test('applyRename: 一行多处替换', () => {
  const table = parseRenameCsv('88,A_OLD\n89,B_OLD\n');
  const r = applyRename('CFLAG:[[B_OLD]] + CFLAG:[[A_OLD]]', table);
  assert.equal(r.text, 'CFLAG:89 + CFLAG:88');
  assert.equal(r.spans.length, 2);
  assert.deepEqual(r.spans[0], { newPos: 6, oldPos: 6, newLen: 2, oldLen: 9 });
  assert.deepEqual(r.spans[1], { newPos: 17, oldPos: 24, newLen: 2, oldLen: 9 });
});

test('applyRename: 查不到的 `[[…]]` 原样保留', () => {
  const table = parseRenameCsv('88,OLD\n');
  const r = applyRename('CFLAG:[[UNKNOWN]] = 1', table);
  assert.equal(r.text, 'CFLAG:[[UNKNOWN]] = 1');
  assert.deepEqual(r.spans, []);
});

test('applyRename: 表为空或行内没有 `[[` 时原串返回', () => {
  const empty = applyRename('CFLAG:[[OLD]] = 1', new Map());
  assert.equal(empty.text, 'CFLAG:[[OLD]] = 1');
  const table = parseRenameCsv('88,OLD\n');
  const plain = applyRename('PRINT 1', table);
  assert.equal(plain.text, 'PRINT 1');
});

test('mapRenamedOffsetToOriginal: 替换内的偏移映到替换起点，之后的偏移按差值平移', () => {
  // 原文: C0F1L2A3G4:5[6[7O8L9D10]11]12空13=14空15 1 16（17 码元）
  // 新文: C0F1L2A3G4:5 86 87空8=9空10 1（11 码元）
  const table = parseRenameCsv('88,OLD\n');
  const { spans } = applyRename('CFLAG:[[OLD]] = 1', table);
  assert.deepEqual(spans, [{ newPos: 6, oldPos: 6, newLen: 2, oldLen: 7 }]);

  // 替换之后的偏移（指向 = 号）：新文 9 → 原文 14
  assert.equal(mapRenamedOffsetToOriginal(spans, 9), 14);
  // 替换之后的偏移（= 号后面）：新文 10 → 原文 15
  assert.equal(mapRenamedOffsetToOriginal(spans, 10), 15);
  // 落在替换内部的偏移映到替换起点（原文 `[[` 的位置）
  assert.equal(mapRenamedOffsetToOriginal(spans, 7), 6);
  // 替换之前的偏移不动
  assert.equal(mapRenamedOffsetToOriginal(spans, 3), 3);
  // 0 安全；超界不夹取（与上游一致，只夹到 ≥0）
  assert.equal(mapRenamedOffsetToOriginal(spans, 0), 0);
  assert.equal(mapRenamedOffsetToOriginal(spans, 99), 104);
});

test('mapRenamedOffsetToOriginal: 空坐标表直接原样返回', () => {
  assert.equal(mapRenamedOffsetToOriginal([], 12), 12);
});

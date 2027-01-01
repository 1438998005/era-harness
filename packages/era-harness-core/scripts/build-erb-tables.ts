#!/usr/bin/env node
/**
 * 生成 ERB 词表 TS 常量 —— 数据源：Kotera（MIT）`tools/erbcc-rs/tests/data/*.tsv`。
 *
 * 用法：npm run build:erb-tables -- <包含 builtins.tsv / funcodes.tsv / opcodes.tsv 的目录>
 * 上游仓库与提交写死在下方 SOURCE 常量；换上游版本时同步改这里并重跑。
 * 早前取自 emuera-lsp `crates/erbcc-lang/tests/data/*.tsv`（两者逐行相同，Kotera 为单源且更新更快）。
 *
 * 口径：
 * - builtins.tsv：tab 分隔，8 列（name ret minArgs maxArgs omitStart variadic placeholder needsExprArgs）；
 *   只覆盖内建**函数**；语句名在 opcodes.tsv。
 * - funcodes.tsv：空格分隔，行类型 code/byname/func/method/var。
 * - opcodes.tsv：`# section:` 分节（opcode / alias / kind），节内 tab 分隔。
 * - 生成物按行组分片（每片 < 20KB）；查询入口在 `src/erb/{builtins,opcodes,funcodes}.ts`，
 *   插件侧只应从 `builtins.js` 引（esbuild 才只会把这张表打进插件包）。
 */
import fs from 'node:fs';
import path from 'node:path';

const SOURCE_REPO = 'Poboking/Kotera';
const SOURCE_COMMIT = '38306072da7c4c68be60587ec73444dd90ac4b34';
const SOURCE_LICENSE = 'MIT';

const inputDir = process.argv[2];
if (!inputDir) {
  console.error('用法: npm run build:erb-tables -- <包含三张 .tsv 的目录>');
  process.exit(1);
}
const readLines = (name: string, sep: '\t' | ' '): string[][] => {
  const text = fs.readFileSync(path.join(inputDir, name), 'utf8');
  const rows: string[][] = [];
  for (const line of text.split('\n')) {
    if (line.length === 0 || line.startsWith('#')) continue;
    rows.push(line.split(sep).filter((f) => f !== ''));
  }
  return rows;
};

const outDir = path.resolve(import.meta.dirname, '../src/erb/tables');
fs.mkdirSync(outDir, { recursive: true });

const header = (what: string) =>
  [
    `// 生成文件（npm run build:erb-tables）——勿手改。`,
    `// 来源: ${SOURCE_REPO}@${SOURCE_COMMIT.slice(0, 7)}（${SOURCE_LICENSE}），${what}。`,
    `// 完整提交号 ${SOURCE_COMMIT}；口径与许可登记见包根 NOTICE-emuera-lsp-port.md。`,
    '',
  ].join('\n');

const num = (s: string): number => {
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`非数字字段: ${s}`);
  return v;
};
const bit = (s: string): 0 | 1 => {
  if (s !== '0' && s !== '1') throw new Error(`非 0/1 字段: ${s}`);
  return s === '1' ? 1 : 0;
};
const lit = (s: string): string => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const quoteKey = (s: string): string => lit(s);

// —— builtins.tsv（tab，8 列）——
const builtins = readLines('builtins.tsv', '\t');
if (builtins.length === 0) throw new Error('builtins.tsv 为空');
for (const row of builtins) {
  if (row.length !== 8) throw new Error(`builtins 行列数不是 8: ${row.join('|')}`);
}
{
  const seen = new Set<string>();
  for (const row of builtins) {
    const key = row[0]!.toUpperCase();
    if (seen.has(key)) throw new Error(`builtins 重名: ${key}`);
    seen.add(key);
  }
  const body = builtins
    .map(
      (r) =>
        `  ${quoteKey(r[0]!)}: [${lit(r[1]!)}, ${num(r[2]!)}, ${num(r[3]!)}, ${num(r[4]!)}, ${lit(r[5]!)}, ${bit(r[6]!)}, ${bit(r[7]!)}],`,
    )
    .join('\n');
  const content =
    header('内建函数语义表（builtins.tsv，只覆盖函数；语句名见 opcodes）') +
    `export type BuiltinRow = readonly [ret: string, minArgs: number, maxArgs: number, omitStart: number, variadic: string, placeholder: 0 | 1, needsExprArgs: 0 | 1];\n\n` +
    `export const BUILTIN_ROWS: Record<string, BuiltinRow> = {\n${body}\n};\n`;
  fs.writeFileSync(path.join(outDir, 'builtins.generated.ts'), content);
}

// —— opcodes.tsv（# section 分节，节内 tab）——
let opcodeCount = 0;
let aliasCount = 0;
{
  const text = fs.readFileSync(path.join(inputDir, 'opcodes.tsv'), 'utf8');
  let section = '';
  const opcodes: Array<[string, string]> = [];
  const aliases: string[] = [];
  let kindRows = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('# section:')) {
      section = line.slice('# section:'.length).trim().split(/\s+/)[0] ?? '';
      continue;
    }
    if (line.length === 0 || line.startsWith('#')) continue;
    const parts = line.split('\t').filter((f) => f !== '');
    if (section === 'opcode') {
      if (parts.length !== 4) throw new Error(`opcode 行列数不是 4: ${line}`);
      opcodes.push([parts[2]!, parts[3]!]);
    } else if (section === 'alias') {
      if (parts.length !== 5) throw new Error(`alias 行列数不是 5: ${line}`);
      aliases.push(parts[1]!);
    } else if (section === 'kind') {
      kindRows += 1;
    }
  }
  const content =
    header('指令/语句表（opcodes.tsv：opcode 节 = ISA 编号名，alias 节 = 语句别名）') +
    `export const OPCODE_ROWS: ReadonlyArray<readonly [name: string, cls: string]> = [\n${opcodes
      .map(([n, c]) => `  [${lit(n)}, ${lit(c)}],`)
      .join('\n')}\n];\n\n` +
    `export const OPCODE_ALIAS_NAMES: readonly string[] = [\n${aliases.map((a) => `  ${lit(a)},`).join('\n')}\n];\n`;
  fs.writeFileSync(path.join(outDir, 'opcodes.generated.ts'), content);
  opcodeCount = opcodes.length;
  aliasCount = aliases.length;
  if (kindRows !== 9) console.warn(`warn: opcodes kind 节 ${kindRows} 行（预期 9，仅提示不改行为）`);
}

// —— funcodes.tsv（空格分隔，行类型 code/byname/func/method/var）——
const funcodes = readLines('funcodes.tsv', ' ');
const byKind = new Map<string, string[][]>();
for (const row of funcodes) {
  const kind = row[0]!;
  if (!byKind.has(kind)) byKind.set(kind, []);
  byKind.get(kind)!.push(row);
}
const rowsOf = (kind: string, cols: number, what: string): string[][] => {
  const rows = byKind.get(kind) ?? [];
  if (rows.length === 0) throw new Error(`funcodes.tsv 缺 ${kind} 节`);
  for (const row of rows) {
    if (row.length !== cols) throw new Error(`${what} 行列数不是 ${cols}: ${row.join('|')}`);
  }
  return rows;
};

{
  // 分片 1：code（ISA 编号表，317 行）
  const code = rowsOf('code', 6, 'code');
  const content =
    header('函数码表（funcodes.tsv：code 节 = ISA 编号 + 名字 + 返回型 + 参数数 + 类别）') +
    `export const CODE_ROWS: ReadonlyArray<readonly [idx: string, name: string, ret: string, argCount: string, cls: string]> = [\n${code
      .map((r) => `  [${lit(r[1]!)}, ${lit(r[2]!)}, ${lit(r[3]!)}, ${lit(r[4]!)}, ${lit(r[5]!)}],`)
      .join('\n')}\n];\n`;
  fs.writeFileSync(path.join(outDir, 'funcodes-code.generated.ts'), content);
}
{
  // 分片 2：byname（语句别名 → ISA 编号名）
  const byname = rowsOf('byname', 3, 'byname');
  const content =
    header('语句别名归属表（funcodes.tsv：byname 节 = 别名 → 规范名）') +
    `export const BYNAME_ROWS: ReadonlyArray<readonly [name: string, canonical: string]> = [\n${byname
      .map((r) => `  [${lit(r[1]!)}, ${lit(r[2]!)}],`)
      .join('\n')}\n];\n`;
  fs.writeFileSync(path.join(outDir, 'funcodes-byname.generated.ts'), content);
}
{
  // 分片 2：func + method
  const func = rowsOf('func', 4, 'func');
  const method = rowsOf('method', 2, 'method');
  const content =
    header('函数表（funcodes.tsv：func 节 = 内建函数，method 节 = 成员方法名）') +
    `export const FUNC_ROWS: ReadonlyArray<readonly [name: string, ret: string, flag: string]> = [\n${func
      .map((r) => `  [${lit(r[1]!)}, ${lit(r[2]!)}, ${lit(r[3]!)}],`)
      .join('\n')}\n];\n\n` +
    `export const METHOD_NAMES: readonly string[] = [\n${method.map((r) => `  ${lit(r[1]!)},`).join('\n')}\n];\n`;
  fs.writeFileSync(path.join(outDir, 'funcodes-func.generated.ts'), content);
}
{
  // 分片 3：var（内建变量）
  const vars = rowsOf('var', 7, 'var');
  const content =
    header('内建变量表（funcodes.tsv：var 节 = key/name/ty/dimension/charData/konst）') +
    `export const VAR_ROWS: ReadonlyArray<readonly [key: string, name: string, ty: string, dimension: string, charData: string, konst: string]> = [\n${vars
      .map((r) => `  [${lit(r[1]!)}, ${lit(r[2]!)}, ${lit(r[3]!)}, ${lit(r[4]!)}, ${lit(r[5]!)}, ${lit(r[6]!)}],`)
      .join('\n')}\n];\n`;
  fs.writeFileSync(path.join(outDir, 'funcodes-var.generated.ts'), content);
}

console.log(
  `生成完成：builtins ${builtins.length} 条；opcodes ${opcodeCount} 条 + 别名 ${aliasCount} 条；funcodes ${funcodes.length} 行`,
);

#!/usr/bin/env node
/**
 * 生成 era-core snake 方言差集表 —— 数据源：LaoBro/era-core（Emuera 式宽松许可）。
 *
 * 用法：npm run build:era-core-dialect -- <era-core 检出根目录>
 * 上游仓库与提交写死在下方常量；换上游版本时同步改这里并重跑。
 *
 * 口径（KB 08 #332）：
 * - `docs/reference/dialect-keys.md` 的 `snake` 方言键（106 键 = 85 函数 + 21 指令）是键清单真值；
 * - 与主词表（Kotera：builtins/opcodes）做差集，只输出主词表未覆盖的函数/指令；
 * - 函数参数个数：`Creator.Registry.cs` 把名字映射到处理体类，类构造函数里的
 *   `argumentTypeArrayEx`（`ArgTypeList` 列表）给出规则：每条规则
 *   `[OmitStart >= 0 ? OmitStart : ArgTypes.Count, ArgTypes.Count]`，末参带 `Variadic` 时无上限；
 *   多条规则取 min/max 并集。`MATCHALL`/`MATCHALLEX` 的 `argumentTypeArrayEx = null!`
 *   并覆写 `CheckArgumentType`（源码 2..5 个参数），在下方 override 表登记。
 *
 * 生成物：`src/erb/tables/era-core-snake.generated.ts`。
 */
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_ROWS } from '../src/erb/tables/builtins.generated.js';
import { OPCODE_ALIAS_NAMES, OPCODE_ROWS } from '../src/erb/tables/opcodes.generated.js';

const SOURCE_REPO = 'LaoBro/era-core';
const SOURCE_COMMIT = '38a0ec9cebc083e26be1c36b8226675bd73bad4a';
const SOURCE_LICENSE = 'Emuera license（宽松再分发，见 NOTICE-era-core-dialect.md）';

const repoRoot = process.argv[2];
if (!repoRoot) {
  console.error('用法: npm run build:era-core-dialect -- <era-core 检出根目录>');
  process.exit(1);
}

/** 源码里 `argumentTypeArrayEx = null!` 并自定义 CheckArgumentType 的函数（按源码校验范围登记） */
const ARITY_OVERRIDES: Record<string, readonly [number, number]> = {
  MATCHALL: [2, 5],
  MATCHALLEX: [2, 5],
};

const dialectKeysDoc = fs.readFileSync(
  path.join(repoRoot, 'docs/reference/dialect-keys.md'),
  'utf8',
);
const keys: Array<{ name: string; kind: 'function' | 'directive' }> = [];
for (const line of dialectKeysDoc.split('\n')) {
  const m = /^\|\s*`([A-Za-z0-9_]+)`\s*\|\s*(function|directive)\s*\|\s*snake\s*\|/.exec(line);
  if (m) {
    keys.push({ name: m[1]!, kind: m[2] as 'function' | 'directive' });
  }
}
if (keys.length === 0) throw new Error('dialect-keys.md 里没解析到 snake 方言键');

const functionDir = path.join(
  repoRoot,
  'EraCore.Core/Shared/Runtime/Script/Statements/Function',
);
const registry = fs.readFileSync(path.join(functionDir, 'Creator.Registry.cs'), 'utf8');
const methodFiles = fs
  .readdirSync(functionDir)
  .filter((name) => name.startsWith('Creator') && name.endsWith('.cs'))
  .sort();

const readRuleArity = (headerBlock: string): readonly [number, number] => {
  // 收集所有 `new ArgTypeList ... { ... }` 规则块
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const re = /new\s+ArgTypeList\s*(?:\(\s*\))?/g;
  let found = false;
  for (let m = re.exec(headerBlock); m; m = re.exec(headerBlock)) {
    const matchEnd = m.index + m[0].length;
    // 容器 `new ArgTypeList[] { ... }` 不是规则本身，里面的 `new ArgTypeList{...}` 才是
    if (/^\s*\[\s*\]\s*\{/.test(headerBlock.slice(matchEnd))) {
      continue;
    }
    found = true;
    let end = matchEnd;
    const rest = headerBlock.slice(matchEnd);
    const braceOffset = rest.search(/\S/);
    if (braceOffset !== -1 && rest[braceOffset] === '{') {
      const braceAt = matchEnd + braceOffset;
      let depth = 0;
      for (let i = braceAt; i < headerBlock.length; i++) {
        if (headerBlock[i] === '{') depth++;
        else if (headerBlock[i] === '}') {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    const block = headerBlock.slice(m.index, end);
    const argTypes = /ArgTypes\s*=\s*\{([^}]*)\}/.exec(block)?.[1] ?? '';
    const args = argTypes
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const count = args.length;
    const omitRaw = /OmitStart\s*=\s*(-?\d+)/.exec(block)?.[1];
    const omitStart = omitRaw === undefined ? -1 : Number(omitRaw);
    const variadic = args.length > 0 && /Variadic/.test(args[args.length - 1]!);
    const ruleMin = omitStart >= 0 ? omitStart : count;
    const ruleMax = variadic ? -1 : count;
    min = Math.min(min, ruleMin);
    max = max === -1 || ruleMax === -1 ? -1 : Math.max(max, ruleMax);
  }
  if (!found) throw new Error(`未从构造函数解析到 ArgTypeList: ${headerBlock.slice(0, 80)}`);
  return [min, max];
};

function classBody(cls: string): { body: string; base?: string } {
  for (const file of methodFiles) {
    const text = fs.readFileSync(path.join(functionDir, file), 'utf8');
    const re = new RegExp(`class\\s+${cls}\\b([^{]*)\\{`, 'g');
    const m = re.exec(text);
    if (!m) continue;
    const open = text.indexOf('{', m.index);
    let depth = 0;
    let end = open;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const base = /:\s*(\w+)/.exec(m[1] ?? '')?.[1];
    return { body: text.slice(open, end + 1), base };
  }
  throw new Error(`找不到类 ${cls}`);
}

function classArity(name: string): readonly [number, number] {
  if (ARITY_OVERRIDES[name]) return ARITY_OVERRIDES[name]!;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regLine = registry
    .split('\n')
    .find((line) => new RegExp(`Name\\s*=\\s*"${escaped}"`).test(line));
  if (!regLine) throw new Error(`Creator.Registry.cs 里找不到 ${name}`);
  const cls = /CreateMethod\s*=\s*\(\s*\)\s*=>\s*new\s+(\w+)/.exec(regLine)?.[1];
  if (!cls) throw new Error(`Creator.Registry.cs 里 ${name} 没有 CreateMethod`);

  let current = cls;
  for (let depth = 0; depth < 4; depth++) {
    const { body, base } = classBody(current);
    if (/argumentTypeArrayEx\s*=\s*null/.test(body)) {
      throw new Error(`${name}（${current}）走自定义 CheckArgumentType，需加入 ARITY_OVERRIDES`);
    }
    const argList = /argumentTypeArrayEx\s*=\s*(?:new\s+ArgTypeList\s*\[\s*\]\s*)?[\[{]/.exec(body);
    if (argList) {
      return readRuleArity(body.slice(argList.index));
    }
    if (!base || base === 'FunctionMethod') break;
    current = base;
  }
  throw new Error(`${name}（${cls}）找不到 argumentTypeArrayEx`);
}

const builtinSet = new Set(Object.keys(BUILTIN_ROWS));
const opcodeSet = new Set([
  ...OPCODE_ROWS.map((row) => row[0].toUpperCase()),
  ...OPCODE_ALIAS_NAMES.map((name) => name.toUpperCase()),
]);

const functionRows: Array<[string, readonly [number, number]]> = [];
const directiveNames: string[] = [];
for (const key of keys) {
  const upper = key.name.toUpperCase();
  if (key.kind === 'function') {
    if (!builtinSet.has(upper)) {
      functionRows.push([key.name, classArity(key.name)]);
    }
  } else if (!opcodeSet.has(upper)) {
    directiveNames.push(key.name);
  }
}

const lit = (s: string): string => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const outDir = path.resolve(import.meta.dirname, '../src/erb/tables');
const content =
  [
    '// 生成文件（npm run build:era-core-dialect）——勿手改。',
    `// 来源: ${SOURCE_REPO}@${SOURCE_COMMIT.slice(0, 7)}（${SOURCE_LICENSE}），`,
    '//   docs/reference/dialect-keys.md 的 snake 方言键清单 + Creator.Registry.cs / Creator*.cs 的参数规则。',
    `// 完整提交号 ${SOURCE_COMMIT}；许可登记见包根 NOTICE-era-core-dialect.md。`,
    '// 口径：仅收主词表（Kotera builtins/opcodes）未覆盖的差集；函数参数个数来自',
    '//   argumentTypeArrayEx（MATCHALL/MATCHALLEX 走源码自定义校验 2..5）。',
    '',
  ].join('\n') +
  `export type DialectArityRow = readonly [minArgs: number, maxArgs: number, variadic: string];\n\n` +
  `/** era-core snake 方言键全表快照（覆盖率测试用，不参与运行时查表）：[名字, 类型] */\n` +
  `export const ERA_CORE_SNAKE_KEYS: ReadonlyArray<readonly [name: string, kind: 'function' | 'directive']> = [\n${keys
    .map((key) => `  [${lit(key.name)}, ${lit(key.kind)}],`)
    .join('\n')}\n];\n\n` +
  `/** 主词表未覆盖的函数差集：名字 → [minArgs, maxArgs, variadic] */\n` +
  `export const ERA_CORE_SNAKE_FUNCTION_ROWS: Record<string, DialectArityRow> = {\n${functionRows
    .map(([name, [min, max]]) => `  ${lit(name)}: [${min}, ${max}, '-'],`)
    .join('\n')}\n};\n\n` +
  `/** 主词表未覆盖的指令差集（并入 isOpcodeName） */\n` +
  `export const ERA_CORE_SNAKE_DIRECTIVE_NAMES: readonly string[] = [\n${directiveNames
    .map((name) => `  ${lit(name)},`)
    .join('\n')}\n];\n`;

fs.writeFileSync(path.join(outDir, 'era-core-snake.generated.ts'), content, 'utf8');
console.log(
  `生成完成：方言键 ${keys.length}（函数 ${keys.filter((k) => k.kind === 'function').length} / 指令 ${keys.filter((k) => k.kind === 'directive').length}）；补函数 ${functionRows.length}，补指令 ${directiveNames.length}`,
);

/**
 * 内建函数参数个数查询 —— 数据在两处：
 * 1. `tables/builtins.generated.ts`：主词表（来源 Kotera（MIT）`builtins.tsv`，
 *    emuera-lsp 单源 = Kotera core-vm 的 Builtins.registry），332 条；
 * 2. `tables/era-core-snake.generated.ts`：era-core snake 方言补集（主词表未覆盖的 45 个
 *    方言函数，来源 `LaoBro/era-core`，见 NOTICE-era-core-dialect.md）。
 *
 * 只覆盖内建**函数**；语句/命令名在 `opcodes.ts`。查表一律 ASCII 大小写不敏感。
 * 插件侧的 `era_reference` 经 `src/reference/query.ts` 消费本模块——它只会把这两张表
 * 打进插件包，其余词表（opcodes/funcodes）只留在核心库。
 */
import { BUILTIN_ROWS } from './tables/builtins.generated.js';
import { ERA_CORE_SNAKE_FUNCTION_ROWS } from './tables/era-core-snake.generated.js';
import { ARITY_SUPPRESS } from './tables/arity-suppress.js';

export interface BuiltinArity {
  minArgs: number;
  /** -1 = 无上限 */
  maxArgs: number;
  /** '-' = 定长；否则为上游的变长描述串 fixedPrefix/groupSize/exactFormArgs/minGroupArgs */
  variadic: string;
}

/** 主词表条数（Kotera）。 */
export const KOTERA_BUILTIN_COUNT = Object.keys(BUILTIN_ROWS).length;

/** era-core 方言补集条数（与主词表不相交，见 test/erb-tables.test.ts）。 */
export const DIALECT_FUNCTION_COUNT = Object.keys(ERA_CORE_SNAKE_FUNCTION_ROWS).length;

/** 内建函数条数（生成数据自描述，供规模断言与报表用）：主词表 + 方言补集。 */
export const BUILTIN_COUNT = KOTERA_BUILTIN_COUNT + DIALECT_FUNCTION_COUNT;

/** 按名字（大小写不敏感）查内建函数的参数个数；查不到返回 undefined。 */
export function findBuiltinArity(name: string): BuiltinArity | undefined {
  const key = name.toUpperCase();
  const row = BUILTIN_ROWS[key];
  if (row) {
    return { minArgs: row[1], maxArgs: row[2], variadic: row[4] };
  }
  const dialectRow = ERA_CORE_SNAKE_FUNCTION_ROWS[key];
  if (dialectRow) {
    return { minArgs: dialectRow[0], maxArgs: dialectRow[1], variadic: dialectRow[2] };
  }
  return undefined;
}

/** 该名字是否被抑制（手册输出参数个数行时跳过；名单与理由见 arity-suppress.ts）。 */
export function isAritySuppressed(name: string): boolean {
  return ARITY_SUPPRESS.has(name.toUpperCase());
}

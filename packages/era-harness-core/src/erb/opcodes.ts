/**
 * 语句/指令名表 —— 数据在两处：
 * 1. `tables/opcodes.generated.ts`：主词表（来源 Kotera（MIT）opcodes.tsv：
 *    opcode 节 = ISA 编号名（含 `_` 前缀内部指令），alias 节 = 语句别名）；
 * 2. `tables/era-core-snake.generated.ts`：era-core snake 方言补集（主词表未覆盖的
 *    12 条指令，见 NOTICE-era-core-dialect.md）。
 * 内建**函数**不在这层，见 `builtins.ts`。
 */
import { ERA_CORE_SNAKE_DIRECTIVE_NAMES } from './tables/era-core-snake.generated.js';
import { OPCODE_ALIAS_NAMES, OPCODE_ROWS } from './tables/opcodes.generated.js';

/** ISA 编号指令条数（含 `_` 前缀的内部指令；仅主词表口径）。 */
export const OPCODE_COUNT = OPCODE_ROWS.length;

/** 语句别名条数（仅主词表口径）。 */
export const OPCODE_ALIAS_COUNT = OPCODE_ALIAS_NAMES.length;

/** era-core 方言补集指令条数。 */
export const DIALECT_DIRECTIVE_COUNT = ERA_CORE_SNAKE_DIRECTIVE_NAMES.length;

const ALL_OPCODE_NAMES = new Set<string>([
  ...OPCODE_ROWS.map((r) => r[0]),
  ...OPCODE_ALIAS_NAMES,
  ...ERA_CORE_SNAKE_DIRECTIVE_NAMES,
]);

/** 该名字（大小写不敏感）是否是一条语句/指令名（含别名；不含内建函数）。 */
export function isOpcodeName(name: string): boolean {
  return ALL_OPCODE_NAMES.has(name.toUpperCase());
}

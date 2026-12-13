/**
 * 语句/指令名表 —— 数据在 `tables/opcodes.generated.ts`
 * （来源 emuera-lsp（MIT）opcodes.tsv：opcode 节 = ISA 编号名（含 `_` 前缀内部指令），
 * alias 节 = 语句别名）。内建**函数**不在这层，见 `builtins.ts`。
 */
import { OPCODE_ALIAS_NAMES, OPCODE_ROWS } from './tables/opcodes.generated.js';

/** ISA 编号指令条数（含 `_` 前缀的内部指令）。 */
export const OPCODE_COUNT = OPCODE_ROWS.length;

/** 语句别名条数。 */
export const OPCODE_ALIAS_COUNT = OPCODE_ALIAS_NAMES.length;

const ALL_OPCODE_NAMES = new Set<string>([...OPCODE_ROWS.map((r) => r[0]), ...OPCODE_ALIAS_NAMES]);

/** 该名字（大小写不敏感）是否是一条语句/指令名（含别名；不含内建函数）。 */
export function isOpcodeName(name: string): boolean {
  return ALL_OPCODE_NAMES.has(name.toUpperCase());
}

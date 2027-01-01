/**
 * 内建函数参数个数查询 —— 数据在 `tables/builtins.generated.ts`
 * （来源 emuera-lsp（MIT）builtins.tsv，单源 = Kotera core-vm 的 Builtins.registry）。
 *
 * 只覆盖内建**函数**（条数见 `BUILTIN_COUNT`，2027-01-01 重建后为 332）；语句/命令名在 `opcodes.ts`。查表一律 ASCII 大小写不敏感。
 * 插件侧的 `era_reference` 经 `src/reference/query.ts` 消费本模块——它只会把这张表
 * （约 16KB）打进插件包，其余词表（opcodes/funcodes）只留在核心库。
 */
import { BUILTIN_ROWS } from './tables/builtins.generated.js';
import { ARITY_SUPPRESS } from './tables/arity-suppress.js';

export interface BuiltinArity {
  minArgs: number;
  /** -1 = 无上限 */
  maxArgs: number;
  /** '-' = 定长；否则为上游的变长描述串 fixedPrefix/groupSize/exactFormArgs/minGroupArgs */
  variadic: string;
}

/** 内建函数条数（生成数据自描述，供规模断言与报表用）。 */
export const BUILTIN_COUNT = Object.keys(BUILTIN_ROWS).length;

/** 按名字（大小写不敏感）查内建函数的参数个数；查不到返回 undefined。 */
export function findBuiltinArity(name: string): BuiltinArity | undefined {
  const row = BUILTIN_ROWS[name.toUpperCase()];
  if (!row) return undefined;
  return { minArgs: row[1], maxArgs: row[2], variadic: row[4] };
}

/** 该名字是否被抑制（手册输出参数个数行时跳过；名单与理由见 arity-suppress.ts）。 */
export function isAritySuppressed(name: string): boolean {
  return ARITY_SUPPRESS.has(name.toUpperCase());
}

/**
 * 函数码与内建变量表 —— 数据在 `tables/funcodes-{code,byname,func,var}.generated.ts`
 * （来源 Kotera `tools/erbcc-rs/tests/data`（MIT）funcodes.tsv）。`builtins.ts` 的主表与本表的 func 节同源
 * （332 条；era-core snake 方言差集 45 条只进 builtins，见 `NOTICE-era-core-dialect.md`），
 * 这里提供的是 ISA 编号口径（code/byname）与内建变量（var）。
 */
import { BYNAME_ROWS } from './tables/funcodes-byname.generated.js';
import { CODE_ROWS } from './tables/funcodes-code.generated.js';
import { FUNC_ROWS, METHOD_NAMES } from './tables/funcodes-func.generated.js';
import { VAR_ROWS } from './tables/funcodes-var.generated.js';

export interface BuiltinVariableInfo {
  /** CSV 槽位键（如 `A`） */
  key: string;
  /** 变量名（如 `A`；与 key 不同的条目以 name 为准建索引） */
  name: string;
  ty: string;
  /** 维度数（-1 = 不明） */
  dimension: number;
  /** 1 = 角色变量（CHARADATA） */
  charData: number;
  /** 1 = 常量（KONST） */
  konst: number;
}

export const FUNCODE_CODE_COUNT = CODE_ROWS.length;
export const FUNCODE_BYNAME_COUNT = BYNAME_ROWS.length;
export const FUNCODE_FUNC_COUNT = FUNC_ROWS.length;
export const FUNCODE_METHOD_COUNT = METHOD_NAMES.length;
export const FUNCODE_VAR_COUNT = VAR_ROWS.length;

const VAR_BY_NAME = new Map<string, BuiltinVariableInfo>();
for (const [key, name, ty, dimension, charData, konst] of VAR_ROWS) {
  const info: BuiltinVariableInfo = {
    key,
    name,
    ty,
    dimension: Number(dimension),
    charData: Number(charData),
    konst: Number(konst),
  };
  // 键取 name（查表口径）；key 与 name 不同时两条键都收（name 优先）。
  VAR_BY_NAME.set(name.toUpperCase(), info);
  if (!VAR_BY_NAME.has(key.toUpperCase())) {
    VAR_BY_NAME.set(key.toUpperCase(), info);
  }
}

/** 按名字（大小写不敏感）查内建变量；查不到返回 undefined。 */
export function getBuiltinVariable(name: string): BuiltinVariableInfo | undefined {
  return VAR_BY_NAME.get(name.toUpperCase());
}

export { BYNAME_ROWS, CODE_ROWS, FUNC_ROWS, METHOD_NAMES, VAR_ROWS };

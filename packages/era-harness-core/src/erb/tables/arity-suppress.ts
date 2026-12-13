/**
 * 参数个数抑制名单 —— 手册输出「参数个数（引擎词表）」行时跳过这些名字。
 *
 * 只放**词表与内置手册确有出入**的名字（一次性审计发现，理由逐条注明）；
 * 审计口径与结论见知识库 17。名单为空时该行对所有命中名字输出。
 * 名单键一律大写。
 */
export const ARITY_SUPPRESS: ReadonlySet<string> = new Set<string>([
  'POWER', // 词表 2 参 vs 手册 3 参（`POWER var, a, b` 命令形态与 `POWER(a,b)` 函数形态并存），无法裁决
  'RESUMETEXTBOX', // 词表 3 参 vs 手册 0 参，方向不明
  'SAVENOS', // 词表 0 参 vs 手册 1 参，方向不明
]);

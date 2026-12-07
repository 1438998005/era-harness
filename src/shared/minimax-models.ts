import type { ModelInfo } from "./api"

/**
 * MiniMax 内置模型清单（纯数据，零运行时依赖；2026-12-07 建，KB 08 #288）。
 *
 * 与 siliconflow-models.ts / tencent-models.ts 同款拆法：api.ts 只保留归属注册与 re-export，
 * 模型数据在这里。上游核查结论（KB 30）：上游 Cline 有原生 MiniMax provider（带国内/国际
 * 入口开关，cline#9391/#9865/#10520）；本 fork 基线残留 proto 字段 / locale 文案与之一致，
 * 本轮按残留形态接回（含按量双入口；M Coding Plan 套餐不做，记 KB 30 待对账）。
 *
 * 事实来源（官方文档与公开页，2026-12-07 逐页核对 platform.minimax.cn / platform.minimax.io）：
 * - 现役模型：MiniMax-M4 / MiniMax-M3.1-Flash / MiniMax-M3（M2.x 已于 2026-11-18 全量下线，
 *   不收录；M3 分段计价（≤512K 与 >512K 双档）静态口径不明，暂不收录、留给在线同步）；
 * - 窗口 / 输出：上下文 1,000,000；输出上限官方推荐 131,072（M4 硬上限 262,144、
 *   M3.1-Flash / M3 硬上限 524,288——按「官方推荐值」登记，请求侧不做激进夹紧）；
 * - 价格（国内站，元/百万 tokens；2026-12-07 核对）：M4 5 / 20 / 缓存 0.30；
 *   M3.1-Flash 1 / 4 / 缓存 0.10。国际站美元价（M4 $0.80/3.10/0.05；M3.1-Flash $0.15/0.60/0.015）
 *   不进静态表——国际入口沿用国内价估算（Moonshot 先例：宁可按一档口径估，不双档换汇），
 *   美元价记 KB 30；
 * - 视觉能力：官方模型页未逐项核对到 → supportsImages 保守 false（腾讯云 TokenHub 的
 *   minimax-m3.1-flash 标多模态，但其为腾讯平台登记；官方端点待真实 Key 对账，KB 30）。
 * - 未知 id 兜底（KB 08 #275 同款）：在线同步回来的新 id 保留原值、沿用默认档保守元数据、
 *   **剥全部计价字段**（标错价 = 算错账）；`getMinimaxModelInfo` 单点实现。
 */

export const minimaxModels = {
	// 官方文档示例与归属注册的默认档（用户裁定 2026-12-07：M3.1-Flash 低价档默认，M4 内建可选）
	"MiniMax-M3.1-Flash": {
		name: "MiniMax M3.1 Flash",
		maxTokens: 131_072, // 官方推荐输出上限（硬上限 524,288）
		contextWindow: 1_000_000, // 官方：上下文 1M
		supportsImages: false, // ⚠️ 官方模型页模态未逐项核对，保守关闭（KB 30 待对账）
		supportsPromptCache: true, // usage 带 prompt_tokens_details.cached_tokens，缓存价单列
		supportsReasoning: true, // 思考模型：reasoning_content + reasoning_effort（none 会 400）
		inputPrice: 0, // 输入按「缓存命中 / 未命中」两档计价 → inputPrice 恒 0（DeepSeek/MiMo 口径）
		cacheReadsPrice: 0.1, // 输入（缓存命中），元/百万 tokens
		cacheWritesPrice: 1, // 输入（缓存未命中）
		outputPrice: 4,
	},
	"MiniMax-M4": {
		name: "MiniMax M4",
		maxTokens: 131_072, // 官方推荐输出上限（硬上限 262,144）
		contextWindow: 1_000_000,
		supportsImages: false, // ⚠️ 同上，保守关闭
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0.3,
		cacheWritesPrice: 5,
		outputPrice: 20,
	},
} as const satisfies Record<string, ModelInfo>

export type MinimaxModelId = keyof typeof minimaxModels

/** 归属注册与设置页的默认档（用户裁定 2026-12-07：按量低价档 M3.1-Flash）。 */
export const minimaxDefaultModelId: MinimaxModelId = "MiniMax-M3.1-Flash"

const minimaxIdsByLowerCase = new Map<string, MinimaxModelId>(
	Object.keys(minimaxModels).map((id) => [id.toLowerCase(), id as MinimaxModelId]),
)

/**
 * 小写归一查内置清单；在线同步回来的未知 id 返回 undefined。
 * ⚠️ 官方模型 id 大小写敏感（MiniMax-M3.1-Flash），请求侧必须回传规范 id——
 * resolve 只用于查表，不改写用户选的 id（handler getModel 与 tencent 同款：未知 id 原样保留）。
 */
export function resolveMinimaxModelId(modelId: string): MinimaxModelId | undefined {
	return minimaxIdsByLowerCase.get(modelId.trim().toLowerCase())
}

export function getMinimaxModelInfo(modelId: string, modelInfo?: ModelInfo): ModelInfo {
	const known = resolveMinimaxModelId(modelId)
	if (known) {
		// 已知模型一律以官方数据为准（与 SiliconFlow/Tencent 同规则）
		return { ...minimaxModels[known] }
	}
	// 在线同步回来的未知模型（KB 08 #275 同款）：保留用户填写的上限，其余沿用默认档的保守元数据，
	// 但**MiniMax 的计价字段必须剥掉**——未知模型国内外入口计价币种/口径不同，按错价格估费比不估更糟。
	const fallback: ModelInfo = { ...minimaxModels[minimaxDefaultModelId], name: modelId }
	for (const key of ["inputPrice", "cacheReadsPrice", "cacheWritesPrice", "outputPrice", "supportsPromptCache"] as const) {
		delete fallback[key]
	}
	return { ...fallback, ...modelInfo }
}

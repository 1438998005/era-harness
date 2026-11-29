import type { ModelInfo } from "./api"

/**
 * 硅基流动（SiliconFlow）内置模型清单（纯数据，零运行时依赖；2026-11-28 建，KB 08 #281）。
 *
 * 与 tencent-models.ts 同款拆法：api.ts 只保留归属注册与 re-export，模型数据在这里。
 * 上游核查结论（2026-11-28）：Cline 与 Cline 中文版都没有硅基流动 provider（两仓完整文件树
 * 零命中），官方给的接法是 OpenAI Compatible + 手填；本 fork 按用户裁定做成独立 provider。
 *
 * 事实来源（官方公开页，2026-11-28 逐行核对 siliconflow.cn）：
 * - 定价页 /pricing：模型 id、标准价（元/百万 tokens）、缓存价逐行核对；
 * - 模型页 /models：上下文窗口、视觉能力、少数模型的 max output 逐卡核对；
 * - **深谷价不进静态表**：DeepSeek-V4.1-Flash / V4-Flash 每天 2–8 点（北京时间）谷段价约为
 *   标准价一半（V4.1-Flash 谷段 ¥1/¥4/缓存 ¥0.02；V4-Flash 谷段 ¥1.5/¥4.5/缓存 ¥0.15），
 *   官方定价页对该时段/口径无任何脚注 → 静态成本按标准价估算（宁可多算不少算），
 *   谷段口径只记知识库 29，等真实 Key 对账后再决定是否精算。
 * - **maxTokens 保守**：官方只给 DeepSeek-V4-Flash（384K）与 Hy4-preview（64K）标了输出上限，
 *   其余一律 65,536 保守值；请求侧 buildSiliconflowParams 另按「窗口 − 预估输入 − 10k 余量」
 *   夹紧（官方明文「建议不要将 max_tokens 设置为窗口上限，为输入和系统开销预留约 10k token」）。
 * - 不收录：分段计价的 Qwen3.5 系（[0,128k) / [128k,∞) 双档价，静态估算口径不明，等对账）；
 *   嵌入 / Reranker / 生图 / 语音 / 视频模型（本 provider 只做 chat completions）；
 *   `Pro/` 版除 Kimi-K2.6 外与标准版同价（Pro/DeepSeek-V4、Pro/GLM-5.2 等出现在官方文档
 *   示例里但定价页未见独立价，等实测）。
 */

export const siliconflowModels = {
	// 官方文档示例与归属注册的默认档：性价比档（1M 窗口、缓存 ¥0.04/M）
	"deepseek-ai/DeepSeek-V4.1-Flash": {
		name: "DeepSeek V4.1 Flash（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注输出上限，保守值
		contextWindow: 1_048_576, // 官方模型页：1024K
		supportsImages: true, // 官方模型页：视觉输入 + 工具调用
		supportsPromptCache: true, // 定价页单列缓存价；usage 带 prompt_cache_hit/miss_tokens
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0.04, // 输入（缓存命中）
		cacheWritesPrice: 2, // 输入（缓存未命中，标准时段）
		outputPrice: 8,
	},
	"deepseek-ai/DeepSeek-V4-Flash": {
		name: "DeepSeek V4 Flash（硅基流动）",
		maxTokens: 393_216, // 官方模型页：最高 384K tokens 输出
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true, // 官方文档：reasoning_effort 三款支持之一（本 provider 不发思考参数）
		inputPrice: 0,
		cacheReadsPrice: 0.3,
		cacheWritesPrice: 3,
		outputPrice: 9,
	},
	"deepseek-ai/DeepSeek-V4-Pro": {
		name: "DeepSeek V4 Pro（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 1,
		cacheWritesPrice: 12,
		outputPrice: 24,
	},
	"deepseek-ai/DeepSeek-V3.2": {
		name: "DeepSeek V3.2（硅基流动）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 131_072, // ⚠️ 定价页/模型页未标注；按 DeepSeek 官方 128K 口径登记
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0.4,
		cacheWritesPrice: 4,
		outputPrice: 6,
	},
	"Qwen/Qwen3.8-27B": {
		name: "Qwen3.8 27B（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 262_144, // 官方模型页：256K
		supportsImages: true, // 官方模型页：原生视觉语言模型（图像与视频理解）
		supportsPromptCache: false, // 定价页无缓存价列
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 3,
		outputPrice: 12,
	},
	"Qwen/Qwen3.6-35B-A3B": {
		name: "Qwen3.6 35B A3B（硅基流动）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 131_072, // ⚠️ 官方页面未标注，保守值
		supportsImages: false, // ⚠️ 官方页面未标注
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 1.8,
		outputPrice: 10.8,
	},
	"Qwen/Qwen3.6-27B": {
		name: "Qwen3.6 27B（硅基流动）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 131_072, // ⚠️ 官方页面未标注，保守值
		supportsImages: false, // ⚠️ 官方页面未标注
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 3,
		outputPrice: 18,
	},
	"zai-org/GLM-5.3-Flash": {
		name: "GLM-5.3 Flash（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 1_048_576, // 官方模型页：1024K
		supportsImages: true, // 官方模型页：视觉「是」
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0.23,
		cacheWritesPrice: 0.8,
		outputPrice: 2.8,
	},
	"zai-org/GLM-5.3": {
		name: "GLM-5.3（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 2,
		cacheWritesPrice: 8,
		outputPrice: 28,
	},
	"zai-org/GLM-5.2": {
		name: "GLM-5.2（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 1_048_576,
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true, // 官方文档：reasoning_effort 三款支持之一
		inputPrice: 0,
		cacheReadsPrice: 2,
		cacheWritesPrice: 8,
		outputPrice: 28,
	},
	"moonshotai/Kimi-K2.7-Code": {
		name: "Kimi K2.7 Code（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 262_144, // 官方模型页：256K
		supportsImages: true, // 官方模型页：图像/视频输入
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 1.3,
		cacheWritesPrice: 6.5,
		outputPrice: 27,
	},
	"Pro/moonshotai/Kimi-K2.6": {
		name: "Kimi K2.6 Pro（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 262_144, // 官方模型页：256K
		supportsImages: true, // 官方模型页：MoonViT 图像/视频输入
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 1.1,
		cacheWritesPrice: 6.5,
		outputPrice: 27,
	},
	"tencent/Hy4-preview": {
		name: "混元 Hy4 Preview（硅基流动）",
		maxTokens: 65_536, // 官方模型页：64K 最大输出
		contextWindow: 1_048_576, // 官方模型页：1024K
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true, // 官方模型页：前缀续写 + 工具调用
		inputPrice: 0,
		cacheReadsPrice: 0.3,
		cacheWritesPrice: 6,
		outputPrice: 18,
	},
	"meituan-longcat/LongCat-2.0": {
		name: "LongCat 2.0（硅基流动）",
		maxTokens: 65_536, // 官方模型页未标注，保守值
		contextWindow: 1_048_576, // 官方模型页：1024K
		supportsImages: false,
		supportsPromptCache: true,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0.1,
		cacheWritesPrice: 5,
		outputPrice: 20,
	},
	"inclusionAI/Ling-flash-2.0": {
		name: "Ling Flash 2.0（硅基流动）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 131_072, // ⚠️ 官方页面未标注，保守值
		supportsImages: false, // ⚠️ 官方页面未标注
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 1,
		outputPrice: 4,
	},
	// 免费档（定价页「免费」）：0 基础用户先跑起来的零成本档；上下文按模型页登记
	"XingChenAGI/Xing4.1-Preview": {
		name: "星尘 Xing4.1 Preview（免费档）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 1_048_576, // 官方模型页：1024K（285B）
		supportsImages: false, // ⚠️ 官方页面未标注
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 0,
		outputPrice: 0,
	},
	"XingChenAGI/Xing4.0-29B": {
		name: "星尘 Xing4.0 29B（免费档）",
		maxTokens: 65_536, // 官方页面未标注，保守值
		contextWindow: 262_144, // 官方模型页：256K（外推可达 512K，按标称登记）
		supportsImages: false,
		supportsPromptCache: false,
		supportsReasoning: true,
		inputPrice: 0,
		cacheReadsPrice: 0,
		cacheWritesPrice: 0,
		outputPrice: 0,
	},
} as const satisfies Record<string, ModelInfo>

export type SiliconflowModelId = keyof typeof siliconflowModels

/** 归属注册与设置页的默认档（官方文档示例里可跑通的高性价比档，用户裁定 2026-11-28）。 */
export const siliconflowDefaultModelId: SiliconflowModelId = "deepseek-ai/DeepSeek-V4.1-Flash"

const siliconflowIdsByLowerCase = new Map<string, SiliconflowModelId>(
	Object.keys(siliconflowModels).map((id) => [id.toLowerCase(), id as SiliconflowModelId]),
)

/** 小写归一查内置清单；在线同步回来的未知 id 返回 undefined。 */
export function resolveSiliconflowModelId(modelId: string): SiliconflowModelId | undefined {
	return siliconflowIdsByLowerCase.get(modelId.trim().toLowerCase())
}

export function getSiliconflowModelInfo(modelId: string, modelInfo?: ModelInfo): ModelInfo {
	const known = resolveSiliconflowModelId(modelId)
	if (known) {
		// 已知模型一律以官方数据为准（与 Tencent/Moonshot 同规则）
		return { ...siliconflowModels[known] }
	}
	// 在线同步回来的未知模型（KB 08 #275 同款）：保留用户填写的上限，其余沿用默认档的保守元数据，
	// 但**硅基流动的计价字段必须剥掉**——未知模型的缓存/计价口径不明，按错价格估费比不估更糟。
	// 免费档两个价全 0 是「官方免费」的语义，同样剥（未知 id 不是免费档）。
	const fallback: ModelInfo = { ...siliconflowModels[siliconflowDefaultModelId], name: modelId }
	for (const key of ["inputPrice", "cacheReadsPrice", "cacheWritesPrice", "outputPrice", "supportsPromptCache"] as const) {
		delete fallback[key]
	}
	return { ...fallback, ...modelInfo }
}

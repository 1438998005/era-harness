import type OpenAI from "openai"
import { resolveSiliconflowModelId } from "./siliconflow-models"

/**
 * 硅基流动（SiliconFlow）请求侧的纯判定（零依赖，扩展与 webview 共用；2026-11-28 建，KB 08 #281）。
 *
 * 与 moonshot-request / tencent-request 同款拆法：双入口基址 / 输出夹紧 / 计价是
 * 「猜错就静默失效 / 直接 400 / 算错账」的地方，设置页显示与请求侧共用同一份。
 *
 * 事实来源（官方文档与公开页，2026-11-28 逐页核对 docs.siliconflow.cn / siliconflow.cn）：
 * - 快速入门：国内站基址 `https://api.siliconflow.cn/v1`，国际站 `https://api.siliconflow.com/v1`，
 *   两站独立控制台、各自建钥（官方未下「密钥不通用」的明文结论，本插件按「两站独立」处理，
 *   不做跨站回落——错误提示里写清换站要换 Key）；
 * - Chat Completions 参数表：输出上限参数名 `max_tokens`（可选），官方明文
 *   「建议不要将 max_tokens 设置为窗口上限，为输入和系统开销预留约 10k token 的缓冲区」，
 *   且 max_tokens **不含思维链**（思考内容不计入输出上限）；
 * - 思考参数：`enable_thinking` 布尔「适用于大多数推理模型」、`thinking_budget` 128–32768、
 *   `reasoning_effort` 仅三款支持（Pro/deepseek-ai/DeepSeek-V4、deepseek-ai/DeepSeek-V4-Flash、
 *   Pro/zai-org/GLM-5.2）。**v1 一律不发思考参数**：各模型默认行为不明（是否有默认开启档、
 *   多轮是否要回传思维链都无明文），发明知参数可能 400，交给官方默认（等真实 Key 实测后再开放）；
 * - usage：`prompt_tokens` / `completion_tokens` / `total_tokens` +
 *   `completion_tokens_details.reasoning_tokens` + `prompt_tokens_details.cached_tokens` +
 *   `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`（三处缓存口径并存；
 *   streaming 末块是否带 usage 未实测——第一发对账点）；
 * - 限流：按月充值分 L0–L5 六档（L0 < ¥50 档 chat RPM 1000 / TPM 50k，各模型再单列），
 *   429 置信提示要提「档位随余额上涨」；
 * - 计价：标准价静态估算（DeepSeek 两款另有 2–8 点谷段半价，口径无脚注，不进代码，
 *   记知识库 29）；`prompt_cache_hit_tokens` 按缓存价、未命中按输入价。
 */

/** 国内站（默认）。控制台 cloud.siliconflow.cn。 */
export const SILICONFLOW_CN_BASE_URL = "https://api.siliconflow.cn/v1"
/** 国际站。控制台 cloud.siliconflow.com。官方未明文「密钥不通用」，但两站独立建钥，不做跨站回落。 */
export const SILICONFLOW_INTL_BASE_URL = "https://api.siliconflow.com/v1"

/** 国内站控制台建钥页。 */
export const SILICONFLOW_CN_CONSOLE_URL = "https://cloud.siliconflow.cn/account/ak"
/** 国际站控制台建钥页。 */
export const SILICONFLOW_INTL_CONSOLE_URL = "https://cloud.siliconflow.com/account/ak"
/** 文档入口（快速启动：建钥 / 首次调用 / 参数说明）。 */
export const SILICONFLOW_DOCS_URL = "https://docs.siliconflow.cn/cn/userguide/quickstart"

/**
 * 在线同步（`GET /v1/models`）的模型类型过滤值（08 #282）。
 *
 * 官方「获取用户模型列表」接受可选 `sub_type` 查询参数（chat | embedding | reranker |
 * text-to-image | image-to-image | speech-to-text | text-to-video）；不带该参数时返回
 * 账号下**全部类型**的模型——嵌入 / 生图等会混进对话模型下拉。本 provider 只做 chat
 * completions，同步一律带 `sub_type=chat`。
 */
export const SILICONFLOW_MODEL_LIST_SUB_TYPE = "chat"

/** 用户裁定（2026-11-28）：默认国内站；邀请链接 / 邀请码 / 二维码只在入口=国内站时显示。 */
export const SILICONFLOW_DEFAULT_API_LINE: SiliconflowApiLine = "china"

export type SiliconflowApiLine = "china" | "intl"

/** 入口 → 基址；undefined / 非法值回落默认（国内站）。设置页下拉与请求侧共用。 */
export function siliconflowBaseUrlForLine(line: string | undefined): string {
	return line === "intl" ? SILICONFLOW_INTL_BASE_URL : SILICONFLOW_CN_BASE_URL
}

/** 入口 → 建钥页（两站独立控制台；换站必须换 Key）。 */
export function siliconflowConsoleUrlForLine(line: string | undefined): string {
	return line === "intl" ? SILICONFLOW_INTL_CONSOLE_URL : SILICONFLOW_CN_CONSOLE_URL
}

/**
 * 输出夹紧余量（官方明文「预留约 10k token 的缓冲区」——为输入与系统开销留位）。
 * ⛔ 不复用 clampBigmodelOutputTokens：那边的余量只有 4096 且受「窗口含输出」开关门控，
 * 硅基流动官方要求 10k，且本清单窗口语义未逐款核实，一律按「窗口 − 预估输入 − 余量」夹。
 */
export const SILICONFLOW_OUTPUT_HEADROOM_TOKENS = 10_000

/** 输出夹紧下限（08 #283，用户裁定照 bigmodel 约定「下限 4K 照发」）。 */
export const SILICONFLOW_MIN_OUTPUT_TOKENS = 4_096

/** 单张图片的输入粗估（base64 数据 URL 不按字符数算账，见 estimateSiliconflowPromptTokens）。 */
export const SILICONFLOW_IMAGE_TOKEN_ESTIMATE = 4_096

/**
 * max_tokens 夹紧（纯函数，单测直接调用）。
 *
 * 结果 = min(目录 maxTokens, 窗口 − 预估输入 − 10k 余量)，向下取整，下限 min(4K, 目录值)
 * （08 #283，bigmodel 同式；用户裁定废止上一版「预算 ≤ 0 不发」——输入已逼近窗口时，
 * 再小的输出也注定失败，交给错误层说清楚，不在这里静默扭曲成「不发」或个位数）。
 * 与 clampBigmodelOutputTokens 的差异：无「窗口含输出」开关（清单窗口语义未逐款核实，
 * 一律保守夹），余量 10,000（官方口径）；窗口非法时按目录值发（没有可信预算就不夹）。
 */
export function clampSiliconflowOutputTokens(input: {
	maxTokens: number
	contextWindow: number
	estimatedPromptTokens: number
}): number {
	const catalogValue = Math.max(0, Math.floor(input.maxTokens))
	if (!(input.contextWindow > 0)) {
		return catalogValue
	}
	const budget = input.contextWindow - Math.max(0, input.estimatedPromptTokens) - SILICONFLOW_OUTPUT_HEADROOM_TOKENS
	const clamped = Math.max(Math.min(SILICONFLOW_MIN_OUTPUT_TOKENS, catalogValue), Math.min(catalogValue, budget))
	return Math.floor(clamped)
}

/** 把 image_url 块的数据 URL 换成空串（不计入字符粗估）；返回替换后的消息与图片数。 */
function stripSiliconflowImageDataUrls(message: unknown): { stripped: unknown; images: number } {
	if (!message || typeof message !== "object") {
		return { stripped: message, images: 0 }
	}
	const record = message as { content?: unknown }
	if (!Array.isArray(record.content)) {
		return { stripped: message, images: 0 }
	}
	let images = 0
	let changed = false
	const content = record.content.map((part) => {
		if (!part || typeof part !== "object") {
			return part
		}
		const candidate = part as { type?: unknown; image_url?: { url?: unknown } }
		if (candidate.type === "image_url" && typeof candidate.image_url?.url === "string") {
			images += 1
			changed = true
			return { ...candidate, image_url: { ...candidate.image_url, url: "" } }
		}
		return part
	})
	return { stripped: changed ? { ...record, content } : message, images }
}

/**
 * 粗估输入 token（08 #283）：文本沿用 bigmodel 的「序列化字符数 / 2」公式（不抄第二份），
 * 但图片块先把 base64 数据 URL 剥掉——一张几 MB 的截图按字符数会虚报几十万 token，
 * 把输出预算夹成 0（旧行为等于「带图就没输出」）；每张图另加固定估算
 * SILICONFLOW_IMAGE_TOKEN_ESTIMATE（宁可高估不算少算）。
 */
export function estimateSiliconflowPromptTokens(messages: unknown[]): number {
	let chars = 0
	let images = 0
	for (const message of messages) {
		try {
			const { stripped, images: found } = stripSiliconflowImageDataUrls(message)
			images += found
			chars += JSON.stringify(stripped ?? "").length
		} catch {
			// 循环引用等异常：跳过该条（粗估不要求完整）
		}
	}
	return Math.ceil(chars / 2) + images * SILICONFLOW_IMAGE_TOKEN_ESTIMATE
}

/**
 * 请求体类型沿用 SDK 原型；`max_tokens` 在 SDK 类型里（OpenAI 兼容协议同名字段）。
 * v1 不发任何思考参数（enable_thinking / thinking_budget / reasoning_effort 都不碰），
 * 也不回传历史 reasoning_content——多轮思维链回传范围官方无明文，等实测（KB 29 待对账三项）。
 */
export type SiliconflowChatParams = OpenAI.Chat.ChatCompletionCreateParamsStreaming

export interface SiliconflowRequestInput {
	model: string
	messages: OpenAI.Chat.ChatCompletionMessageParam[]
	maxTokens?: number
	toolParams?: Pick<OpenAI.Chat.ChatCompletionCreateParamsStreaming, "tools" | "tool_choice" | "parallel_tool_calls">
}

/**
 * 构造硅基流动请求体（纯函数，单测直接调用）。
 *
 * 守的点：
 * - 输出上限用官方参数名 `max_tokens`（经 clampSiliconflowOutputTokens，含 10k 余量）；
 * - ⛔ 不发思考参数（v1 取舍，见文件头）；
 * - ⛔ 绝不发 `tool_choice: "required"`：官方参数表没有 tool_choice（示例只有 "auto"），
 *   发明知值风险不明；getOpenAIToolParams 产出的是 "auto"，这里兜掉 required 防上游改动静默回归。
 */
export function buildSiliconflowParams(input: SiliconflowRequestInput): SiliconflowChatParams {
	const params: SiliconflowChatParams = {
		model: input.model,
		messages: input.messages,
		stream: true,
		...input.toolParams,
	}
	if (params.tool_choice === "required") {
		delete params.tool_choice
	}
	const maxTokens = input.maxTokens
	if (maxTokens && maxTokens > 0) {
		params.max_tokens = maxTokens
	}
	return params
}

/**
 * 该模型是否按「内置清单已知」处理。
 *
 * v1 请求侧只用它做**对账标记**（未知 id 不剥价格由 getSiliconflowModelInfo 负责）；
 * 不用于决定是否回传 reasoning_content——多轮回传范围官方无明文，v1 一律不回传
 * （非思考模型收到该字段可能 400，MiMo 同款坑；思考模型的思维链不回传也只是丢历史推理，
 * 不影响本轮生成，等实测后随 enable_thinking 一并开放）。
 */
export function isKnownSiliconflowModelId(modelId: string): boolean {
	return resolveSiliconflowModelId(modelId) !== undefined
}

/**
 * 硅基流动单次请求费用（人民币元）。
 *
 * 口径与 Tencent/Moonshot 相同：hit×命中价 + miss×未命中价 + out×输出价，元/百万 tokens。
 * 标准价静态估算：DeepSeek 两款的 2–8 点谷段半价不进代码（官方无脚注，宁可多算不算少算，
 * 谷段口径记知识库 29）；免费档三价全 0（输出 0 元）。
 */
export function calculateSiliconflowCost(
	_modelId: string,
	modelInfo: { cacheReadsPrice?: number; cacheWritesPrice?: number; outputPrice?: number } | undefined,
	cacheHitTokens: number,
	cacheMissTokens: number,
	outputTokens: number,
): number {
	// usage 来自兼容端点时可能出现负值/NaN，钳到非负再算（bigmodel/tencent 同款防御）
	const hit = Math.max(0, cacheHitTokens || 0)
	const miss = Math.max(0, cacheMissTokens || 0)
	const out = Math.max(0, outputTokens || 0)
	const hitPrice = modelInfo?.cacheReadsPrice ?? 0
	const missPrice = modelInfo?.cacheWritesPrice ?? 0
	const outPrice = modelInfo?.outputPrice ?? 0
	return (hit * hitPrice + miss * missPrice + out * outPrice) / 1_000_000
}

/**
 * 从 usage 里取缓存命中/未命中两档（纯函数）。
 *
 * 官方 usage 三处缓存口径并存：顶层 `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`
 * 与 `prompt_tokens_details.cached_tokens`。优先用顶层一对（语义最直白）；
 * 顶层缺 hit 时用 details.cached_tokens 兜底，miss = prompt − hit。
 */
export function splitSiliconflowCacheTokens(
	usage: OpenAI.Chat.ChatCompletionChunk["usage"] & {
		prompt_cache_hit_tokens?: number
		prompt_cache_miss_tokens?: number
	},
): { cacheHitTokens: number; cacheMissTokens: number } {
	const promptTokens = Math.max(0, usage?.prompt_tokens || 0)
	const hitFromTop = usage?.prompt_cache_hit_tokens
	const hit = Math.max(0, Math.min(promptTokens, hitFromTop ?? usage?.prompt_tokens_details?.cached_tokens ?? 0))
	const missFromTop = usage?.prompt_cache_miss_tokens
	const miss = Math.max(0, missFromTop ?? promptTokens - hit)
	return { cacheHitTokens: hit, cacheMissTokens: miss }
}

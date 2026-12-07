import OpenAI from "openai"
import { resolveMinimaxModelId } from "./minimax-models"

/**
 * MiniMax 请求侧的纯判定（零依赖，扩展与 webview 共用；2026-12-07 建，KB 08 #288）。
 *
 * 与 moonshot-request / siliconflow-request 同款拆法：双入口基址 / 思考档位门控 /
 * 计价是「猜错就静默失效 / 直接 400 / 算错账」的地方，设置页显示与请求侧共用同一份。
 *
 * 事实来源（官方文档与公开页，2026-12-07 逐页核对 platform.minimax.cn / platform.minimax.io）：
 * - 双入口：国内站基址 `https://api.minimax.cn/v1`（默认；旧域名 api.minimaxi.com 2026-12-07
 *   实测仍存活——/v1/models 匿名 401，且错误体是 Anthropic 风格 `{"type":"error",...}`，
 *   说明老网关仍在服务；国际站 `https://api.minimax.io/v1`）。两站独立控制台、各自建钥
 *   （M Plan 套餐 Key 与按量 Key 不互通——套餐本轮不做，记 KB 30）；不做跨站回落
 *   （回落只会制造困惑的 401，腾讯云套餐先例）；
 * - 输出上限：官方参数名 **`max_completion_tokens`**（`max_tokens` 已废弃——发了会告警/失效）；
 *   官方推荐输出 131,072（M4 硬上限 262,144；M3.1-Flash 524,288）；
 * - 思考参数：**只发 `reasoning_effort`**（取值 low | medium | high | xhigh | max；
 *   `none` 会 400——官方没有「关闭」开关，思考强制）；**不发 `thinking`**（`thinking:{type:"disabled"}`
 *   在 M4 / M3.1-Flash 上直接 400）；temperature 固定 1、top_p 固定 0.95（官方明示不要自定义，
 *   不发即固定值）；`reasoning_split` 在 M4 / M3.1-Flash 上不支持（发了会被忽略/400，不发）；
 *   不发 effort 即官方默认 `max`；
 * - `stream_options: { include_usage: true }` 官方支持：流式末块带 usage（含缓存命中）；
 * - 工具参数：OpenAI 方言参数表只有 `tools`（**无 `tool_choice`**）；多轮工具循环必须回传
 *   完整 assistant message（含 `reasoning_content` + `tool_calls`）——moonshot 同款，
 *   r1-format.ts 的 addReasoningContent(attachToAllToolCalls) 正好是该口径；
 * - usage：`prompt_tokens` / `completion_tokens` / `total_tokens` +
 *   `prompt_tokens_details.cached_tokens`（缓存命中）+ `base_resp.status_code`（业务码）。
 */

/** 国内站（默认）。控制台 platform.minimax.cn（旧 platform.minimaxi.com 302 到 .cn，2026-12-07 实测）。 */
export const MINIMAX_CN_BASE_URL = "https://api.minimax.cn/v1"
/** 国际站。控制台 platform.minimax.io。 */
export const MINIMAX_INTL_BASE_URL = "https://api.minimax.io/v1"

/** 国内站控制台建钥页（API Key 管理入口）。 */
export const MINIMAX_CN_CONSOLE_URL = "https://platform.minimax.cn"
/** 国际站控制台建钥页。 */
export const MINIMAX_INTL_CONSOLE_URL = "https://platform.minimax.io"
/** 文档入口（OpenAI 兼容 chat completions 说明）。 */
export const MINIMAX_DOCS_URL = "https://platform.minimax.cn/docs"

/** 默认国内站（用户在大陆网络；国际入口走 .io 站须换 Key）。 */
export const MINIMAX_DEFAULT_API_LINE: MinimaxApiLine = "china"

export type MinimaxApiLine = "china" | "intl"

/** 入口 → 基址；undefined / 非法值回落默认（国内站）。设置页下拉与请求侧共用。 */
export function minimaxBaseUrlForLine(line: string | undefined): string {
	return line === "intl" ? MINIMAX_INTL_BASE_URL : MINIMAX_CN_BASE_URL
}

/** 入口 → 建钥页（两站独立控制台；换站必须换 Key）。 */
export function minimaxConsoleUrlForLine(line: string | undefined): string {
	return line === "intl" ? MINIMAX_INTL_CONSOLE_URL : MINIMAX_CN_CONSOLE_URL
}

/**
 * 思考档位门控（纯函数）。
 *
 * - 仅**内置清单已知**的模型发 `reasoning_effort`：未知 id（在线同步/手填）不发明知参数，
 *   交给官方默认 max（moonshot 同款防 400 策略）；
 * - `none` / 未设置 / 非法值 → 不发（官方无关闭开关，发 `none` 直接 400；不发即默认 max）；
 * - 合法档位原样发：low | medium | high | xhigh | max（共用存储位取值域含 none/xhigh，
 *   这里单点收敛，webview 档位选择器与请求侧共用本判据）。
 */
export function minimaxThinkingParam(effort: string | undefined, modelId: string): { reasoning_effort?: string } {
	if (resolveMinimaxModelId(modelId) === undefined) {
		return {}
	}
	const normalized = (effort ?? "").trim().toLowerCase()
	const allowed = ["low", "medium", "high", "xhigh", "max"]
	if (!allowed.includes(normalized)) {
		return {}
	}
	return { reasoning_effort: normalized }
}

/**
 * 请求体类型：SDK 原型 + 官方扩展字段。
 * - `reasoning_effort`：SDK 联合类型里没有 xhigh / max → 放宽成 string（bigmodel 同款单点 cast）；
 * - `max_completion_tokens` / `stream_options` 均为 SDK 标准字段，直接用。
 */
export type MinimaxChatParams = OpenAI.Chat.ChatCompletionCreateParamsStreaming & {
	reasoning_effort?: string
}

export interface MinimaxRequestInput {
	model: string
	messages: OpenAI.Chat.ChatCompletionMessageParam[]
	maxCompletionTokens?: number
	/** 已算好的思考参数（minimaxThinkingParam 产出；`{}` 表示不发送）。 */
	thinkingParam?: { reasoning_effort?: string }
	/** 只传 tools 数组（官方 OpenAI 方言无 tool_choice / parallel_tool_calls）。 */
	tools?: OpenAI.Chat.ChatCompletionTool[]
}

/**
 * 构造 MiniMax 请求体（纯函数，单测直接调用）。
 *
 * 守的点：
 * - 输出上限用官方参数名 `max_completion_tokens`（⛔ max_tokens 已废弃）；
 * - **只发 `tools`**：官方 OpenAI 方言参数表没有 tool_choice / parallel_tool_calls，
 *   getOpenAIToolParams 产出的多余字段在这里兜掉（上游改动静默回归也拦得住）；
 * - 发 `stream_options.include_usage`：官方支持，流式末块才有 usage（成本显示依赖它）；
 * - ⛔ 不发 thinking / temperature / top_p（见文件头，发了轻则忽略重则 400）。
 */
export function buildMinimaxParams(input: MinimaxRequestInput): MinimaxChatParams {
	const params: MinimaxChatParams = {
		model: input.model,
		messages: input.messages,
		stream: true,
		stream_options: { include_usage: true },
	}
	if (input.thinkingParam?.reasoning_effort) {
		// 单点 cast：官方档位含 xhigh / max，SDK 联合类型没有（bigmodel/tencent 同款，仅此一处放宽）
		params.reasoning_effort = input.thinkingParam.reasoning_effort as MinimaxChatParams["reasoning_effort"]
	}
	if (input.tools && input.tools.length > 0) {
		params.tools = input.tools
	}
	if (input.maxCompletionTokens && input.maxCompletionTokens > 0) {
		params.max_completion_tokens = input.maxCompletionTokens
	}
	return params
}

/** 该模型是否按「内置清单已知」处理（handler 的思考回传门控与其共用判据）。 */
export function isKnownMinimaxModelId(modelId: string): boolean {
	return resolveMinimaxModelId(modelId) !== undefined
}

/**
 * MiniMax 单次请求费用（人民币元）。
 *
 * 口径与 Tencent/Moonshot/SiliconFlow 相同：hit×命中价 + miss×未命中价 + out×输出价，元/百万 tokens。
 * 国际入口沿用国内人民币价估算（Moonshot 先例；官方美元价记 KB 30，不做双档换汇）。
 */
export function calculateMinimaxCost(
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
 * 官方口径：`prompt_tokens_details.cached_tokens`（命中）；miss = prompt − hit。
 * 顶层没有 tencent 式的独立 miss 字段。`base_resp.status_code` 是业务码（0 = 正常），
 * 但本仓 v1 不据业务码判错；流式下该字段是否出现、非零的语义均未实测（KB 30 §30.6），
 * 这里只管缓存两档。
 */
export function splitMinimaxCacheTokens(
	usage: OpenAI.Chat.ChatCompletionChunk["usage"] & { base_resp?: { status_code?: number } },
): { cacheHitTokens: number; cacheMissTokens: number } {
	const promptTokens = Math.max(0, usage?.prompt_tokens || 0)
	const hit = Math.max(0, Math.min(promptTokens, usage?.prompt_tokens_details?.cached_tokens ?? 0))
	const miss = Math.max(0, promptTokens - hit)
	return { cacheHitTokens: hit, cacheMissTokens: miss }
}

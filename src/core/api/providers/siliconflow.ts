/**
 * 硅基流动（SiliconFlow）请求 handler：OpenAI 兼容协议，国内/国际双入口（api_line 下拉）。
 *
 * 与 TencentHandler 的结构差异（事实来源见 @/shared/siliconflow-request 头注）：
 * - v1 不发任何思考参数（enable_thinking / thinking_budget / reasoning_effort 都不碰），
 *   也不回传历史 reasoning_content——各模型思考默认与多轮回传范围官方无明文，
 *   发明知参数可能 400，交给官方默认（KB 29 登记了三项待真实 Key 对账的点）；
 * - 输出夹紧按官方 10k 余量口径 + bigmodel 同式 4K 下限（clampSiliconflowOutputTokens），
 *   输入估算剥图片 base64（estimateSiliconflowPromptTokens）；
 * - 计价：标准价静态估算（hit×缓存价 + miss×输入价 + out×输出价），谷段半价不进代码；
 * - usage 三处缓存口径并存，splitSiliconflowCacheTokens 单点归一。
 */

import type { ModelInfo } from "@shared/api"
import OpenAI from "openai"
import type { ChatCompletionTool } from "openai/resources/chat/completions"
import { ClineStorageMessage } from "@/shared/messages/content"
import { createOpenAIClient } from "@/shared/net"
import { getSiliconflowModelInfo, siliconflowDefaultModelId } from "@/shared/siliconflow-models"
import {
	buildSiliconflowParams,
	calculateSiliconflowCost,
	clampSiliconflowOutputTokens,
	estimateSiliconflowPromptTokens,
	siliconflowBaseUrlForLine,
	siliconflowConsoleUrlForLine,
	splitSiliconflowCacheTokens,
} from "@/shared/siliconflow-request"
import { ApiHandler, CommonApiHandlerOptions } from "../index"
import { withRetry } from "../retry"
import { convertToOpenAiMessages } from "../transform/openai-format"
import { ApiStream } from "../transform/stream"
import { getOpenAIToolParams, ToolCallProcessor } from "../transform/tool-call-processor"

// 基址常量统一放 @/shared/siliconflow-request：设置页与这里必须用同一份。
export { SILICONFLOW_CN_BASE_URL, SILICONFLOW_INTL_BASE_URL } from "@/shared/siliconflow-request"

interface SiliconflowHandlerOptions extends CommonApiHandlerOptions {
	siliconflowApiKey?: string
	apiModelId?: string
	siliconflowModelInfo?: ModelInfo
	/** 入口下拉值（"china" | "intl"）；undefined 回落默认国内站。 */
	apiLine?: string
}

export class SiliconflowHandler implements ApiHandler {
	private options: SiliconflowHandlerOptions
	private client: OpenAI | undefined
	/** 上一轮真实 usage 总量（输入+输出），供下一轮预估输入预算（bigmodel #57 / tencent #274 同款）。 */
	private lastRoundTokens: number | undefined

	constructor(options: SiliconflowHandlerOptions) {
		this.options = options
	}

	private get baseUrl(): string {
		return siliconflowBaseUrlForLine(this.options.apiLine)
	}

	private ensureClient(): OpenAI {
		if (!this.client) {
			const apiKey = this.options.siliconflowApiKey?.trim()
			if (!apiKey) {
				// 建钥页按入口走（两站独立控制台，#286：国际站不再误指国内站）
				throw new Error(`SiliconFlow API key is required (${siliconflowConsoleUrlForLine(this.options.apiLine)})`)
			}
			try {
				this.client = createOpenAIClient({ baseURL: this.baseUrl, apiKey })
			} catch (error) {
				throw new Error(`Error creating SiliconFlow client: ${error instanceof Error ? error.message : error}`)
			}
		}
		return this.client
	}

	@withRetry()
	async *createMessage(systemPrompt: string, messages: ClineStorageMessage[], tools?: ChatCompletionTool[]): ApiStream {
		const client = this.ensureClient()
		const model = this.getModel()

		const convertedMessages = convertToOpenAiMessages(messages)
		const openAiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
			{ role: "system", content: systemPrompt },
			...convertedMessages,
		]

		// 输入估算（#283）：文本照 bigmodel 粗估（序列化字符数/2），图片块剥掉 base64 数据 URL
		// 后按张计固定估算；再与上一轮真实 usage 取 max（tencent #274 同款——真实输入量比字符
		// 粗估可靠，下一轮的预算夹紧不该被粗估的低估骗过）。
		const estimatedPromptTokens = Math.max(estimateSiliconflowPromptTokens(openAiMessages), this.lastRoundTokens ?? 0)
		const params = buildSiliconflowParams({
			model: model.id,
			messages: openAiMessages,
			maxTokens: clampSiliconflowOutputTokens({
				// ModelInfo 类型上两字段可选（未知模型可能只有用户手填的子集）：缺省给保守值兜底
				maxTokens: model.info.maxTokens ?? 65_536,
				contextWindow: model.info.contextWindow ?? 131_072,
				estimatedPromptTokens,
			}),
			toolParams: getOpenAIToolParams(tools),
		})

		const stream = await client.chat.completions.create(params)

		const toolCallProcessor = new ToolCallProcessor()
		// 兼容端点可能在多个 chunk 重复回传「累计」usage，消费端按 += 累加——只记最后一帧，
		// 流结束后产出一次（08 #284，tencent 同款）。
		let finalUsage: OpenAI.Chat.ChatCompletionChunk["usage"] | undefined

		for await (const chunk of stream) {
			const delta = chunk.choices?.[0]?.delta
			if (delta?.content) {
				yield {
					type: "text",
					text: delta.content,
				}
			}

			// 思考模型若自行吐 reasoning_content，照常透传给上层显示（只是显示，不是回传历史）。
			if (delta && "reasoning_content" in delta && delta.reasoning_content) {
				yield {
					type: "reasoning",
					reasoning: (delta.reasoning_content as string | undefined) || "",
				}
			}

			if (delta?.tool_calls) {
				yield* toolCallProcessor.processToolCallDeltas(delta.tool_calls)
			}

			if (chunk.usage) {
				finalUsage = chunk.usage
			}
		}

		if (finalUsage) {
			const { cacheHitTokens, cacheMissTokens: splitMiss } = splitSiliconflowCacheTokens(finalUsage)
			const promptTokens = finalUsage.prompt_tokens || 0
			const outputTokens = finalUsage.completion_tokens || 0
			// miss 兜底口径是 prompt − hit；顶层 miss 与回退值取小，防脏数据把 miss 抬过 prompt
			const cacheMissTokens = Math.min(splitMiss, Math.max(0, promptTokens - cacheHitTokens))
			// 记住本轮总量（输入+输出），供下一轮预估输入预算（#283，bigmodel #57 同款）
			this.lastRoundTokens = promptTokens + outputTokens
			yield {
				type: "usage",
				inputTokens: 0,
				outputTokens,
				cacheReadTokens: cacheHitTokens,
				cacheWriteTokens: cacheMissTokens,
				totalCost: calculateSiliconflowCost(model.id, model.info, cacheHitTokens, cacheMissTokens, outputTokens),
			}
		}
	}

	getModel(): { id: string; info: ModelInfo } {
		const fallback = siliconflowDefaultModelId
		const infoOf = (id: string) => getSiliconflowModelInfo(id, this.options.siliconflowModelInfo)

		const modelId = this.options.apiModelId
		if (modelId) {
			// 未知但非空的 id：保留用户选的 id（官方可能新增模型 / 在线同步回来的新 id），元数据保守值
			return { id: modelId, info: infoOf(modelId) }
		}
		return { id: fallback, info: infoOf(fallback) }
	}
}

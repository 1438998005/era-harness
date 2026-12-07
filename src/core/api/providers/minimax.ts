/**
 * MiniMax 请求 handler：OpenAI 兼容协议，国内/国际双入口（api_line 下拉）。
 *
 * 与 SiliconflowHandler 的结构差异（事实来源见 @/shared/minimax-request 头注）：
 * - **多轮回传 reasoning_content**：官方要求多轮工具循环回传完整 assistant message
 *   （含 reasoning_content + tool_calls）——moonshot 同款，addReasoningContent(attachToAllToolCalls)
 *   正好是该口径；仅内置清单内的模型启用（shouldAttachMinimaxReasoning 门控）；
 * - 思考档位只发 `reasoning_effort`（low|medium|high|xhigh|max；none / 未设不发即默认 max）；
 *   ⛔ 不发 thinking / temperature / top_p（M4 / M3.1-Flash 上 thinking disabled 直接 400）；
 * - 输出上限用 `max_completion_tokens`（max_tokens 已废弃）；清单值即官方推荐 131,072，
 *   不做输入估算夹紧（窗口 1M ≫ 输出 131K，超限交给 Task 层截断重试）；
 * - 发 `stream_options.include_usage`：官方支持，流式末块带 usage；
 * - 计价：国内人民币静态价估算（国际入口沿用同价，Moonshot 先例）；
 *   缓存两档 splitMinimaxCacheTokens 单点归一（cached_tokens 命中、miss = prompt − hit）。
 */

import type { ModelInfo } from "@shared/api"
import OpenAI from "openai"
import type { ChatCompletionTool } from "openai/resources/chat/completions"
import { ClineStorageMessage } from "@/shared/messages/content"
import { getMinimaxModelInfo, minimaxDefaultModelId } from "@/shared/minimax-models"
import {
	buildMinimaxParams,
	calculateMinimaxCost,
	isKnownMinimaxModelId,
	minimaxBaseUrlForLine,
	minimaxConsoleUrlForLine,
	minimaxThinkingParam,
	splitMinimaxCacheTokens,
} from "@/shared/minimax-request"
import { createOpenAIClient } from "@/shared/net"
import { ApiHandler, CommonApiHandlerOptions } from "../index"
import { withRetry } from "../retry"
import { convertToOpenAiMessages } from "../transform/openai-format"
import { addReasoningContent } from "../transform/r1-format"
import { ApiStream } from "../transform/stream"
import { getOpenAIToolParams, ToolCallProcessor } from "../transform/tool-call-processor"

// 基址常量统一放 @/shared/minimax-request：设置页与这里必须用同一份。
export { MINIMAX_CN_BASE_URL, MINIMAX_INTL_BASE_URL } from "@/shared/minimax-request"

interface MinimaxHandlerOptions extends CommonApiHandlerOptions {
	minimaxApiKey?: string
	apiModelId?: string
	minimaxModelInfo?: ModelInfo
	/** 入口下拉值（"china" | "intl"）；undefined 回落默认国内站。 */
	apiLine?: string
	/** 思考强度档位（共用 reasoningEffort 存储位）；none / 未设不发，交给官方默认 max。 */
	reasoningEffort?: string
}

export class MinimaxHandler implements ApiHandler {
	private options: MinimaxHandlerOptions
	private client: OpenAI | undefined

	constructor(options: MinimaxHandlerOptions) {
		this.options = options
	}

	/** 按设置页入口下拉选官方基址（与在线同步、控制台链接同一判据）。 */
	private get baseUrl(): string {
		return minimaxBaseUrlForLine(this.options.apiLine)
	}

	private ensureClient(): OpenAI {
		if (!this.client) {
			const apiKey = this.options.minimaxApiKey?.trim()
			if (!apiKey) {
				// 建钥页按入口走（两站独立控制台；换站必须换 Key）
				throw new Error(`MiniMax API key is required (${minimaxConsoleUrlForLine(this.options.apiLine)})`)
			}
			try {
				this.client = createOpenAIClient({ baseURL: this.baseUrl, apiKey })
			} catch (error) {
				throw new Error(`Error creating MiniMax client: ${error instanceof Error ? error.message : error}`)
			}
		}
		return this.client
	}

	@withRetry()
	async *createMessage(systemPrompt: string, messages: ClineStorageMessage[], tools?: ChatCompletionTool[]): ApiStream {
		const client = this.ensureClient()
		const model = this.getModel()

		// 思考档位：仅内置清单内的模型发送（未知 id 不发明知参数，moonshot 同款）；none/未设不发。
		const thinkingParam = minimaxThinkingParam(this.options.reasoningEffort, model.id)

		// 历史 reasoning_content 回传：官方要求多轮工具循环回传完整 assistant message——
		// 当前轮（最后一条 user 之后）assistant 一律附加 + 历史轮带 tool_calls 的 assistant
		// 附加（addReasoningContent attachToAllToolCalls 口径，moonshot #234 同款）。
		const convertedMessages = convertToOpenAiMessages(messages)
		const openAiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
			{ role: "system", content: systemPrompt },
			...this.prepareMessages(convertedMessages, messages),
		]

		// 工具参数只留 tools（官方 OpenAI 方言无 tool_choice / parallel_tool_calls，buildMinimaxParams 兜底）
		const { tools: toolsOnly } = getOpenAIToolParams(tools)
		const params = buildMinimaxParams({
			model: model.id,
			messages: openAiMessages,
			maxCompletionTokens: model.info.maxTokens,
			thinkingParam,
			tools: toolsOnly,
		})

		const stream = await client.chat.completions.create(params)

		const toolCallProcessor = new ToolCallProcessor()
		// 兼容端点可能在多个 chunk 重复回传「累计」usage，消费端按 += 累加——只记最后一帧，
		// 流结束后产出一次（tencent/siliconflow 同款）。
		let finalUsage: OpenAI.Chat.ChatCompletionChunk["usage"] | undefined

		for await (const chunk of stream) {
			const delta = chunk.choices?.[0]?.delta
			if (delta?.content) {
				yield {
					type: "text",
					text: delta.content,
				}
			}

			// 思考内容照常透传给上层显示（只是显示，回传历史走 prepareMessages）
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
			const { cacheHitTokens, cacheMissTokens } = splitMinimaxCacheTokens(finalUsage)
			const outputTokens = finalUsage.completion_tokens || 0
			yield {
				type: "usage",
				inputTokens: 0,
				outputTokens,
				cacheReadTokens: cacheHitTokens,
				cacheWriteTokens: cacheMissTokens,
				totalCost: calculateMinimaxCost(model.id, model.info, cacheHitTokens, cacheMissTokens, outputTokens),
			}
		}
	}

	/**
	 * 历史思考回传的接线（与 MoonshotHandler.prepareMessages 同位置语义）：
	 * 判据在 @/shared/minimax-request（isKnownMinimaxModelId，按内置清单），
	 * 附加策略是 attachToAllToolCalls——实际口径（r1-format.ts 实现）：当前轮全部
	 * assistant + 历史轮带 tool_calls 的 assistant，普通历史 assistant 不回传
	 * （官方「多轮工具循环须回传完整 assistant message」的完整口径待真实 Key 回放确认，
	 * KB 30 待对账，确认前不扩判据）。单独成函数是为了让测试能从这里钉住接线。
	 */
	private prepareMessages(
		openAiMessages: OpenAI.Chat.ChatCompletionMessageParam[],
		originalMessages: ClineStorageMessage[],
	): OpenAI.Chat.ChatCompletionMessageParam[] {
		if (!isKnownMinimaxModelId(this.getModel().id)) {
			return openAiMessages
		}
		return addReasoningContent(openAiMessages, originalMessages, { attachToAllToolCalls: true })
	}

	getModel(): { id: string; info: ModelInfo } {
		const modelId = this.options.apiModelId
		if (modelId) {
			// 在线同步回来的新 id 不在内置清单里：保留用户选的 id（否则请求会被悄悄改回默认模型），
			// 元数据缺失时用默认档的保守值（计价字段已剥）。
			return { id: modelId, info: getMinimaxModelInfo(modelId, this.options.minimaxModelInfo) }
		}
		return { id: minimaxDefaultModelId, info: getMinimaxModelInfo(minimaxDefaultModelId, this.options.minimaxModelInfo) }
	}
}

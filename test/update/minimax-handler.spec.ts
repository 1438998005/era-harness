import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type OpenAI from "openai"

// MiniMax handler 级行为回归（2026-12-07，KB 08 #288；siliconflow-handler.spec.ts 同款拆分）。
// 假客户端经 Reflect.set(handler, "client", fake) 注入（ensureClient 对已存在的 this.client
// 直接复用），baseUrl / prepareMessages 私有成员经 Reflect 读取——源码不为测试开口子。
// 锁点：getModel 归属（默认档 / 已知 id 官方元数据 / 未知 id 保留并剥价）、双入口基址、
// 缺 Key 明确报错（建钥页按入口）、请求参数（max_completion_tokens / stream_options /
// 只发 tools / 思考档位按 effort）、多轮 reasoning_content 回传（内置清单门控 +
// attachToAllToolCalls 口径）、usage 两档拆分与金额（splitMinimaxCacheTokens 单点归一）。

import { MinimaxHandler } from "../../src/core/api/providers/minimax"
import type { ClineStorageMessage } from "../../src/shared/messages/content"
import { getMinimaxModelInfo, minimaxDefaultModelId } from "../../src/shared/minimax-models"
import { calculateMinimaxCost, MINIMAX_CN_BASE_URL, MINIMAX_INTL_BASE_URL } from "../../src/shared/minimax-request"

interface ChunkShape {
	content?: string
	reasoning?: string
	usage?: OpenAI.Chat.ChatCompletionChunk["usage"]
}

/** 假 OpenAI 客户端：记录 create 的请求体，按脚本吐 chunk。 */
function fakeClient(chunks: ChunkShape[]) {
	const created: OpenAI.Chat.ChatCompletionCreateParamsStreaming[] = []
	const client = {
		chat: {
			completions: {
				create: async (params: OpenAI.Chat.ChatCompletionCreateParamsStreaming) => {
					created.push(params)
					return (async function* () {
						for (const chunk of chunks) {
							yield {
								choices: [{ delta: { content: chunk.content, reasoning_content: chunk.reasoning } }],
								usage: chunk.usage,
							} as OpenAI.Chat.ChatCompletionChunk
						}
					})()
				},
			},
		},
	}
	return { client: client as unknown as OpenAI, created }
}

const USER_MESSAGES = [{ role: "user", content: [{ type: "text", text: "hi" }] }] as ClineStorageMessage[]

async function collect(
	handler: MinimaxHandler,
	chunks: ChunkShape[],
	messages: ClineStorageMessage[] = USER_MESSAGES,
	tools?: never,
) {
	const { client, created } = fakeClient(chunks)
	Reflect.set(handler, "client", client)
	const stream: unknown[] = []
	for await (const item of handler.createMessage("sys", messages, tools)) {
		stream.push(item)
	}
	return { stream, created }
}

interface UsageEventShape {
	type: "usage"
	inputTokens: number
	outputTokens: number
	cacheReadTokens: number
	cacheWriteTokens: number
	totalCost: number
}

function usageEvent(stream: unknown[]): UsageEventShape {
	const usage = stream.find((item) => (item as { type: string }).type === "usage") as UsageEventShape | undefined
	assert.ok(usage, "流里必须有 usage 事件（stream_options.include_usage 已发，末块带 usage）")
	return usage
}

/** 一轮带 usage 的脚本：1000 输入（200 命中，官方 prompt_tokens_details 口径）+ 300 输出。 */
const USAGE_CHUNKS: ChunkShape[] = [
	{ content: "答" },
	{
		usage: {
			prompt_tokens: 1000,
			completion_tokens: 300,
			prompt_tokens_details: { cached_tokens: 200 },
		} as OpenAI.Chat.ChatCompletionChunk["usage"],
	},
]

describe("MiniMax handler：getModel 与基址", () => {
	it("默认档 MiniMax-M3.1-Flash（官方元数据）；已知 id 一律以官方数据为准", () => {
		const handler = new MinimaxHandler({})
		assert.equal(handler.getModel().id, minimaxDefaultModelId)
		assert.equal(handler.getModel().id, "MiniMax-M3.1-Flash")
		assert.equal(handler.getModel().info.contextWindow, 1_000_000)
		assert.equal(handler.getModel().info.maxTokens, 131_072)

		const known = new MinimaxHandler({ apiModelId: "MiniMax-M4" })
		assert.equal(known.getModel().id, "MiniMax-M4")
		assert.equal(known.getModel().info.outputPrice, 20)
	})

	it("未知 id 保留原值并剥计价字段（在线同步回来的新模型不标错价）", () => {
		const handler = new MinimaxHandler({ apiModelId: "vendor/brand-new", minimaxModelInfo: { maxTokens: 32_768 } })
		const model = handler.getModel()
		assert.equal(model.id, "vendor/brand-new")
		assert.equal(model.info.maxTokens, 32_768)
		assert.equal(model.info.outputPrice, undefined)
		assert.equal(model.info.cacheWritesPrice, undefined)
	})

	it("baseUrl：未选/china → 国内站；intl → 国际站（私有 getter 经 Reflect.get 读）", () => {
		assert.equal(Reflect.get(new MinimaxHandler({}), "baseUrl"), MINIMAX_CN_BASE_URL)
		assert.equal(Reflect.get(new MinimaxHandler({ apiLine: "china" }), "baseUrl"), MINIMAX_CN_BASE_URL)
		assert.equal(Reflect.get(new MinimaxHandler({ apiLine: "intl" }), "baseUrl"), MINIMAX_INTL_BASE_URL)
	})

	it("缺 Key：明确报缺（不回落 OpenAI 兼容等别的槽）；提示按入口给建钥页", async () => {
		await assert.rejects(new MinimaxHandler({}).createMessage("sys", USER_MESSAGES).next(), /MiniMax API key is required/)
		await assert.rejects(
			new MinimaxHandler({ apiLine: "intl" }).createMessage("sys", USER_MESSAGES).next(),
			/platform\.minimax\.io/,
		)
		await assert.rejects(new MinimaxHandler({}).createMessage("sys", USER_MESSAGES).next(), /platform\.minimax\.cn/)
	})
})

describe("MiniMax handler：请求参数与思考档位", () => {
	it("请求体：max_completion_tokens 官方参数名 + stream_options.include_usage；思考档位按 effort 落顶层", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash", reasoningEffort: "xhigh" })
		const { created } = await collect(handler, [{ content: "答" }])
		const params = created[0] as never as { max_completion_tokens?: number; reasoning_effort?: string }
		assert.equal(params.max_completion_tokens, 131_072, "清单值即官方推荐输出")
		assert.equal(params.reasoning_effort, "xhigh", "官方档位原样发（xhigh 合法，无需映射）")
		assert.deepEqual((created[0] as never as { stream_options?: unknown }).stream_options, { include_usage: true })
	})

	it("none / 未设 effort 不发 reasoning_effort（官方默认 max）；未知 id 档位被门控吞掉", async () => {
		const off = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash", reasoningEffort: "none" })
		const { created: createdOff } = await collect(off, [{ content: "答" }])
		assert.equal("reasoning_effort" in (createdOff[0] as never as Record<string, unknown>), false)

		const unknown = new MinimaxHandler({ apiModelId: "vendor/brand-new", reasoningEffort: "high" })
		const { created: createdUnknown } = await collect(unknown, [{ content: "答" }])
		assert.equal(
			"reasoning_effort" in (createdUnknown[0] as never as Record<string, unknown>),
			false,
			"未知 id 不发明知参数（moonshot 同款防 400）",
		)
	})

	it("工具参数只发 tools：getOpenAIToolParams 的 tool_choice / parallel_tool_calls 被兜掉", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash" })
		const tools = [{ type: "function", function: { name: "read_file", description: "d", parameters: {} } }] as never
		const { created } = await collect(handler, [{ content: "答" }], USER_MESSAGES, tools)
		const params = created[0] as never as { tools?: unknown[]; tool_choice?: unknown }
		assert.equal(params.tools?.length, 1)
		assert.equal(params.tool_choice, undefined, "官方 OpenAI 方言参数表没有 tool_choice")
	})
})

describe("MiniMax handler：reasoning_content 回传", () => {
	/** 历史 assistant 带思考块（无 user 消息 → 全部算当前轮，addReasoningContent 必附加）。 */
	const ASSISTANT_WITH_THINKING = [
		{ role: "assistant", content: [{ type: "thinking", thinking: "因为X所以Y" }] },
	] as ClineStorageMessage[]

	it("内置清单内的模型：assistant 思考块回传为 reasoning_content（官方要求多轮回传完整 assistant）", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash" })
		const { created } = await collect(handler, [{ content: "答" }], ASSISTANT_WITH_THINKING)
		const assistant = (created[0] as never as { messages: { role: string; reasoning_content?: string }[] }).messages.find(
			(m) => m.role === "assistant",
		)
		assert.ok(assistant, "assistant 消息必须还在")
		assert.equal(assistant.reasoning_content, "因为X所以Y")
	})

	it("未知 id 不回传（shouldAttachMinimaxReasoning 门控：新模型的回传约定未证实）", async () => {
		const handler = new MinimaxHandler({ apiModelId: "vendor/brand-new" })
		const { created } = await collect(handler, [{ content: "答" }], ASSISTANT_WITH_THINKING)
		const assistant = (created[0] as never as { messages: { role: string; reasoning_content?: string }[] }).messages.find(
			(m) => m.role === "assistant",
		)
		assert.equal(assistant?.reasoning_content, undefined)
	})

	it("思考内容本身照常透传为 reasoning 事件（只是显示，不是回传历史）", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash" })
		const { stream } = await collect(handler, [{ reasoning: "推演中", content: "答" }])
		const reasoning = stream.find((item) => (item as { type: string }).type === "reasoning") as
			| { reasoning: string }
			| undefined
		assert.equal(reasoning?.reasoning, "推演中")
	})
})

describe("MiniMax handler：usage 与金额", () => {
	it("usage 两档拆分与金额：与 calculateMinimaxCost 同参一致", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash" })
		const { stream } = await collect(handler, USAGE_CHUNKS)
		const usage = usageEvent(stream)
		const info = getMinimaxModelInfo("MiniMax-M3.1-Flash")
		assert.equal(usage.cacheReadTokens, 200)
		assert.equal(usage.cacheWriteTokens, 800, "miss = prompt − hit（官方无独立 miss 字段）")
		assert.equal(usage.outputTokens, 300)
		assert.equal(usage.totalCost, calculateMinimaxCost("MiniMax-M3.1-Flash", info, 200, 800, 300))
		assert.ok(usage.totalCost > 0)
	})

	it("兼容端点多块重复回传累计 usage 时只产出一次（取最后一帧）", async () => {
		const handler = new MinimaxHandler({ apiModelId: "MiniMax-M3.1-Flash" })
		const doubleFrames: ChunkShape[] = [
			{ content: "答" },
			{
				usage: {
					prompt_tokens: 500,
					completion_tokens: 100,
					prompt_tokens_details: { cached_tokens: 100 },
				} as OpenAI.Chat.ChatCompletionChunk["usage"],
			},
			{ content: "继续" },
			{
				usage: {
					prompt_tokens: 1000,
					completion_tokens: 300,
					prompt_tokens_details: { cached_tokens: 200 },
				} as OpenAI.Chat.ChatCompletionChunk["usage"],
			},
		]
		const { stream } = await collect(handler, doubleFrames)
		const events = stream.filter((item) => (item as { type: string }).type === "usage")
		assert.equal(events.length, 1, "消费端按 += 累加 token，逐块产出会把用量翻倍")
		const usage = events[0] as UsageEventShape
		assert.equal(usage.cacheReadTokens, 200)
		assert.equal(usage.outputTokens, 300)
	})
})

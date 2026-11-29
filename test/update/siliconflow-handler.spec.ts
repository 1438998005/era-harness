import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type OpenAI from "openai"

// 硅基流动 handler 级行为回归（2026-11-28，KB 08 #281；tencent-handler.spec.ts 同款拆分）。
// 假客户端经 Reflect.set(handler, "client", fake) 注入（ensureClient 对已存在的 this.client
// 直接复用），baseUrl 私有 getter 经 Reflect.get 读取——源码不为测试开口子。
// 锁四类点：getModel 归属（默认档 / 已知 id 官方元数据 / 未知 id 保留并剥价）、双入口基址、
// 缺 Key 明确报错、usage 三档拆分与金额（与 calculateSiliconflowCost 同参一致）＋
// 请求侧 max_tokens 夹紧（10k 余量，普通输入发目录值）。

import { SiliconflowHandler } from "../../src/core/api/providers/siliconflow"
import type { ClineStorageMessage } from "../../src/shared/messages/content"
import { getSiliconflowModelInfo, siliconflowDefaultModelId } from "../../src/shared/siliconflow-models"
import {
	calculateSiliconflowCost,
	SILICONFLOW_CN_BASE_URL,
	SILICONFLOW_INTL_BASE_URL,
} from "../../src/shared/siliconflow-request"

interface ChunkShape {
	content?: string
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
								choices: [{ delta: { content: chunk.content } }],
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

async function collect(handler: SiliconflowHandler, chunks: ChunkShape[], messages: ClineStorageMessage[] = USER_MESSAGES) {
	const { client, created } = fakeClient(chunks)
	Reflect.set(handler, "client", client)
	const stream: unknown[] = []
	for await (const item of handler.createMessage("sys", messages)) {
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
	assert.ok(usage, "流里必须有 usage 事件（兼容端点可能重复回传累计 usage，handler 只在流结束产出一次）")
	return usage
}

/** 一轮带 usage 的脚本：1000 输入（200 命中）+ 300 输出（顶层 prompt_cache_hit/miss_tokens 口径）。 */
const USAGE_CHUNKS: ChunkShape[] = [
	{ content: "答" },
	{
		usage: {
			prompt_tokens: 1000,
			completion_tokens: 300,
			prompt_cache_hit_tokens: 200,
			prompt_cache_miss_tokens: 800,
		} as OpenAI.Chat.ChatCompletionChunk["usage"],
	},
]

/** 大行文本：序列化后 ~200 万字符 → 粗估 ~100 万输入 token（默认档窗口 1M，触发预算夹紧）。 */
const BIG_MESSAGES = [{ role: "user", content: [{ type: "text", text: "x".repeat(2_000_000) }] }] as ClineStorageMessage[]

describe("硅基流动 handler：getModel 与基址", () => {
	it("默认档 deepseek-ai/DeepSeek-V4.1-Flash（官方元数据）；已知 id 一律以官方数据为准", () => {
		const handler = new SiliconflowHandler({})
		assert.equal(handler.getModel().id, siliconflowDefaultModelId)
		assert.equal(handler.getModel().info.name, "DeepSeek V4.1 Flash（硅基流动）")
		assert.equal(handler.getModel().info.contextWindow, 1_048_576)

		const known = new SiliconflowHandler({ apiModelId: "zai-org/GLM-5.3-Flash" })
		assert.equal(known.getModel().id, "zai-org/GLM-5.3-Flash")
		assert.equal(known.getModel().info.outputPrice, 2.8)
	})

	it("未知 id 保留原值并剥计价字段（在线同步回来的新模型不标错价）", () => {
		const handler = new SiliconflowHandler({ apiModelId: "vendor/brand-new", siliconflowModelInfo: { maxTokens: 32_768 } })
		const model = handler.getModel()
		assert.equal(model.id, "vendor/brand-new")
		assert.equal(model.info.maxTokens, 32_768)
		assert.equal(model.info.outputPrice, undefined)
		assert.equal(model.info.cacheWritesPrice, undefined)
	})

	it("baseUrl：未选/china → 国内站；intl → 国际站（私有 getter 经 Reflect.get 读）", () => {
		assert.equal(Reflect.get(new SiliconflowHandler({}), "baseUrl"), SILICONFLOW_CN_BASE_URL)
		assert.equal(Reflect.get(new SiliconflowHandler({ apiLine: "china" }), "baseUrl"), SILICONFLOW_CN_BASE_URL)
		assert.equal(Reflect.get(new SiliconflowHandler({ apiLine: "intl" }), "baseUrl"), SILICONFLOW_INTL_BASE_URL)
	})

	it("缺 Key：明确报缺（不回落 OpenAI 兼容等别的槽）", async () => {
		await assert.rejects(
			new SiliconflowHandler({}).createMessage("sys", USER_MESSAGES).next(),
			/SiliconFlow API key is required/,
		)
	})

	it("缺 Key 提示按入口给建钥页（#286：国际站不再误指国内站）", async () => {
		await assert.rejects(
			new SiliconflowHandler({ apiLine: "intl" }).createMessage("sys", USER_MESSAGES).next(),
			/cloud\.siliconflow\.com/,
		)
		await assert.rejects(new SiliconflowHandler({}).createMessage("sys", USER_MESSAGES).next(), /cloud\.siliconflow\.cn/)
	})
})

describe("硅基流动 handler：usage 与请求参数", () => {
	it("usage 三档拆分与金额：与 calculateSiliconflowCost 同参一致", async () => {
		const handler = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const { stream } = await collect(handler, USAGE_CHUNKS)
		const usage = usageEvent(stream)
		const info = getSiliconflowModelInfo("deepseek-ai/DeepSeek-V4.1-Flash")
		assert.equal(usage.cacheReadTokens, 200)
		assert.equal(usage.cacheWriteTokens, 800)
		assert.equal(usage.outputTokens, 300)
		assert.equal(usage.totalCost, calculateSiliconflowCost("deepseek-ai/DeepSeek-V4.1-Flash", info, 200, 800, 300))
		assert.ok(usage.totalCost > 0, "标准价下成本必须 > 0（免费档才有 0 元）")
	})

	it("免费档 usage 金额恒 0", async () => {
		const handler = new SiliconflowHandler({ apiModelId: "XingChenAGI/Xing4.1-Preview" })
		const { stream } = await collect(handler, USAGE_CHUNKS)
		assert.equal(usageEvent(stream).totalCost, 0)
	})

	it("兼容端点多块重复回传累计 usage 时只产出一次（取最后一帧，#284）", async () => {
		const handler = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const doubleFrames: ChunkShape[] = [
			{ content: "答" },
			{
				usage: {
					prompt_tokens: 500,
					completion_tokens: 100,
					prompt_cache_hit_tokens: 100,
					prompt_cache_miss_tokens: 400,
				} as OpenAI.Chat.ChatCompletionChunk["usage"],
			},
			{ content: "继续" },
			{
				usage: {
					prompt_tokens: 1000,
					completion_tokens: 300,
					prompt_cache_hit_tokens: 200,
					prompt_cache_miss_tokens: 800,
				} as OpenAI.Chat.ChatCompletionChunk["usage"],
			},
		]
		const { stream } = await collect(handler, doubleFrames)
		const events = stream.filter((item) => (item as { type: string }).type === "usage")
		assert.equal(events.length, 1, "消费端按 += 累加 token，逐块产出会把用量翻倍")
		const usage = events[0] as UsageEventShape
		assert.equal(usage.cacheReadTokens, 200, "取最后一帧的累计值")
		assert.equal(usage.cacheWriteTokens, 800)
		assert.equal(usage.outputTokens, 300)
	})

	it("普通输入按目录值发 max_tokens；大输入按预算夹紧（10k 余量）", async () => {
		const handler = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const { created } = await collect(handler, [{ content: "答" }])
		assert.equal(created[0]?.max_tokens, 65_536, "预算充裕时 max_tokens = 目录上限（官方只警告别顶到窗口上限）")

		const big = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const bigRun = await collect(big, [{ content: "答" }], BIG_MESSAGES)
		const clamped = bigRun.created[0]?.max_tokens as number | undefined
		assert.ok(clamped && clamped < 65_536, "大输入必须被预算夹紧")
		// 粗估 ~100 万输入 token → 预算 ≈ 窗口 − 估算 − 10k ≈ 3.8 万（粗估公式 chars/2，留 ±4k 松量）
		assert.ok(clamped >= 30_000 && clamped <= 42_000, `夹紧值应符合 窗口 − 预估输入 − 10k 余量，实际 ${clamped}`)
	})

	it("带图消息不计 base64（#283）：256K 窗 + 1MB 截图仍按目录值发 65,536", async () => {
		const withImage = [
			{
				role: "user",
				content: [
					{ type: "text", text: "看这张图" },
					{ type: "image_url", image_url: { url: `data:image/png;base64,${"A".repeat(1_000_000)}` } },
				],
			},
		] as unknown as ClineStorageMessage[]
		// Qwen3.8-27B：256K 窗、官方标注视觉输入（内置清单）
		const handler = new SiliconflowHandler({ apiModelId: "Qwen/Qwen3.8-27B" })
		const { created } = await collect(handler, [{ content: "答" }], withImage)
		assert.equal(created[0]?.max_tokens, 65_536, "旧估算会把 1MB base64 当 50 万 token，输出被夹成 0（不发）")
	})

	it("预算被吃穿时照发下限 4,096，不是不发也不是个位数（#283，bigmodel 同式）", async () => {
		const huge = [{ role: "user", content: [{ type: "text", text: "x".repeat(4_000_000) }] }] as ClineStorageMessage[]
		const handler = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const { created } = await collect(handler, [{ content: "答" }], huge)
		assert.equal(created[0]?.max_tokens, 4_096)
	})

	it("上一轮真实 usage 参与下一轮估算（tencent #274 同款 lastRoundTokens）", async () => {
		const handler = new SiliconflowHandler({
			apiModelId: "vendor/ctx-131k",
			siliconflowModelInfo: { contextWindow: 131_072, maxTokens: 65_536 },
		})
		// 第一轮：真实 usage 101,000（100k 输入 + 1k 输出），无记忆时粗估很小 → 目录值
		const first = await collect(handler, [
			{ content: "答" },
			{ usage: { prompt_tokens: 100_000, completion_tokens: 1_000 } as OpenAI.Chat.ChatCompletionChunk["usage"] },
		])
		assert.equal(first.created[0]?.max_tokens, 65_536)
		// 第二轮：文本粗估只有几十 token，但上一轮真实输入 101k 必须参与预算夹紧
		const second = await collect(handler, [{ content: "答" }])
		assert.equal(
			second.created[0]?.max_tokens,
			131_072 - 101_000 - 10_000,
			"预算按上一轮真实输入收紧（字符粗估会低估长对话）",
		)
	})

	it("v1 不发思考参数、不回传历史 reasoning_content", async () => {
		const history = [
			{ role: "user", content: [{ type: "text", text: "q" }] },
			{ role: "assistant", content: [{ type: "text", text: "a" }], reasoning_content: "上一轮思考" },
		] as unknown as ClineStorageMessage[]
		const handler = new SiliconflowHandler({ apiModelId: "deepseek-ai/DeepSeek-V4.1-Flash" })
		const { created } = await collect(handler, [{ content: "答" }], history)
		const params = created[0] as Record<string, unknown>
		for (const key of ["enable_thinking", "thinking_budget", "reasoning_effort", "preserved_thinking"]) {
			assert.ok(!(key in params), `v1 不得发送思考参数 ${key}`)
		}
		// system + 原样转换的历史（无注入的 reasoning_content 字段）
		for (const message of params.messages as Array<Record<string, unknown>>) {
			assert.ok(!("reasoning_content" in message), "⛔ v1 不回传任何历史 reasoning_content")
		}
	})
})

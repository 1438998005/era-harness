import assert from "node:assert/strict"
import { describe, it } from "node:test"

// MiniMax 请求侧纯判定回归（2026-12-07，KB 08 #288；siliconflow-request.spec.ts 同款拆分）。
// 锁五类点：双入口基址与控制台映射（undefined/非法值回落国内站）、思考档位门控
// （none/未设不发 → 官方默认 max；未知 id 不发明知参数；xhigh/max 原样发）、请求体
// （max_completion_tokens 官方参数名 / stream_options.include_usage / 只发 tools /
// ⛔ 不发 thinking / temperature / top_p）、计价（人民币静态、负值钳零）、usage 缓存口径
// （prompt_tokens_details.cached_tokens 命中，miss = prompt − hit）。

import { getMinimaxModelInfo, minimaxDefaultModelId, minimaxModels } from "../../src/shared/minimax-models"
import {
	buildMinimaxParams,
	calculateMinimaxCost,
	isKnownMinimaxModelId,
	MINIMAX_CN_BASE_URL,
	MINIMAX_CN_CONSOLE_URL,
	MINIMAX_INTL_BASE_URL,
	MINIMAX_INTL_CONSOLE_URL,
	minimaxBaseUrlForLine,
	minimaxConsoleUrlForLine,
	minimaxThinkingParam,
	splitMinimaxCacheTokens,
} from "../../src/shared/minimax-request"

describe("MiniMax 双入口映射", () => {
	it("undefined/china → 国内站基址与控制台；intl → 国际站；非法值回落国内站", () => {
		assert.equal(minimaxBaseUrlForLine(undefined), MINIMAX_CN_BASE_URL)
		assert.equal(minimaxBaseUrlForLine("china"), MINIMAX_CN_BASE_URL)
		assert.equal(minimaxBaseUrlForLine("intl"), MINIMAX_INTL_BASE_URL)
		assert.equal(minimaxBaseUrlForLine("garbage"), MINIMAX_CN_BASE_URL, "非法值必须回落默认（国内站）")

		assert.equal(minimaxConsoleUrlForLine(undefined), MINIMAX_CN_CONSOLE_URL)
		assert.equal(minimaxConsoleUrlForLine("intl"), MINIMAX_INTL_CONSOLE_URL)
		assert.ok(MINIMAX_CN_BASE_URL.startsWith("https://api.minimax.cn"), "国内站官方基址（2026-12-07 实测 401 活性）")
		assert.ok(MINIMAX_INTL_BASE_URL.startsWith("https://api.minimax.io"), "国际站官方基址（2026-12-07 实测 401 活性）")
	})
})

describe("MiniMax 思考档位门控（minimaxThinkingParam）", () => {
	it("合法档位原样发：low/medium/high/xhigh/max 都是官方合法值（xhigh 不映射）", () => {
		for (const effort of ["low", "medium", "high", "xhigh", "max"]) {
			assert.deepEqual(minimaxThinkingParam(effort, "MiniMax-M3.1-Flash"), { reasoning_effort: effort })
		}
		// 大小写与首尾空白归一
		assert.deepEqual(minimaxThinkingParam("  XHIGH ", "MiniMax-M4"), { reasoning_effort: "xhigh" })
	})

	it("none / 未设置 / 非法值 → 不发（官方无关闭开关，none 直接 400；不发即默认 max）", () => {
		assert.deepEqual(minimaxThinkingParam("none", "MiniMax-M3.1-Flash"), {})
		assert.deepEqual(minimaxThinkingParam(undefined, "MiniMax-M4"), {})
		assert.deepEqual(minimaxThinkingParam("garbage", "MiniMax-M3.1-Flash"), {})
	})

	it("未知 id 不发明知参数（在线同步/手填的新模型交给官方默认，moonshot 同款防 400）", () => {
		assert.deepEqual(minimaxThinkingParam("high", "vendor/brand-new"), {})
		assert.deepEqual(minimaxThinkingParam("high", ""), {})
		assert.equal(isKnownMinimaxModelId("MiniMax-M3.1-Flash"), true)
		assert.equal(isKnownMinimaxModelId("minimax-m4"), true, "小写归一命中")
		assert.equal(isKnownMinimaxModelId("vendor/brand-new"), false)
	})
})

describe("MiniMax 请求体构造", () => {
	it("输出上限用官方参数名 max_completion_tokens（max_tokens 已废弃）；不传时不设该字段", () => {
		const withMax = buildMinimaxParams({
			model: "MiniMax-M3.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			maxCompletionTokens: 131_072,
		})
		assert.equal(withMax.max_completion_tokens, 131_072)
		assert.equal("max_tokens" in withMax, false, "⛔ 废弃字段绝不能出现")

		const withoutMax = buildMinimaxParams({ model: "MiniMax-M4", messages: [{ role: "user", content: "hi" }] })
		assert.equal("max_completion_tokens" in withoutMax, false)
		assert.equal(withoutMax.max_tokens, undefined, "SDK 交叉类型上也不得带值")
	})

	it("恒发 stream_options.include_usage（官方支持，流式末块才有 usage）", () => {
		const params = buildMinimaxParams({ model: "MiniMax-M3.1-Flash", messages: [{ role: "user", content: "hi" }] })
		assert.deepEqual(params.stream_options, { include_usage: true })
		assert.equal(params.stream, true)
	})

	it("思考档位经 thinkingParam 落到顶层 reasoning_effort；`{}` 时不发", () => {
		const withEffort = buildMinimaxParams({
			model: "MiniMax-M3.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			thinkingParam: { reasoning_effort: "xhigh" },
		})
		assert.equal(withEffort.reasoning_effort, "xhigh")

		const withoutEffort = buildMinimaxParams({
			model: "MiniMax-M3.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			thinkingParam: {},
		})
		assert.equal("reasoning_effort" in withoutEffort, false, "不发即官方默认 max")
	})

	it("⛔ 不发 thinking / temperature / top_p；工具字段只留 tools（官方方言无 tool_choice）", () => {
		const params = buildMinimaxParams({
			model: "MiniMax-M3.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			thinkingParam: { reasoning_effort: "high" },
			tools: [{ type: "function", function: { name: "read_file", parameters: {} } } as never],
		})
		assert.equal("thinking" in params, false, "M4/M3.1-Flash 上 thinking.disabled 直接 400")
		assert.equal("temperature" in params, false, "官方固定 1，不要自定义")
		assert.equal("top_p" in params, false, "官方固定 0.95，不要自定义")
		assert.equal(params.tools?.length, 1)
		assert.equal("tool_choice" in params, false)
		assert.equal("parallel_tool_calls" in params, false)
	})

	it("tools 为空数组时不发该字段", () => {
		const params = buildMinimaxParams({
			model: "MiniMax-M3.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			tools: [],
		})
		assert.equal("tools" in params, false)
	})
})

describe("MiniMax 计价与 usage 归一", () => {
	it("hit×缓存价 + miss×未命中价 + out×输出价（元/百万 tokens）；负值/NaN 钳零", () => {
		const info = getMinimaxModelInfo("MiniMax-M3.1-Flash")
		assert.equal(calculateMinimaxCost("MiniMax-M3.1-Flash", info, 200, 800, 300), (200 * 0.1 + 800 * 1 + 300 * 4) / 1_000_000)
		assert.equal(calculateMinimaxCost("MiniMax-M3.1-Flash", info, -5, 800, 300), (800 * 1 + 300 * 4) / 1_000_000)
		assert.equal(calculateMinimaxCost("MiniMax-M3.1-Flash", info, Number.NaN, 0, 0), 0)
	})

	it("usage 缓存两档：prompt_tokens_details.cached_tokens 命中，miss = prompt − hit；脏数据钳零", () => {
		const { cacheHitTokens, cacheMissTokens } = splitMinimaxCacheTokens({
			prompt_tokens: 1000,
			prompt_tokens_details: { cached_tokens: 200 },
		} as never)
		assert.equal(cacheHitTokens, 200)
		assert.equal(cacheMissTokens, 800)

		const noDetails = splitMinimaxCacheTokens({ prompt_tokens: 500 } as never)
		assert.equal(noDetails.cacheHitTokens, 0)
		assert.equal(noDetails.cacheMissTokens, 500)

		const dirty = splitMinimaxCacheTokens({ prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 999 } } as never)
		assert.equal(dirty.cacheHitTokens, 100, "命中不得超过 prompt_tokens（钳到 prompt）")
		assert.equal(dirty.cacheMissTokens, 0)
	})
})

describe("MiniMax 内置清单（2026-12-07 官方页核对）", () => {
	it("两款在售：默认 MiniMax-M3.1-Flash；窗口 1M / 输出取官方推荐 131,072；人民币价逐项钉", () => {
		assert.equal(minimaxDefaultModelId, "MiniMax-M3.1-Flash")
		assert.equal(Object.keys(minimaxModels).length, 2)
		const flash = minimaxModels["MiniMax-M3.1-Flash"]
		const m4 = minimaxModels["MiniMax-M4"]
		for (const info of [flash, m4]) {
			assert.equal(info.contextWindow, 1_000_000, "官方：上下文 1,000,000")
			assert.equal(info.maxTokens, 131_072, "官方推荐输出上限（硬上限更高，按推荐登记）")
			assert.equal(info.inputPrice, 0, "输入按命中/未命中两档计价 → inputPrice 恒 0")
			assert.equal(info.supportsImages, false, "模态未逐项核对，保守关闭（KB 30 待对账）")
			assert.equal(info.supportsReasoning, true, "思考模型（reasoning_content + reasoning_effort）")
		}
		assert.equal(flash.cacheReadsPrice, 0.1)
		assert.equal(flash.cacheWritesPrice, 1)
		assert.equal(flash.outputPrice, 4)
		assert.equal(m4.cacheReadsPrice, 0.3)
		assert.equal(m4.cacheWritesPrice, 5)
		assert.equal(m4.outputPrice, 20)
	})

	it("小写归一命中规范 id；已知 id 以官方数据为准；未知 id 保留用户元数据并剥价", () => {
		assert.equal(getMinimaxModelInfo("MINIMAX-M4").outputPrice, 20, "小写归一命中规范 id")
		const known = getMinimaxModelInfo("MiniMax-M3.1-Flash")
		assert.equal(known.contextWindow, 1_000_000)

		const unknown = getMinimaxModelInfo("vendor/brand-new", { maxTokens: 32_768 })
		assert.equal(unknown.name, "vendor/brand-new")
		assert.equal(unknown.maxTokens, 32_768, "用户填的上限保留")
		assert.equal(unknown.outputPrice, undefined, "未知 id 剥计价（标错价 = 算错账）")
		assert.equal(unknown.cacheReadsPrice, undefined)
		assert.equal(unknown.cacheWritesPrice, undefined)
		assert.equal(unknown.supportsPromptCache, undefined)
	})
})

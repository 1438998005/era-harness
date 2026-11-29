import assert from "node:assert/strict"
import { describe, it } from "node:test"

// 硅基流动请求侧纯判定回归（2026-11-28，KB 08 #281；tencent-request.spec.ts 同款拆分）。
// 锁五类点：双入口基址与控制台映射（undefined/非法值回落国内站）、max_tokens 夹紧
// （官方 10k 余量口径，预算耗尽不发）、请求体（不发思考参数 / 不发 tool_choice: required /
// max_tokens 官方参数名）、计价（标准价静态、负值钳零）、usage 缓存口径归一
// （顶层 prompt_cache_hit/miss_tokens 优先，details.cached_tokens 兜底）。

import { estimateBigmodelPromptTokens } from "../../src/shared/bigmodel-request"
import { getSiliconflowModelInfo, siliconflowDefaultModelId, siliconflowModels } from "../../src/shared/siliconflow-models"
import {
	buildSiliconflowParams,
	calculateSiliconflowCost,
	clampSiliconflowOutputTokens,
	estimateSiliconflowPromptTokens,
	SILICONFLOW_CN_BASE_URL,
	SILICONFLOW_CN_CONSOLE_URL,
	SILICONFLOW_IMAGE_TOKEN_ESTIMATE,
	SILICONFLOW_INTL_BASE_URL,
	SILICONFLOW_INTL_CONSOLE_URL,
	SILICONFLOW_MIN_OUTPUT_TOKENS,
	SILICONFLOW_OUTPUT_HEADROOM_TOKENS,
	siliconflowBaseUrlForLine,
	siliconflowConsoleUrlForLine,
	splitSiliconflowCacheTokens,
} from "../../src/shared/siliconflow-request"

describe("硅基流动双入口映射", () => {
	it("undefined/china → 国内站基址与控制台；intl → 国际站；非法值回落国内站", () => {
		assert.equal(siliconflowBaseUrlForLine(undefined), SILICONFLOW_CN_BASE_URL)
		assert.equal(siliconflowBaseUrlForLine("china"), SILICONFLOW_CN_BASE_URL)
		assert.equal(siliconflowBaseUrlForLine("intl"), SILICONFLOW_INTL_BASE_URL)
		assert.equal(siliconflowBaseUrlForLine("garbage"), SILICONFLOW_CN_BASE_URL, "非法值必须回落默认（国内站）")

		assert.equal(siliconflowConsoleUrlForLine(undefined), SILICONFLOW_CN_CONSOLE_URL)
		assert.equal(siliconflowConsoleUrlForLine("intl"), SILICONFLOW_INTL_CONSOLE_URL)
	})
})

describe("硅基流动 max_tokens 夹紧（官方 10k 余量 + 4K 下限）", () => {
	const WINDOW = 1_048_576
	const MODEL_MAX = 65_536

	it("预算充裕时取目录 maxTokens；预算更小时取预算（窗口 − 预估输入 − 10k）", () => {
		assert.equal(
			clampSiliconflowOutputTokens({ maxTokens: MODEL_MAX, contextWindow: WINDOW, estimatedPromptTokens: 1_000 }),
			MODEL_MAX,
		)
		const bound = clampSiliconflowOutputTokens({
			maxTokens: MODEL_MAX,
			contextWindow: 100_000,
			estimatedPromptTokens: 50_000,
		})
		assert.equal(bound, 100_000 - 50_000 - SILICONFLOW_OUTPUT_HEADROOM_TOKENS)
		assert.equal(SILICONFLOW_OUTPUT_HEADROOM_TOKENS, 10_000, "官方明文：为输入和系统开销预留约 10k token")
	})

	it("预算 ≤ 0（输入已逼近窗口）时照发下限 min(4K, 目录值)，不静默不发（#283，bigmodel 同式）", () => {
		assert.equal(
			clampSiliconflowOutputTokens({ maxTokens: MODEL_MAX, contextWindow: 10_000, estimatedPromptTokens: 9_500 }),
			4_096,
		)
		assert.equal(SILICONFLOW_MIN_OUTPUT_TOKENS, 4_096, "下限与 bigmodel 约定一致（再小就注定失败，交错误层说清楚）")
	})

	it("目录上限低于 4K 时以目录上限为下限（不为小上限模型发明额度）", () => {
		assert.equal(clampSiliconflowOutputTokens({ maxTokens: 100, contextWindow: WINDOW, estimatedPromptTokens: 0 }), 100)
	})

	it("窗口非法（0/负）时按目录值发——没有可信预算就不夹", () => {
		assert.equal(
			clampSiliconflowOutputTokens({ maxTokens: MODEL_MAX, contextWindow: 0, estimatedPromptTokens: 0 }),
			MODEL_MAX,
		)
		assert.equal(
			clampSiliconflowOutputTokens({ maxTokens: MODEL_MAX, contextWindow: -1, estimatedPromptTokens: 0 }),
			MODEL_MAX,
		)
	})

	it("结果向下取整", () => {
		assert.equal(
			clampSiliconflowOutputTokens({ maxTokens: MODEL_MAX, contextWindow: 100_000, estimatedPromptTokens: 49_999.5 }),
			40_000,
		)
	})
})

describe("硅基流动输入估算（图片感知，#283）", () => {
	it("纯文本消息与 bigmodel 粗估公式完全相等（公式不抄第二份）", () => {
		const messages = [
			{ role: "system", content: "你是助手" },
			{ role: "user", content: [{ type: "text", text: "列出顶层文件" }] },
		]
		assert.equal(estimateSiliconflowPromptTokens(messages), estimateBigmodelPromptTokens(messages))
	})

	it("带图消息不计 base64 数据 URL：每张图按固定估算计，不按字符数虚报", () => {
		const withImage = [
			{
				role: "user",
				content: [
					{ type: "text", text: "看这张图" },
					{ type: "image_url", image_url: { url: `data:image/png;base64,${"A".repeat(1_000_000)}` } },
				],
			},
		]
		const estimate = estimateSiliconflowPromptTokens(withImage)
		assert.ok(estimate < 10_000, `1MB base64 不得按字符数虚报（旧公式会估出几十万），实际 ${estimate}`)
		assert.ok(estimate >= SILICONFLOW_IMAGE_TOKEN_ESTIMATE, "每张图按固定估算计入")
	})
})

describe("硅基流动请求体构造", () => {
	it("max_tokens 用官方参数名；不传时不设该字段", () => {
		const withMax = buildSiliconflowParams({
			model: "deepseek-ai/DeepSeek-V4.1-Flash",
			messages: [{ role: "user", content: "hi" }],
			maxTokens: 4_096,
		})
		assert.equal(withMax.max_tokens, 4_096)
		assert.equal(withMax.stream, true)

		const withoutMax = buildSiliconflowParams({
			model: "deepseek-ai/DeepSeek-V4.1-Flash",
			messages: [{ role: "user", content: "hi" }],
		})
		assert.equal(withoutMax.max_tokens, undefined)
	})

	it("⛔ v1 一律不发思考参数（enable_thinking / thinking_budget / reasoning_effort / preserved_thinking）", () => {
		const params = buildSiliconflowParams({
			model: "deepseek-ai/DeepSeek-V4-Flash",
			messages: [{ role: "user", content: "hi" }],
			maxTokens: 1_000,
		})
		for (const key of ["enable_thinking", "thinking_budget", "reasoning_effort", "preserved_thinking", "thinking"]) {
			assert.ok(!(key in params), `v1 不得发送思考参数 ${key}（各模型默认行为无明文，发明知参数可能 400）`)
		}
	})

	it("⛔ tool_choice: required 被兜掉（官方参数表无该字段）；auto 保留", () => {
		const required = buildSiliconflowParams({
			model: "m",
			messages: [],
			toolParams: { tool_choice: "required" as never, tools: [] },
		})
		assert.equal(required.tool_choice, undefined)

		const auto = buildSiliconflowParams({
			model: "m",
			messages: [],
			toolParams: { tool_choice: "auto" as never, tools: [] },
		})
		assert.equal(auto.tool_choice, "auto")
	})
})

describe("硅基流动计价（标准价静态估算）", () => {
	const INFO = { cacheReadsPrice: 0.04, cacheWritesPrice: 2, outputPrice: 8 }

	it("hit×命中 + miss×未命中 + out×输出，元/百万 tokens", () => {
		assert.equal(calculateSiliconflowCost("m", INFO, 200, 800, 300), (200 * 0.04 + 800 * 2 + 300 * 8) / 1_000_000)
	})

	it("负值 / NaN / 缺清单全钳为 0", () => {
		assert.equal(calculateSiliconflowCost("m", INFO, -5, 800, 300), (800 * 2 + 300 * 8) / 1_000_000)
		assert.equal(calculateSiliconflowCost("m", INFO, Number.NaN, 800, 300), (800 * 2 + 300 * 8) / 1_000_000)
		assert.equal(calculateSiliconflowCost("m", undefined, 200, 800, 300), 0)
	})
})

describe("硅基流动 usage 缓存口径归一", () => {
	it("顶层 prompt_cache_hit/miss_tokens 优先", () => {
		const split = splitSiliconflowCacheTokens({
			prompt_tokens: 1_000,
			completion_tokens: 0,
			prompt_cache_hit_tokens: 300,
			prompt_cache_miss_tokens: 700,
			prompt_tokens_details: { cached_tokens: 999 },
		} as never)
		assert.deepEqual(split, { cacheHitTokens: 300, cacheMissTokens: 700 })
	})

	it("顶层缺 hit 时用 details.cached_tokens 兜底，miss 回落 prompt − hit", () => {
		const split = splitSiliconflowCacheTokens({
			prompt_tokens: 1_000,
			completion_tokens: 0,
			prompt_tokens_details: { cached_tokens: 250 },
		} as never)
		assert.deepEqual(split, { cacheHitTokens: 250, cacheMissTokens: 750 })
	})

	it("hit 钳到 prompt 以内（兼容端点脏数据防御），miss 同步钳为 prompt − hit", () => {
		const split = splitSiliconflowCacheTokens({
			prompt_tokens: 100,
			completion_tokens: 0,
			prompt_cache_hit_tokens: 9_999,
		} as never)
		assert.deepEqual(split, { cacheHitTokens: 100, cacheMissTokens: 0 })
	})
})

describe("硅基流动模型目录守门", () => {
	it("默认档在清单内且可解析；免费档价格全 0", () => {
		assert.ok(siliconflowDefaultModelId in siliconflowModels)
		const free = getSiliconflowModelInfo("XingChenAGI/Xing4.1-Preview")
		assert.equal(free.inputPrice, 0)
		assert.equal(free.outputPrice, 0)
		assert.equal(free.contextWindow, 1_048_576)
	})

	it("未知 id 保留原值，剥计价字段（标错价 = 算错账）", () => {
		const info = getSiliconflowModelInfo("vendor/brand-new-model", { maxTokens: 32_768 })
		assert.equal(info.name, "vendor/brand-new-model")
		assert.equal(info.maxTokens, 32_768, "用户填写/同步回来的上限保留")
		assert.equal(info.inputPrice, undefined)
		assert.equal(info.cacheReadsPrice, undefined)
		assert.equal(info.cacheWritesPrice, undefined)
		assert.equal(info.outputPrice, undefined)
		assert.equal(info.supportsPromptCache, undefined)
		assert.ok(info.contextWindow > 0, "保守窗口保留（默认档 1M）")
	})
})

/**
 * 智谱 BigModel 模型清单、阶梯精算与 provider 往返（计划任务 C）。
 *
 * 事实来源：智谱官方文档（2026-10-28 逐页核对，不引用第三方报道）：
 * - /cn/guide/start/pricing —— 平价四款 / 一维阶梯三款 / 长文款 / 免费款价格
 * - /cn/guide/start/model-overview —— 上下文 / 最大输出 / 输入模态
 * - /cn/guide/develop/openai/introduction —— 基址 /api/paas/v4 与 thinking.type
 *
 * 这里守的是四个**会静默出错**的点：
 * 1. 目录价格/上下文与官方漂移（抄错档位 = 算错账）；
 * 2. bigmodel 必须能在 proto 里往返（漏 case 会被存成 DeepSeek）；
 * 3. 切换 provider 时别家模型 id 必须被纠正（防 402/401 串家）；
 * 4. 阶梯精算按实际 promptTokens 选档（32K 边界归高档）。
 */
import assert from "node:assert/strict"
import test from "node:test"
import {
	apiProviderDefaultModelId,
	bigmodelDefaultModelId,
	bigmodelModels,
	modelIdToWriteOnProviderSwitch,
	resolveBigmodelModelId,
} from "../../src/shared/api"
import * as bigmodelRequest from "../../src/shared/bigmodel-request"
import {
	BIGMODEL_BASE_URL,
	bigmodelThinkingCapability,
	bigmodelThinkingParam,
	buildBigmodelParams,
} from "../../src/shared/bigmodel-request"
import { calculateBigmodelCost } from "../../src/shared/bigmodelPricing"
import { ApiProvider as ProtoApiProvider } from "../../src/shared/proto/cline/models"
import {
	convertApiConfigurationToProto,
	convertProtoToApiConfiguration,
} from "../../src/shared/proto-conversions/models/api-configuration-conversion"

test("内置清单符合官方定价：15 款 / 5.x 1M-128K / 免费款全 0", () => {
	// 平价款四款必须在清单里（不锁总数：官方新增模型不该判红）
	for (const id of ["glm-5.3-flash", "glm-5.3", "glm-5.3-flashx", "glm-5.2"] as const) {
		assert.ok(id in bigmodelModels, `${id} 必须在内置清单里`)
	}
	assert.ok(bigmodelDefaultModelId in bigmodelModels)

	const flash = bigmodelModels["glm-5.3-flash"]
	assert.equal(flash.contextWindow, 1_000_000)
	assert.equal(flash.maxTokens, 128_000)
	assert.equal(flash.cacheReadsPrice, 0.23)
	assert.equal(flash.cacheWritesPrice, 0.8)
	assert.equal(flash.outputPrice, 2.8)
	assert.equal(flash.supportsImages, true)
	assert.equal(bigmodelModels["glm-5.3"].outputPrice, 28)
	// 2026-12-07 增补：GLM-5.4（1M/128K 同 5.3 基座，多模态开，价格同 5.3 档）
	const glm54 = bigmodelModels["glm-5.4"]
	assert.equal(glm54.contextWindow, 1_000_000)
	assert.equal(glm54.maxTokens, 128_000)
	assert.equal(glm54.supportsImages, true, "官方迁移页：原生多模态输入")
	assert.equal(glm54.cacheReadsPrice, 2)
	assert.equal(glm54.cacheWritesPrice, 8)
	assert.equal(glm54.outputPrice, 28)
	assert.equal(bigmodelModels["glm-5.2"].supportsReasoning, true, "官方 thinking 页实测示例")

	// 阶梯款 ModelInfo 只存 ≥32K 高档（低档在 bigmodelPricing 精算）
	assert.equal(bigmodelModels["glm-5.1"].cacheWritesPrice, 8)
	assert.equal(bigmodelModels["glm-5"].cacheWritesPrice, 6)
	assert.equal(bigmodelModels["glm-5-turbo"].cacheWritesPrice, 7)
	assert.equal(bigmodelModels["glm-4-long"].maxTokens, 4_000)

	// 免费款六款全 0 且名称带「免费」标识
	const freeIds = [
		"glm-4.7-flash",
		"glm-4.5-flash",
		"glm-4-flash-250414",
		"glm-4.6v-flash",
		"glm-4.1v-thinking-flash",
		"glm-4v-flash",
	] as const
	for (const id of freeIds) {
		const info = bigmodelModels[id]
		assert.ok(info, `${id} 必须在内置清单里`)
		assert.equal(info.inputPrice, 0, `${id} 免费款 inputPrice 应为 0`)
		assert.equal(info.cacheReadsPrice, 0, `${id} 免费款 cacheReadsPrice 应为 0`)
		assert.equal(info.cacheWritesPrice, 0, `${id} 免费款 cacheWritesPrice 应为 0`)
		assert.equal(info.outputPrice, 0, `${id} 免费款 outputPrice 应为 0`)
		assert.ok(info.name.includes("免费"), `${id} 显示名应带「免费」标识`)
	}
})

test("resolveBigmodelModelId：小写归一，未知 id 不强行归一", () => {
	assert.equal(resolveBigmodelModelId("GLM-5.3-Flash"), "glm-5.3-flash")
	assert.equal(resolveBigmodelModelId(" glm-5.3 "), "glm-5.3")
	assert.equal(resolveBigmodelModelId("glm-9.9"), undefined)
	assert.equal(BIGMODEL_BASE_URL, "https://open.bigmodel.cn/api/paas/v4")
})

test("阶梯精算：按实际 promptTokens 选档（32K 边界归高档），免费款恒 0", () => {
	const glm51 = bigmodelModels["glm-5.1"]
	// 低档（<32K）：官方 6 / 1.3 / 24
	assert.equal(calculateBigmodelCost("glm-5.1", glm51, 31_999, 0, 31_999, 1_000), (31_999 * 6 + 1_000 * 24) / 1_000_000)
	// 边界（=32K）归高档：官方 8 / 2 / 28
	assert.equal(calculateBigmodelCost("glm-5.1", glm51, 32_000, 0, 32_000, 1_000), (32_000 * 8 + 1_000 * 28) / 1_000_000)
	// 命中与未命中分别按档内单价计
	assert.equal(calculateBigmodelCost("glm-5.1", glm51, 40_000, 10_000, 30_000, 0), (10_000 * 2 + 30_000 * 8) / 1_000_000)
	// 免费款恒 0
	assert.equal(calculateBigmodelCost("glm-4.7-flash", bigmodelModels["glm-4.7-flash"], 50_000, 0, 50_000, 1_000), 0)
	// 非阶梯款走 ModelInfo 三档
	assert.equal(
		calculateBigmodelCost("glm-5.3-flash", bigmodelModels["glm-5.3-flash"], 10_000, 0, 10_000, 1_000),
		(10_000 * 0.8 + 1_000 * 2.8) / 1_000_000,
	)
})

test("请求体：thinking 只走开关、输出上限发 max_tokens（两字段绝不同发）", () => {
	const withThinking = buildBigmodelParams({
		model: "glm-5.2",
		messages: [{ role: "user", content: "hi" }] as never[],
		thinkingParam: { thinking: { type: "disabled" } },
		maxTokens: 128_000,
	})
	assert.deepEqual(withThinking.thinking, { type: "disabled" })
	assert.equal(withThinking.max_tokens, 128_000)
	assert.equal(withThinking.stream, true)

	const defaultParams = buildBigmodelParams({
		model: "glm-5.3-flash",
		messages: [{ role: "user", content: "hi" }] as never[],
		thinkingParam: {},
	})
	assert.equal("thinking" in defaultParams, false, "默认不发 thinking，交给官方")
	assert.equal("max_completion_tokens" in defaultParams, false, "不发 MiMo 式字段")
})

test("#81 能力位：5.3 系与 GLM-5.4 forced / 5.2 toggle / 其余 unsupported", () => {
	assert.equal(bigmodelThinkingCapability("glm-5.3-flash").kind, "forced")
	assert.equal(bigmodelThinkingCapability("GLM-5.3").kind, "forced")
	assert.equal(bigmodelThinkingCapability("glm-5.3-flashx").kind, "forced")
	assert.equal(bigmodelThinkingCapability("glm-5.4").kind, "forced", "官方迁移页：5.4 强制默认深度思考")
	assert.equal(bigmodelThinkingCapability("GLM-5.4").kind, "forced")
	assert.equal(bigmodelThinkingCapability("glm-5.2").kind, "toggle")
	assert.equal(bigmodelThinkingCapability("glm-5.1").kind, "unsupported")
	assert.equal(bigmodelThinkingCapability("glm-4.5-flash").kind, "unsupported")
	assert.equal(bigmodelThinkingCapability("").kind, "unsupported")
})

test("#81 思考参数：5.3 系强制思考，绝不发 disabled", () => {
	// 跨 provider 残留的 none（比如在 MiMo 里选过「关闭」）不得变成 disabled——官方会请求失败
	assert.deepEqual(bigmodelThinkingParam("none", "glm-5.3-flash"), {})
	assert.deepEqual(bigmodelThinkingParam(undefined, "glm-5.3-flash"), {})
	// 档位映射：xhigh → 官方 max；大小写与空白不敏感
	assert.deepEqual(bigmodelThinkingParam("low", "glm-5.3-flash"), { reasoning_effort: "low" })
	assert.deepEqual(bigmodelThinkingParam("high", "GLM-5.3"), { reasoning_effort: "high" })
	assert.deepEqual(bigmodelThinkingParam("xhigh", "glm-5.3-flashx"), { reasoning_effort: "max" })
	// GLM-5.4 同 5.3 系口径：none 不发、xhigh → max
	assert.deepEqual(bigmodelThinkingParam("none", "glm-5.4"), {})
	assert.deepEqual(bigmodelThinkingParam("xhigh", "GLM-5.4"), { reasoning_effort: "max" })
	// 5.2 才有的 medium 在 5.3 上不合法 → 不发，交给官方默认 max
	assert.deepEqual(bigmodelThinkingParam("medium", "glm-5.3"), {})
})

test("#81 思考参数：5.2 可关闭，其余档位走 reasoning_effort", () => {
	assert.deepEqual(bigmodelThinkingParam("none", "glm-5.2"), { thinking: { type: "disabled" } })
	assert.deepEqual(bigmodelThinkingParam("medium", "glm-5.2"), { reasoning_effort: "medium" })
	assert.deepEqual(bigmodelThinkingParam("xhigh", "glm-5.2"), { reasoning_effort: "max" })
})

test("#81 思考参数：未知模型什么都不发（防新模型被发 disabled）", () => {
	assert.deepEqual(bigmodelThinkingParam("none", "glm-9.9"), {})
	assert.deepEqual(bigmodelThinkingParam("high"), {})
})

test("#81 请求体：reasoning_effort 落在顶层，且与 thinking 不冲突", () => {
	const params = buildBigmodelParams({
		model: "glm-5.3-flash",
		messages: [{ role: "user", content: "hi" }] as never[],
		thinkingParam: { reasoning_effort: "max" },
		maxTokens: 128_000,
	})
	assert.equal(params.reasoning_effort, "max")
	assert.equal("thinking" in params, false)
	assert.equal(params.max_tokens, 128_000)
})

test("#57/#82 输出预算夹紧：只有「窗口含输出」的模型才夹，纯输入窗口一律放开", () => {
	const { clampBigmodelOutputTokens, estimateBigmodelPromptTokens } = bigmodelRequest

	// —— 共享窗口款（能力位 true；唯一实证 glm-4.5-flash，128K 窗 / 96K 目录输出）——
	// 30k 输入时实际可用输出 = 128K − 30K − 4096 余量
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 96_000,
			contextWindow: 128_000,
			estimatedPromptTokens: 30_000,
			contextWindowIncludesOutput: true,
		}),
		93_904,
	)
	// 输入逼近窗口：夹到下限（4K 与目录值取小，不虚构输出预算）
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 96_000,
			contextWindow: 128_000,
			estimatedPromptTokens: 125_000,
			contextWindowIncludesOutput: true,
		}),
		4_096,
	)
	// 小输出模型（4v-flash 16K 窗 / 1K 输出）：下限不超过目录值
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 1_000,
			contextWindow: 16_000,
			estimatedPromptTokens: 14_000,
			contextWindowIncludesOutput: true,
		}),
		1_000,
	)
	// 共享款但拿不到窗口/预估：按目录值发（旧行为）
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 96_000,
			contextWindow: undefined,
			estimatedPromptTokens: 30_000,
			contextWindowIncludesOutput: true,
		}),
		96_000,
	)
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 96_000,
			contextWindow: 128_000,
			estimatedPromptTokens: undefined,
			contextWindowIncludesOutput: true,
		}),
		96_000,
	)

	// —— 纯输入窗口款（缺省 false / 显式 false）：不夹，按目录值发 ——
	// glm-5.3：1M 纯输入 / 128K 输出，900K 输入仍该拿满 128K（旧口径会压到 96K）
	assert.equal(
		clampBigmodelOutputTokens({ maxTokens: 128_000, contextWindow: 1_000_000, estimatedPromptTokens: 900_000 }),
		128_000,
	)
	assert.equal(
		clampBigmodelOutputTokens({
			maxTokens: 128_000,
			contextWindow: 1_000_000,
			estimatedPromptTokens: 900_000,
			contextWindowIncludesOutput: false,
		}),
		128_000,
	)
	// 未核实款（glm-4.7-flash 200K/128K）同样放开——实测撞 1261 再补能力位（#82 试错策略）
	assert.equal(
		clampBigmodelOutputTokens({ maxTokens: 128_000, contextWindow: 200_000, estimatedPromptTokens: 190_000 }),
		128_000,
	)

	// —— 通用边界 ——
	assert.equal(
		clampBigmodelOutputTokens({ maxTokens: undefined, contextWindow: 128_000, estimatedPromptTokens: 30_000 }),
		undefined,
	)

	// 粗估：序列化长度 / 2，向上取整（宁可高估——高估只是少给输出，低估撞 1261）
	assert.equal(
		estimateBigmodelPromptTokens([{ role: "user", content: "abcd" }]),
		Math.ceil(`{"role":"user","content":"abcd"}`.length / 2),
	)
})

test("proto 往返：bigmodel ↔ BIGMODEL，key 与模型信息不会丢", () => {
	const proto = convertApiConfigurationToProto({
		planModeApiProvider: "bigmodel",
		actModeApiProvider: "bigmodel",
		bigmodelApiKey: "test-key",
		planModeApiModelId: "glm-5.3",
		actModeApiModelId: "glm-5.3-flash",
		planModeBigmodelModelInfo: {
			contextWindow: 1_000_000,
			maxTokens: 128_000,
			supportsImages: false,
			supportsPromptCache: true,
		},
	})
	assert.equal(proto.planModeApiProvider, ProtoApiProvider.BIGMODEL)
	assert.equal(proto.actModeApiProvider, ProtoApiProvider.BIGMODEL)
	assert.equal(proto.bigmodelApiKey, "test-key")

	const back = convertProtoToApiConfiguration(proto)
	assert.equal(back.planModeApiProvider, "bigmodel")
	assert.equal(back.actModeApiProvider, "bigmodel")
	assert.equal(back.bigmodelApiKey, "test-key")
	assert.equal(back.planModeBigmodelModelInfo?.contextWindow, 1_000_000)
})

test("默认档与防串家：bigmodel ↔ deepseek/mimo 切换时模型 id 必须被纠正", () => {
	assert.equal(apiProviderDefaultModelId("bigmodel"), bigmodelDefaultModelId)
	assert.equal(bigmodelDefaultModelId, "glm-5.3-flash")

	// 从 DeepSeek/MiMo 切到 bigmodel：别家 id 纠正为 bigmodel 默认档
	assert.equal(modelIdToWriteOnProviderSwitch("bigmodel", "deepseek-flash"), bigmodelDefaultModelId)
	assert.equal(modelIdToWriteOnProviderSwitch("bigmodel", "mimo-v2.6-pro"), bigmodelDefaultModelId)
	// 从 bigmodel 切走：glm id 属于已知清单，纠正为目标家默认档
	assert.equal(modelIdToWriteOnProviderSwitch("deepseek", "glm-5.3-flash"), "deepseek-flash")
	assert.equal(modelIdToWriteOnProviderSwitch("mimo", "glm-5.3"), "mimo-v2.6-flash")
	// bigmodel 自己的 id 不被纠正
	assert.equal(modelIdToWriteOnProviderSwitch("bigmodel", "glm-5.3"), undefined)
	// 未知 id 保留（官方可能新增模型，静默改回默认等于替用户改配置）
	assert.equal(modelIdToWriteOnProviderSwitch("bigmodel", "glm-9.9"), undefined)
})

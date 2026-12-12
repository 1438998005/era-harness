import assert from "node:assert/strict"
import fs from "node:fs"
import { describe, it } from "node:test"

// MiniMax provider 接线回归（2026-12-07，KB 08 #288；tencent-provider.spec.ts 同款拆分）。
// 归属注册（api.ts 三函数）→ proto 双向转换（枚举 / 字段 / ModelInfo / settings 路径）→
// proto 字段号（复用残留 38/41/78/79，新增 289–291 不与既有号段冲突）→ 存储名单
// （Key 只进 SECRETS_KEYS / 思维强度槽进 settings）→ aux-model 四表 → webview 接线
// （面板 / providerUtils / getConfiguredProviders / providers.json / 快切菜单 / aux 目录 / 双语 locale）。

import {
	apiProviderDefaultModelId,
	isBuiltinModelId,
	modelIdBelongsToKnownCatalog,
	resolveMinimaxModelId,
} from "../../src/shared/api"
import { AUXILIARY_SUPPORTED_PROVIDERS, PROVIDER_REASONING_EFFORT_KEY } from "../../src/shared/aux-model"
import { minimaxDefaultModelId } from "../../src/shared/minimax-models"
import { ApiProvider as ProtoApiProvider } from "../../src/shared/proto/cline/models"
import {
	convertApiConfigurationToProto,
	convertProtoToApiConfiguration,
	convertUpdateSettingsApiConfiguration,
} from "../../src/shared/proto-conversions/models/api-configuration-conversion"
import {
	convertApiProviderToProto,
	convertProtoToApiProvider,
} from "../../src/shared/proto-conversions/models/api-provider-conversion"

function readRepo(relative: string): string {
	const fromCwd = fs.existsSync("src/shared/api.ts") ? process.cwd() : ".."
	return fs.readFileSync(`${fromCwd}/${relative}`, "utf8")
}

describe("MiniMax 归属注册（api.ts）", () => {
	it("默认档 MiniMax-M3.1-Flash；归属三函数全部命中（含小写归一）", () => {
		assert.equal(apiProviderDefaultModelId("minimax"), minimaxDefaultModelId)
		assert.equal(apiProviderDefaultModelId("minimax"), "MiniMax-M3.1-Flash")
		assert.equal(isBuiltinModelId("minimax", "minimax-m4"), true)
		assert.equal(isBuiltinModelId("minimax", "vendor/brand-new"), false)
		assert.equal(modelIdBelongsToKnownCatalog("MiniMax-M3.1-Flash"), true)
		assert.equal(resolveMinimaxModelId(" MINIMAX-M3.1-FLASH "), "MiniMax-M3.1-Flash")
	})
})

describe("MiniMax proto 双向转换", () => {
	it("枚举双向：minimax ↔ MINIMAX（复用上游残留的 36 号）", () => {
		assert.equal(convertApiProviderToProto("minimax"), ProtoApiProvider.MINIMAX)
		assert.equal(convertProtoToApiProvider(ProtoApiProvider.MINIMAX), "minimax")
	})

	it("字段双向：Key / 入口 / 思维强度 / plan·act ModelInfo 两条路径都不丢", () => {
		const config = {
			minimaxApiKey: "sk-mm-test",
			minimaxApiLine: "intl",
			minimaxReasoningEffort: "xhigh",
			planModeMinimaxModelInfo: { contextWindow: 1_000_000, maxTokens: 131_072 },
			actModeMinimaxModelInfo: { contextWindow: 1_000_000, maxTokens: 131_072, outputPrice: 20 },
		} as never
		const proto = convertApiConfigurationToProto(config)
		assert.equal(proto.minimaxApiKey, "sk-mm-test")
		assert.equal(proto.minimaxApiLine, "intl")
		assert.equal(proto.minimaxReasoningEffort, "xhigh")
		assert.ok(proto.planModeMinimaxModelInfo, "plan ModelInfo 必须转换（漏转会让切走再切回丢元数据）")
		assert.ok(proto.actModeMinimaxModelInfo)

		const back = convertProtoToApiConfiguration(proto as never)
		assert.equal(back.minimaxApiKey, "sk-mm-test")
		assert.equal(back.minimaxApiLine, "intl")
		assert.equal(back.minimaxReasoningEffort, "xhigh")
		assert.equal((back.planModeMinimaxModelInfo as never as { contextWindow: number }).contextWindow, 1_000_000)
		assert.equal((back.actModeMinimaxModelInfo as never as { outputPrice: number }).outputPrice, 20)
	})

	it("updateApiConfigurationProto 路径同样转换 ModelInfo（控制器复用共享转换，行为等价）", () => {
		const source = readRepo("src/core/controller/models/updateApiConfigurationProto.ts")
		assert.ok(
			source.includes("convertUpdateSettingsApiConfiguration("),
			"控制器必须复用共享转换，别再维护第二份 44 字段手抄表（KB 08 #308 / C1b）",
		)
		// 行为判据：MiniMax 两个 ModelInfo 在共享转换里按 OpenRouter 形状还原
		const out = convertUpdateSettingsApiConfiguration({
			planModeMinimaxModelInfo: { contextWindow: 1_000_000, maxTokens: 8_192, tiers: [] },
			actModeMinimaxModelInfo: { contextWindow: 1_000_000, maxTokens: 8_192, tiers: [], outputPrice: 20 },
		} as never) as never as Record<string, { contextWindow?: number; outputPrice?: number; tiers?: unknown[] }>
		assert.equal(out.planModeMinimaxModelInfo?.contextWindow, 1_000_000)
		assert.equal(out.actModeMinimaxModelInfo?.outputPrice, 20)
		assert.notDeepEqual(out.actModeMinimaxModelInfo?.tiers, [], "仍是 proto 形状 = 没做转换")
	})
})

describe("MiniMax proto 字段号", () => {
	it("models.proto：MINIMAX = 36 与残留 Key/入口槽位保留；新字段 289–291 不冲突", () => {
		const proto = readRepo("proto/cline/models.proto")
		assert.match(proto, /MINIMAX = 36;/)
		assert.match(proto, /optional string minimax_api_key = 38;/, "ModelsApiSecrets 残留槽位保留")
		assert.match(proto, /optional string minimax_api_line = 41;/, "ModelsApiOptions 残留槽位保留")
		assert.match(proto, /optional string minimax_api_key = 78;/, "ModelsApiConfiguration 残留槽位保留")
		assert.match(proto, /optional string minimax_api_line = 79;/)
		assert.match(proto, /optional string minimax_reasoning_effort = 289;/)
		assert.match(proto, /optional OpenRouterModelInfo plan_mode_minimax_model_info = 290;/)
		assert.match(proto, /optional OpenRouterModelInfo act_mode_minimax_model_info = 291;/)
	})

	it("state.proto（生成物）：Secrets 与 Settings 都有 minimax 键（生成器按 state-keys.ts 派生）", () => {
		const proto = readRepo("proto/cline/state.proto")
		assert.match(proto, /optional string minimax_api_key = \d+;/)
		assert.match(proto, /optional string minimax_reasoning_effort = \d+;/)
		assert.match(proto, /optional OpenRouterModelInfo plan_mode_minimax_model_info = \d+;/)
		assert.match(proto, /optional OpenRouterModelInfo act_mode_minimax_model_info = \d+;/)
		assert.match(proto, /optional string minimax_api_line = \d+;/)
	})
})

describe("MiniMax 存储名单（覆盖坑纪律）", () => {
	it("minimaxApiKey 只进 SECRETS_KEYS；minimaxReasoningEffort / minimaxApiLine / ModelInfo 进 settings", () => {
		const keys = readRepo("src/shared/storage/state-keys.ts")
		// Key 与 reasoningEffort 的登记行都存在
		assert.match(keys, /"minimaxApiKey",/)
		assert.match(keys, /minimaxApiLine: \{ default: undefined as string \| undefined \}/)
		assert.match(keys, /minimaxReasoningEffort: \{ default: undefined as string \| undefined \}/)
		assert.match(keys, /planModeMinimaxModelInfo: \{ default: undefined as ModelInfo \| undefined \}/)
		assert.match(keys, /actModeMinimaxModelInfo: \{ default: undefined as ModelInfo \| undefined \}/)
	})
})

describe("MiniMax aux-model 四表", () => {
	it("支持清单 / 密钥槽 / 思维强度槽 / ModelInfo 槽全部登记（后两表模块私有，按源码断言）", () => {
		assert.ok((AUXILIARY_SUPPORTED_PROVIDERS as readonly string[]).includes("minimax"))
		assert.equal(PROVIDER_REASONING_EFFORT_KEY.minimax, "minimaxReasoningEffort")
		const aux = readRepo("src/shared/aux-model.ts")
		assert.match(aux, /minimax: "minimaxApiKey"/, "PROVIDER_SECRET_KEY 缺槽 = 辅助模型选 MiniMax 读不到密钥")
		assert.match(
			aux,
			/minimax: \{ plan: "planModeMinimaxModelInfo", act: "actModeMinimaxModelInfo" \}/,
			"PROVIDER_MODEL_INFO_KEY 缺槽 = 辅助配置丢元数据",
		)
	})
})

describe("MiniMax webview 接线", () => {
	it("providers.json 有 minimax 条目；ApiOptions 渲染 MinimaxProvider；getConfiguredProviders 判已配置", () => {
		const providers = JSON.parse(readRepo("src/shared/providers/providers.json")) as { list: { value: string }[] }
		assert.ok(
			providers.list.some((p) => p.value === "minimax"),
			"下拉清单缺 minimax = 面板永远选不到",
		)

		const apiOptions = readRepo("webview-ui/src/components/settings/ApiOptions.tsx")
		assert.match(apiOptions, /selectedProvider === "minimax"/)
		assert.match(apiOptions, /<MinimaxProvider/)

		const configured = readRepo("webview-ui/src/utils/getConfiguredProviders.ts")
		assert.match(configured, /apiConfiguration\.minimaxApiKey/)
		assert.match(configured, /configured\.push\("minimax"\)/)
	})

	it("providerUtils：normalize 与 sync 两方向都有 minimax 分支", () => {
		const utils = readRepo("webview-ui/src/components/settings/utils/providerUtils.ts")
		assert.match(utils, /case "minimax": \{/, "normalizeApiConfiguration 缺分支 = 设置页显示与请求侧漂移")
		assert.match(
			utils,
			/updates\.planModeMinimaxModelInfo = sourceFields\.minimaxModelInfo/,
			"sync 缺分支 = 模式联动丢 ModelInfo",
		)
		const modeFields = readRepo("webview-ui/src/components/settings/utils/mode-specific-fields.ts")
		assert.match(modeFields, /minimaxModelInfo:/)
	})

	it("快切菜单与 aux 目录都有 minimax；双语 locale 的 providers.minimax.* 键齐备", () => {
		const menu = readRepo("webview-ui/src/components/chat/ModelQuickSwitchMenu.tsx")
		assert.match(menu, /provider: "minimax"/)
		const catalog = readRepo("webview-ui/src/components/settings/utils/aux-provider-catalog.ts")
		assert.match(catalog, /minimax: "MiniMax"/)
		assert.match(catalog, /minimax: minimaxModels/)

		for (const locale of ["zh-CN", "en"]) {
			const raw = readRepo(`webview-ui/src/locales/${locale}/settings.json`)
			const parsed = JSON.parse(raw) as { providers: { minimax: Record<string, string> } }
			for (const key of [
				"name",
				"lineLabel",
				"lineChina",
				"lineInternational",
				"lineHint",
				"consoleButton",
				"docsButton",
				"syncOk",
				"syncFail",
				"syncIdle",
				"refresh",
				"refreshing",
				"unknownModel",
				"reasoningLabel",
				"reasoningDescription",
				"priceNote",
			]) {
				assert.ok(parsed.providers.minimax?.[key], `${locale} 缺 providers.minimax.${key}`)
			}
		}
	})
})

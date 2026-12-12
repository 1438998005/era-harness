import assert from "node:assert/strict"
import fs from "node:fs"
import { describe, it } from "node:test"

// 硅基流动 provider 接线回归（2026-11-28，KB 08 #281；tencent-provider.spec.ts 同款拆分）。
// 锁四类点：归属注册（api.ts 三函数 / providers.json / 快切菜单 / 辅助模型目录）、
// proto 三层字段号无冲突（enum / Secrets / Configuration / state 生成物）、
// 转换层双向对称（api-configuration-conversion / updateApiConfigurationProto /
// model-info-proto-fields / api-provider-conversion）、webview 全部落点
// （面板分支 / 入口下拉 / 邀请区仅国内站 / 双语 locale / 二维码模块）。

import {
	apiProviderDefaultModelId,
	isBuiltinModelId,
	modelIdBelongsToKnownCatalog,
	siliconflowDefaultModelId,
} from "../../src/shared/api"
import { AUXILIARY_SUPPORTED_PROVIDERS, PROVIDER_REASONING_EFFORT_KEY } from "../../src/shared/aux-model"
import { ApiProvider as ProtoApiProvider } from "../../src/shared/proto/cline/models"
import {
	convertApiProviderToProto,
	convertProtoToApiProvider,
	convertUpdateSettingsApiConfiguration,
} from "../../src/shared/proto-conversions/models/api-configuration-conversion"
import { MODEL_INFO_FIELD_PROTO_TYPE } from "../../src/shared/proto-conversions/models/model-info-proto-fields"
import {
	SILICONFLOW_CN_BASE_URL,
	SILICONFLOW_INTL_BASE_URL,
	SILICONFLOW_MODEL_LIST_SUB_TYPE,
} from "../../src/shared/siliconflow-request"
import { SILICONFLOW_INVITE_QR_PNG_BASE64 } from "../../webview-ui/src/components/settings/providers/siliconflowInviteQr"

// ---------------------------------------------------------------------------
// 归属注册
// ---------------------------------------------------------------------------

describe("硅基流动归属注册", () => {
	it("api.ts 三函数：默认档 / 内置 id 判定 / 已知目录归属", () => {
		assert.equal(apiProviderDefaultModelId("siliconflow"), siliconflowDefaultModelId)
		assert.equal(isBuiltinModelId("siliconflow", "deepseek-ai/DeepSeek-V4.1-Flash"), true)
		assert.equal(isBuiltinModelId("siliconflow", "not-in-catalog"), false)
		assert.equal(modelIdBelongsToKnownCatalog("deepseek-ai/DeepSeek-V4.1-Flash"), true)
	})

	it("辅助模型支持清单 + 密钥槽 + ModelInfo 槽（无思维强度槽：v1 不发思考参数）", () => {
		assert.ok((AUXILIARY_SUPPORTED_PROVIDERS as readonly string[]).includes("siliconflow"))
		// PROVIDER_SECRET_KEY / PROVIDER_MODEL_INFO_KEY 不导出会拿不到——这两个是内部表，
		// 用源码断言替代（tencent-provider.spec 同款）
		const aux = fs.readFileSync("src/shared/aux-model.ts", "utf8")
		assert.match(aux, /siliconflow: "siliconflowApiKey"/)
		assert.match(aux, /siliconflow: \{ plan: "planModeSiliconflowModelInfo", act: "actModeSiliconflowModelInfo" \}/)
		assert.equal(PROVIDER_REASONING_EFFORT_KEY.siliconflow, undefined, "⛔ 硅基流动无思维强度槽")
	})

	it("providers.json 下拉条目 + 快切菜单条目 + 面板分支 + 已配置判定", () => {
		const providers = JSON.parse(fs.readFileSync("src/shared/providers/providers.json", "utf8")) as {
			list: Array<{ value: string; label: string }>
		}
		const entry = providers.list.find((item) => item.value === "siliconflow")
		assert.ok(entry, "providers.json 缺硅基流动下拉项")
		assert.equal(entry.label, "硅基流动 SiliconFlow")

		const configured = fs.readFileSync("webview-ui/src/utils/getConfiguredProviders.ts", "utf8")
		assert.match(configured, /apiConfiguration\.siliconflowApiKey/)
		assert.match(configured, /configured\.push\("siliconflow"\)/)

		const apiOptions = fs.readFileSync("webview-ui/src/components/settings/ApiOptions.tsx", "utf8")
		assert.match(apiOptions, /selectedProvider === "siliconflow"/)
		assert.match(apiOptions, /<SiliconflowProvider/)

		const menu = fs.readFileSync("webview-ui/src/components/chat/ModelQuickSwitchMenu.tsx", "utf8")
		assert.match(menu, /provider: "siliconflow"/)
		assert.match(menu, /siliconflowModels\[siliconflowDefaultModelId\]/)

		const catalog = fs.readFileSync("webview-ui/src/components/settings/utils/aux-provider-catalog.ts", "utf8")
		assert.match(catalog, /siliconflow: "硅基流动 SiliconFlow"/)
		assert.match(catalog, /siliconflow: siliconflowModels as Record<string, ModelInfo>/)
	})
})

// ---------------------------------------------------------------------------
// proto 三层与转换层
// ---------------------------------------------------------------------------

describe("硅基流动 proto 字段与转换层", () => {
	it("models.proto：enum 49 / Secrets 45 / Configuration 285–288，字段号无冲突", () => {
		const models = fs.readFileSync("proto/cline/models.proto", "utf8")
		assert.match(models, /SILICONFLOW = 49;/)
		assert.match(models, /optional string siliconflow_api_key = 45;/)
		assert.match(models, /optional string siliconflow_api_key = 285;/)
		assert.match(models, /optional string siliconflow_api_line = 286;/)
		assert.match(models, /optional OpenRouterModelInfo plan_mode_siliconflow_model_info = 287;/)
		assert.match(models, /optional OpenRouterModelInfo act_mode_siliconflow_model_info = 288;/)
		// 生成物（⛔ 只生成不手改）：state 生成文本与 TS 生成物都要有新字段
		const state = fs.readFileSync("proto/cline/state.proto", "utf8")
		assert.match(state, /optional string siliconflow_api_key = 54;/)
		assert.match(state, /optional string siliconflow_api_line = 229;/)
		const protoGen = fs.readFileSync("src/shared/proto/cline/models.ts", "utf8")
		assert.match(protoGen, /SILICONFLOW = 49/)
	})

	it("provider 枚举双向转换（拆分后的 api-provider-conversion.ts，原路径再导出仍可用）", () => {
		assert.equal(convertApiProviderToProto("siliconflow"), ProtoApiProvider.SILICONFLOW)
		assert.equal(convertProtoToApiProvider(ProtoApiProvider.SILICONFLOW), "siliconflow")
	})

	it("字段映射双向：写侧 4 处 + 读侧 4 处（漏一个方向会被静默存成 DeepSeek）", () => {
		const conv = fs.readFileSync("src/shared/proto-conversions/models/api-configuration-conversion.ts", "utf8")
		assert.equal((conv.match(/siliconflowApiKey:/g) ?? []).length, 2, "to/from 各一次")
		assert.equal((conv.match(/siliconflowApiLine:/g) ?? []).length, 2)
		assert.equal((conv.match(/[pP]lanModeSiliconflowModelInfo:/g) ?? []).length, 2)
		assert.equal((conv.match(/[aA]ctModeSiliconflowModelInfo:/g) ?? []).length, 2)

		const protoUpdate = fs.readFileSync("src/core/controller/models/updateApiConfigurationProto.ts", "utf8")
		// #308 / C1b：控制器改为复用共享转换后，这里不再数手写行，改判「复用 + 行为正确」
		assert.ok(protoUpdate.includes("convertUpdateSettingsApiConfiguration("), "控制器必须复用共享转换")
		const out = convertUpdateSettingsApiConfiguration({
			planModeSiliconflowModelInfo: { contextWindow: 200_000, maxTokens: 8_192, tiers: [] },
			actModeSiliconflowModelInfo: { contextWindow: 200_000, maxTokens: 8_192, tiers: [], outputPrice: 1 },
		} as never) as never as Record<string, { contextWindow?: number; outputPrice?: number; tiers?: unknown[] }>
		assert.equal(out.planModeSiliconflowModelInfo?.contextWindow, 200_000)
		assert.equal(out.actModeSiliconflowModelInfo?.outputPrice, 1)
		assert.notDeepEqual(out.actModeSiliconflowModelInfo?.tiers, [], "仍是 proto 形状 = 没做转换")
	})

	it("model-info-proto-fields：两条 OpenRouterModelInfo 映射（防 Oca/Aihubmix 同型误转）", () => {
		assert.equal(MODEL_INFO_FIELD_PROTO_TYPE.planModeSiliconflowModelInfo, "OpenRouterModelInfo")
		assert.equal(MODEL_INFO_FIELD_PROTO_TYPE.actModeSiliconflowModelInfo, "OpenRouterModelInfo")
	})

	it("state-keys：密钥只进 SECRETS_KEYS，入口行进 settings 字段", () => {
		const keys = fs.readFileSync("src/shared/storage/state-keys.ts", "utf8")
		const secretsBlock = keys.slice(keys.indexOf("const SECRETS_KEYS"), keys.indexOf("export const LocalStateKeys"))
		assert.match(secretsBlock, /"siliconflowApiKey"/)
		const settingsBlock = keys.slice(
			keys.indexOf("const API_HANDLER_SETTINGS_FIELDS"),
			keys.indexOf("const USER_SETTINGS_FIELDS"),
		)
		assert.doesNotMatch(settingsBlock, /siliconflowApiKey/, "⛔ 密钥进 settings 字段会被 undefined 覆盖（覆盖坑）")
		assert.match(settingsBlock, /siliconflowApiLine/)
		assert.match(settingsBlock, /planModeSiliconflowModelInfo/)
		assert.match(settingsBlock, /actModeSiliconflowModelInfo/)
	})

	it("core/api/index.ts：case + handler 参数全量透传", () => {
		const index = fs.readFileSync("src/core/api/index.ts", "utf8")
		assert.match(index, /import \{ SiliconflowHandler \} from "\.\/providers\/siliconflow"/)
		assert.match(index, /case "siliconflow":/)
		assert.match(index, /siliconflowApiKey: options\.siliconflowApiKey/)
		assert.match(index, /siliconflowApiLine/)
		assert.match(index, /planModeSiliconflowModelInfo/)
	})
})

// ---------------------------------------------------------------------------
// handler / 面板 / 邀请区
// ---------------------------------------------------------------------------

describe("硅基流动 handler 与诊断", () => {
	it("handler 头注纪律：v1 不发思考参数、不回传 reasoning_content（源码无 addReasoningContent）", () => {
		const handler = fs.readFileSync("src/core/api/providers/siliconflow.ts", "utf8")
		assert.ok(!handler.includes("addReasoningContent"), "多轮思维链回传范围官方无明文，v1 一律不回传")
		assert.ok(!handler.includes("reasoningEffort"), "v1 无思维强度槽")
		assert.match(handler, /clampSiliconflowOutputTokens\(/)
		assert.match(handler, /splitSiliconflowCacheTokens\(/)
		assert.match(handler, /calculateSiliconflowCost\(/)
	})

	it("诊断摘要：生效基址（按入口下拉推导）+ 密钥清单条目", () => {
		const diagnostics = fs.readFileSync("src/hosts/vscode/diagnostics.ts", "utf8")
		assert.match(diagnostics, /siliconflowBaseUrlForLine/)
		assert.match(diagnostics, /summary\.siliconflowBaseUrl/)
		assert.match(diagnostics, /"siliconflowApiKey"/)
	})

	it("基址常量：国内 .cn / 国际 .com（与官方一致）", () => {
		assert.equal(SILICONFLOW_CN_BASE_URL, "https://api.siliconflow.cn/v1")
		assert.equal(SILICONFLOW_INTL_BASE_URL, "https://api.siliconflow.com/v1")
	})
})

// ---------------------------------------------------------------------------
// 在线同步过滤（08 #282）
// ---------------------------------------------------------------------------

describe("硅基流动在线同步过滤（08 #282）", () => {
	it("proto：OpenAiModelsRequest 有 sub_type 字段（留空 = 旧行为，其余调用方不受影响）", () => {
		const models = fs.readFileSync("proto/cline/models.proto", "utf8")
		assert.match(models, /optional string sub_type = 4;/)
	})

	it("共享 handler：subType 非空才拼 sub_type= 参数（编码后拼进查询串）", () => {
		const refresh = fs.readFileSync("src/core/controller/models/refreshOpenAiModels.ts", "utf8")
		assert.match(refresh, /sub_type=/)
		assert.match(refresh, /encodeURIComponent\(/)
	})

	it("面板：同步请求带 subType，值来自共享常量（与请求侧单一来源）", () => {
		assert.equal(SILICONFLOW_MODEL_LIST_SUB_TYPE, "chat", "官方 sub_type 取值 chat（对话模型）")
		const panel = fs.readFileSync("webview-ui/src/components/settings/providers/SiliconflowProvider.tsx", "utf8")
		assert.match(panel, /subType: SILICONFLOW_MODEL_LIST_SUB_TYPE/)
	})
})

describe("硅基流动面板与邀请区", () => {
	it("邀请区仅国内站渲染；链接 / 邀请码是面板本地常量（用户 2026-11-28 提供）", () => {
		const panel = fs.readFileSync("webview-ui/src/components/settings/providers/SiliconflowProvider.tsx", "utf8")
		assert.match(panel, /apiLine === "china" && \(/, "⛔ 邀请区必须门控在国内站")
		assert.match(panel, /const SILICONFLOW_INVITE_URL = "https:\/\/cloud\.siliconflow\.cn\/i\/WhUsC4yx"/)
		assert.match(panel, /const SILICONFLOW_INVITE_CODE = "WhUsC4yx"/)
		assert.match(panel, /SILICONFLOW_INVITE_QR_DATA_URL/)
		assert.ok(!panel.includes("ReasoningEffortSelector"), "v1 无思维强度槽，面板不出思维强度选择器")
	})

	it("二维码模块：data: URL 直挂（本仓 webview 无二进制图片资产），base64 可解回 PNG 签名", () => {
		const module = fs.readFileSync("webview-ui/src/components/settings/providers/siliconflowInviteQr.ts", "utf8")
		assert.match(module, /export const SILICONFLOW_INVITE_QR_PNG_BASE64/)
		assert.match(module, /data:image\/png;base64,\$\{SILICONFLOW_INVITE_QR_PNG_BASE64\}/)
		const head = Buffer.from(SILICONFLOW_INVITE_QR_PNG_BASE64.slice(0, 24), "base64")
		assert.deepEqual([...head.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], "base64 必须是完整 PNG 开头")
	})

	it("双语 locale：providers.siliconflow.* 键齐备（zh-CN 与 en 同键集）", () => {
		for (const lng of ["zh-CN", "en"]) {
			const settings = JSON.parse(fs.readFileSync(`webview-ui/src/locales/${lng}/settings.json`, "utf8")) as {
				providers: Record<string, Record<string, string>>
			}
			const keys = Object.keys(settings.providers.siliconflow ?? {})
			assert.ok(keys.length >= 18, `${lng} 缺 providers.siliconflow 键（现 ${keys.length}）`)
			for (const key of ["lineLabel", "lineChina", "lineIntl", "inviteTitle", "inviteLinkButton", "priceNote"]) {
				assert.equal(typeof settings.providers.siliconflow[key], "string", `${lng} 缺 ${key}`)
			}
		}
		const zh = JSON.parse(fs.readFileSync("webview-ui/src/locales/zh-CN/settings.json", "utf8")) as {
			providers: Record<string, Record<string, string>>
		}
		assert.match(zh.providers.siliconflow.priceNote, /10k/)
	})
})

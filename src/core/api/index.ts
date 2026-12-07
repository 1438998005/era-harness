import { ApiConfiguration, ModelInfo, modelIdToWriteOnProviderSwitch } from "@shared/api"
import { resolveReasoningEffort } from "@shared/aux-model"
import { BIGMODEL_PLAN_BASE_URL } from "@shared/bigmodel-request"
import { Mode } from "@shared/storage/types"
import { ClineStorageMessage } from "@/shared/messages/content"
import { Logger } from "@/shared/services/Logger"
import { ClineTool } from "@/shared/tools"
import { BigmodelHandler } from "./providers/bigmodel"
import { DeepSeekHandler } from "./providers/deepseek"
import { FreeModelHandler } from "./providers/free"
import { MimoHandler } from "./providers/mimo"
import { MinimaxHandler } from "./providers/minimax"
import { MoonshotHandler } from "./providers/moonshot"
import { OpenAiHandler } from "./providers/openai"
import { SiliconflowHandler } from "./providers/siliconflow"
import { TencentHandler } from "./providers/tencent"
import { ApiStream, ApiStreamUsageChunk } from "./transform/stream"

export type CommonApiHandlerOptions = {
	onRetryAttempt?: ApiConfiguration["onRetryAttempt"]
}
export interface ApiHandler {
	createMessage(systemPrompt: string, messages: ClineStorageMessage[], tools?: ClineTool[], useResponseApi?: boolean): ApiStream
	getModel(): ApiHandlerModel
	getApiStreamUsage?(): Promise<ApiStreamUsageChunk | undefined>
	abort?(): void
}

export interface ApiHandlerModel {
	id: string
	info: ModelInfo
}

export interface ApiProviderInfo {
	providerId: string
	model: ApiHandlerModel
	mode: Mode
	customPrompt?: string // "compact"
}

export interface SingleCompletionHandler {
	completePrompt(prompt: string): Promise<string>
}

/**
 * era harness 只保留两个 provider：
 * - `deepseek`：DeepSeek 官方预设（默认）
 * - `openai`：OpenAI 兼容（自定义端点，填 baseUrl + key 即可接任何兼容服务）
 */
function createHandlerForProvider(
	apiProvider: string | undefined,
	options: Omit<ApiConfiguration, "apiProvider">,
	mode: Mode,
): ApiHandler {
	// 发请求前再校验一次「模型 id 属于谁」。
	// UI 上任何一条路径漏改都会把 A 家的模型名发到 B 家的端点：底部快速切换曾经就是这样，
	// 结果是 provider=deepseek + model=mimo-v2.6-pro → 打到 DeepSeek 官方报 402。
	// 判据与设置页共用 @shared/api，这里只是最后一道闸。
	const configuredModelId = mode === "plan" ? options.planModeApiModelId : options.actModeApiModelId
	const correctedModelId = modelIdToWriteOnProviderSwitch(apiProvider, configuredModelId)
	if (correctedModelId) {
		Logger.warn(
			`[api] provider=${apiProvider} 的模型 id "${configuredModelId}" 属于别家清单，本次请求改用默认档 ${correctedModelId}`,
		)
	}
	const apiModelId = correctedModelId ?? configuredModelId

	switch (apiProvider) {
		case "free":
			// 免费模型：OpenCode Zen + Kilo + OVH 三渠道路由，零配置可用（OVH 可选填 Key 提额；
			// 隐私开关开启时仅路由不收集提示词的渠道）
			return new FreeModelHandler({
				onRetryAttempt: options.onRetryAttempt,
				ovhApiKey: options.ovhAiEndpointsApiKey,
				excludeCollecting: options.freeExcludeCollecting,
				// 2026-11-08：第三个并列路由选项；true 时 handler 走 openrouter/free 单候选旁支。
				freeUseOpenRouterRouter: options.freeUseOpenRouterRouter,
				// KB 08 #242：全局一份、不分 plan/act。空 = 自动路由（#241 池序 + failover 原样生效）。
				pinnedModelId: options.pinnedModelId,
			})
		case "openai":
			return new OpenAiHandler({
				onRetryAttempt: options.onRetryAttempt,
				// 粘贴密钥时很容易带进首尾空白：`Bearer sk-xxx ` 会被服务端当成另一把 key（401）。
				// 统一在入口处吃掉，别指望用户肉眼看出多了一个空格。
				openAiApiKey: options.openAiApiKey?.trim(),
				openAiBaseUrl: options.openAiBaseUrl,
				openAiModelId: mode === "plan" ? options.planModeOpenAiModelId : options.actModeOpenAiModelId,
				openAiModelInfo: mode === "plan" ? options.planModeOpenAiModelInfo : options.actModeOpenAiModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
			})
		case "deepseek":
			return new DeepSeekHandler({
				onRetryAttempt: options.onRetryAttempt,
				deepSeekApiKey: options.deepSeekApiKey?.trim(),
				apiModelId,
				deepSeekModelInfo: mode === "plan" ? options.planModeDeepSeekModelInfo : options.actModeDeepSeekModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
			})
		case "mimo":
			return new MimoHandler({
				onRetryAttempt: options.onRetryAttempt,
				// 基址由密钥前缀（sk- / tp- / ttp-）决定，空白会让前缀判定和请求头一起错。
				mimoApiKey: options.mimoApiKey?.trim(),
				apiModelId,
				mimoModelInfo: mode === "plan" ? options.planModeMimoModelInfo : options.actModeMimoModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
			})
		case "bigmodel":
			return new BigmodelHandler({
				onRetryAttempt: options.onRetryAttempt,
				bigmodelApiKey: options.bigmodelApiKey?.trim(),
				apiModelId,
				bigmodelModelInfo: mode === "plan" ? options.planModeBigmodelModelInfo : options.actModeBigmodelModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
			})
		case "moonshot":
			return new MoonshotHandler({
				onRetryAttempt: options.onRetryAttempt,
				// 基址由设置页入口下拉（moonshotApiLine）决定，两站密钥不互通；
				// 空白会让 Bearer 头一起错，统一在入口处吃掉。
				moonshotApiKey: options.moonshotApiKey?.trim(),
				apiModelId,
				moonshotModelInfo: mode === "plan" ? options.planModeMoonshotModelInfo : options.actModeMoonshotModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
				apiLine: options.moonshotApiLine,
			})
		case "bigmodel-plan":
			// 智谱 GLM 套餐（Coding Plan）：同一个 handler，换基址 + 换计费口径。
			// Key 与按量不通用，但用户若只填了按量那把，回落到它也算给个机会（服务端会明确报 Key 类型不符）。
			return new BigmodelHandler({
				onRetryAttempt: options.onRetryAttempt,
				bigmodelApiKey: (options.bigmodelPlanApiKey ?? options.bigmodelApiKey)?.trim(),
				apiModelId,
				bigmodelModelInfo: mode === "plan" ? options.planModeBigmodelPlanModelInfo : options.actModeBigmodelPlanModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
				baseUrlOverride: BIGMODEL_PLAN_BASE_URL,
				billingMode: "plan",
			})
		case "tencent-tokenhub":
			// 腾讯云 TokenHub 按量：基址由入口下拉（tencentTokenhubApiLine，默认广州）决定
			return new TencentHandler({
				onRetryAttempt: options.onRetryAttempt,
				tencentTokenhubApiKey: options.tencentTokenhubApiKey?.trim(),
				apiModelId,
				tencentTokenhubModelInfo:
					mode === "plan" ? options.planModeTencentTokenhubModelInfo : options.actModeTencentTokenhubModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
				apiLine: options.tencentTokenhubApiLine,
			})
		case "tencent-coding-plan":
			// 腾讯云 Coding Plan 套餐：固定 lkeap 套餐基址 + sk-sp- 专属 Key，按请求次数计费。
			// 两把 Key 官方明示不互通，不做跨入口回落（区别于 bigmodel-plan，见 handler 注释）。
			return new TencentHandler({
				onRetryAttempt: options.onRetryAttempt,
				tencentCodingPlanApiKey: options.tencentCodingPlanApiKey?.trim(),
				apiModelId,
				tencentCodingPlanModelInfo:
					mode === "plan" ? options.planModeTencentCodingPlanModelInfo : options.actModeTencentCodingPlanModelInfo,
				billingMode: "plan",
			})
		case "siliconflow":
			// 硅基流动（2026-11-28，KB 08 #281）：OpenAI 兼容，基址由入口下拉（siliconflowApiLine，
			// 默认国内站）决定；v1 不发思考参数、不回传 reasoning_content（取舍见 handler 头注）。
			return new SiliconflowHandler({
				onRetryAttempt: options.onRetryAttempt,
				siliconflowApiKey: options.siliconflowApiKey?.trim(),
				apiModelId,
				siliconflowModelInfo:
					mode === "plan" ? options.planModeSiliconflowModelInfo : options.actModeSiliconflowModelInfo,
				apiLine: options.siliconflowApiLine,
			})
		case "minimax":
			// MiniMax（2026-12-07，KB 08 #288）：OpenAI 兼容，基址由入口下拉（minimaxApiLine，
			// 默认国内站）决定；思考档位 reasoning_effort 仅内置清单发送，多轮回传
			// reasoning_content（取舍见 handler 头注）。
			return new MinimaxHandler({
				onRetryAttempt: options.onRetryAttempt,
				minimaxApiKey: options.minimaxApiKey?.trim(),
				apiModelId,
				minimaxModelInfo: mode === "plan" ? options.planModeMinimaxModelInfo : options.actModeMinimaxModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
				apiLine: options.minimaxApiLine,
			})
		default:
			// 未配置或历史配置里的未知 provider：回落 DeepSeek（产品默认预设）
			if (apiProvider) {
				Logger.warn(`未知 apiProvider "${apiProvider}"，已回落 DeepSeek`)
			}
			return new DeepSeekHandler({
				onRetryAttempt: options.onRetryAttempt,
				deepSeekApiKey: options.deepSeekApiKey?.trim(),
				apiModelId,
				deepSeekModelInfo: mode === "plan" ? options.planModeDeepSeekModelInfo : options.actModeDeepSeekModelInfo,
				reasoningEffort: resolveReasoningEffort(apiProvider, options, mode),
			})
	}
}

export function buildApiHandler(configuration: ApiConfiguration, mode: Mode): ApiHandler {
	const { planModeApiProvider, actModeApiProvider, ...options } = configuration

	const apiProvider = mode === "plan" ? planModeApiProvider : actModeApiProvider

	// era harness: DeepSeek / OpenAI 兼容不做 thinking budget 裁剪（该字段随非目标 provider 已剥离）
	return createHandlerForProvider(apiProvider, options, mode)
}

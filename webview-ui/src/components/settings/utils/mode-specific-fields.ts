import type { ApiConfiguration } from "@shared/api"
import type { Mode } from "@shared/storage/types"

/**
 * Gets mode-specific field values from API configuration
 * @param apiConfiguration The API configuration object
 * @param mode The current mode ("plan" or "act")
 * @returns Object containing mode-specific field values for clean destructuring
 *
 * era harness: 保留完整输出键形状以兼容既有消费方；仅 DeepSeek / OpenAI 兼容相关的值有效，
 * 其余 provider 字段恒为 undefined（其对应的配置字段已随减法剥离）。
 *
 * 拆分说明（2026-11-28，KB 08 #281）：原在 providerUtils.ts 内，该文件逼近 20KB 闸门，
 * 硅基流动的 siliconflowModelInfo 行加进去会超（#233/#281 同款拆法）；原路径保留再导出，
 * 既有 import 全部不动。
 */
export function getModeSpecificFields(apiConfiguration: ApiConfiguration | undefined, mode: Mode) {
	if (!apiConfiguration) {
		return {
			// Core fields
			apiProvider: undefined,
			apiModelId: undefined,

			// Provider-specific model IDs
			openAiModelId: undefined,

			// Model info objects
			openAiModelInfo: undefined,
			deepSeekModelInfo: undefined,
			mimoModelInfo: undefined,
			bigmodelModelInfo: undefined,
			bigmodelPlanModelInfo: undefined,
			moonshotModelInfo: undefined,
			tencentTokenhubModelInfo: undefined,
			tencentCodingPlanModelInfo: undefined,
			siliconflowModelInfo: undefined,
			minimaxModelInfo: undefined,

			// Other mode-specific fields
			thinkingBudgetTokens: undefined,
			reasoningEffort: undefined,
		}
	}

	return {
		// Core fields
		apiProvider: mode === "plan" ? apiConfiguration.planModeApiProvider : apiConfiguration.actModeApiProvider,
		apiModelId: mode === "plan" ? apiConfiguration.planModeApiModelId : apiConfiguration.actModeApiModelId,

		// Provider-specific model IDs (era harness: 仅 OpenAI 兼容保留)
		openAiModelId: mode === "plan" ? apiConfiguration.planModeOpenAiModelId : apiConfiguration.actModeOpenAiModelId,

		// Model info objects (era harness: 仅 OpenAI 兼容 / DeepSeek 保留)
		openAiModelInfo: mode === "plan" ? apiConfiguration.planModeOpenAiModelInfo : apiConfiguration.actModeOpenAiModelInfo,
		deepSeekModelInfo:
			mode === "plan" ? apiConfiguration.planModeDeepSeekModelInfo : apiConfiguration.actModeDeepSeekModelInfo,
		mimoModelInfo: mode === "plan" ? apiConfiguration.planModeMimoModelInfo : apiConfiguration.actModeMimoModelInfo,
		bigmodelModelInfo:
			mode === "plan" ? apiConfiguration.planModeBigmodelModelInfo : apiConfiguration.actModeBigmodelModelInfo,
		bigmodelPlanModelInfo:
			mode === "plan" ? apiConfiguration.planModeBigmodelPlanModelInfo : apiConfiguration.actModeBigmodelPlanModelInfo,
		moonshotModelInfo:
			mode === "plan" ? apiConfiguration.planModeMoonshotModelInfo : apiConfiguration.actModeMoonshotModelInfo,
		tencentTokenhubModelInfo:
			mode === "plan"
				? apiConfiguration.planModeTencentTokenhubModelInfo
				: apiConfiguration.actModeTencentTokenhubModelInfo,
		tencentCodingPlanModelInfo:
			mode === "plan"
				? apiConfiguration.planModeTencentCodingPlanModelInfo
				: apiConfiguration.actModeTencentCodingPlanModelInfo,
		siliconflowModelInfo:
			mode === "plan" ? apiConfiguration.planModeSiliconflowModelInfo : apiConfiguration.actModeSiliconflowModelInfo,
		minimaxModelInfo: mode === "plan" ? apiConfiguration.planModeMinimaxModelInfo : apiConfiguration.actModeMinimaxModelInfo,

		// Other mode-specific fields (thinking budget 随非目标 provider 已剥离)
		thinkingBudgetTokens: undefined,
		reasoningEffort: mode === "plan" ? apiConfiguration.planModeReasoningEffort : apiConfiguration.actModeReasoningEffort,
	}
}

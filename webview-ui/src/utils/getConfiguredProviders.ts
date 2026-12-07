import type { ApiConfiguration, ApiProvider } from "@shared/api"
import PROVIDERS from "@shared/providers/providers.json"
import type { RemoteConfigFields } from "@shared/storage/state-keys"

/**
 * Returns a list of API providers that are configured (have required credentials/settings)
 * Based on validation logic from validate.ts
 *
 * era harness: 仅保留 DeepSeek 与 OpenAI 兼容两种 provider，其余设定已随减法剥离。
 */
export function getConfiguredProviders(
	remoteConfig: Partial<RemoteConfigFields> | undefined,
	apiConfiguration: ApiConfiguration | undefined,
): ApiProvider[] {
	if (remoteConfig?.remoteConfiguredProviders?.length) {
		return remoteConfig.remoteConfiguredProviders
	}

	const configured: ApiProvider[] = []

	if (!apiConfiguration) {
		return configured
	}

	// DeepSeek - requires API key
	if (apiConfiguration.deepSeekApiKey) {
		configured.push("deepseek")
	}

	// Xiaomi MiMo - requires API key
	if (apiConfiguration.mimoApiKey) {
		configured.push("mimo")
	}

	// 智谱 BigModel（按量）- requires API key（此前漏判：填了 Key 也不被认作"已配置"）
	if (apiConfiguration.bigmodelApiKey) {
		configured.push("bigmodel")
	}

	// 智谱 GLM 套餐（Coding Plan）- 独立的套餐 Key，与按量互不通用
	if (apiConfiguration.bigmodelPlanApiKey) {
		configured.push("bigmodel-plan")
	}

	// Kimi (Moonshot) - requires API key（入口由 moonshotApiLine 决定，key 本身即可判已配置）
	if (apiConfiguration.moonshotApiKey) {
		configured.push("moonshot")
	}

	// 腾讯云（KB 08 #270）：按量（sk-，入口由 tencentTokenhubApiLine 决定）与 Coding Plan
	// 套餐（sk-sp-）两把 Key 官方明示不互通，分别判已配置
	if (apiConfiguration.tencentTokenhubApiKey) {
		configured.push("tencent-tokenhub")
	}
	if (apiConfiguration.tencentCodingPlanApiKey) {
		configured.push("tencent-coding-plan")
	}

	// 硅基流动（KB 08 #281）：入口由 siliconflowApiLine 决定，key 本身即可判已配置
	if (apiConfiguration.siliconflowApiKey) {
		configured.push("siliconflow")
	}

	// MiniMax（KB 08 #288）：入口由 minimaxApiLine 决定，key 本身即可判已配置
	if (apiConfiguration.minimaxApiKey) {
		configured.push("minimax")
	}

	// OpenAI Compatible - requires base URL and API key, OR has model configured
	if (
		(apiConfiguration.openAiBaseUrl && apiConfiguration.openAiApiKey) ||
		apiConfiguration.planModeOpenAiModelId ||
		apiConfiguration.actModeOpenAiModelId
	) {
		configured.push("openai")
	}

	return configured
}

/**
 * Get provider display label from provider value
 * Uses the canonical providers.json as source of truth
 */
export function getProviderLabel(provider: ApiProvider): string {
	const providerEntry = PROVIDERS.list.find((p) => p.value === provider)
	return providerEntry?.label || provider
}

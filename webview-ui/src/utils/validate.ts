import { ApiConfiguration, ApiProvider } from "@shared/api"
import { PROVIDER_SECRET_KEY } from "@shared/aux-model"
import PROVIDERS from "@shared/providers/providers.json"
import { Mode } from "@shared/storage/types"
import { getModeSpecificFields } from "@/components/settings/utils/providerUtils"

/** provider → 面板上的中文名（提示语要指名道姓，笼统说「请填写密钥」用户不知道该填哪个框） */
const PROVIDER_LABELS = new Map<string, string>((PROVIDERS as any).list.map((item: any) => [item.value, item.label]))

/** 免密通道：free 走平台共享池，没有密钥槽 */
const KEYLESS_PROVIDERS: ApiProvider[] = ["free"]

/**
 * 当前 provider 自己那个密钥槽（与请求侧 `buildApiHandler` 共用 `PROVIDER_SECRET_KEY`）。
 * 未覆盖的 provider 返回 undefined —— 校验层不另造一张表（另写一份必然漂移）。
 */
export function requiredSecretField(provider: ApiProvider | undefined): keyof ApiConfiguration | undefined {
	return provider ? PROVIDER_SECRET_KEY[provider] : undefined
}

/**
 * 首启/设置页的配置校验。
 *
 * 旧实现只写了 `deepseek` 和 `openai` 两个 case（KB 08 #304）：11 个 provider 里 9 个
 * 填个模型 ID 就能过，首启的大门对所有国内通道形同虚设；而请求侧按 `PROVIDER_SECRET_KEY`
 * 读的是各自的槽位，用户进到对话才拿到 401。现在按同一张表逐个查自己的槽位。
 */
export function validateApiConfiguration(currentMode: Mode, apiConfiguration?: ApiConfiguration): string | undefined {
	if (!apiConfiguration) {
		return undefined
	}

	const { apiProvider, openAiModelId } = getModeSpecificFields(apiConfiguration, currentMode)

	if (apiProvider === "openai") {
		if (!apiConfiguration.openAiBaseUrl || !apiConfiguration.openAiApiKey || !openAiModelId) {
			return "请填写有效的 Base URL、API 密钥与模型 ID。"
		}
		return undefined
	}

	if (!apiProvider || KEYLESS_PROVIDERS.includes(apiProvider)) {
		return undefined
	}

	const secretField = requiredSecretField(apiProvider)
	if (!secretField) {
		// provider 表里有、密钥表里没有：属于接线漏项，宁可挡住也不要在请求时才炸
		return `${PROVIDER_LABELS.get(apiProvider) ?? apiProvider} 缺少密钥配置项，请改用其他提供方或反馈该问题。`
	}

	const value = apiConfiguration[secretField]
	if (typeof value !== "string" || value.trim().length === 0) {
		return `请填写 ${PROVIDER_LABELS.get(apiProvider) ?? apiProvider} 的 API 密钥，或改用其他提供方。`
	}

	return undefined
}

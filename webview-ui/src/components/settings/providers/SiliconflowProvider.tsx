import { type ModelInfo, resolveSiliconflowModelId, siliconflowModels } from "@shared/api"
import {
	SILICONFLOW_DEFAULT_API_LINE,
	SILICONFLOW_DOCS_URL,
	SILICONFLOW_MODEL_LIST_SUB_TYPE,
	type SiliconflowApiLine,
	siliconflowBaseUrlForLine,
	siliconflowConsoleUrlForLine,
} from "@shared/siliconflow-request"
import { Mode } from "@shared/storage/types"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { CopyButton } from "@/components/common/CopyButton"
import { Button } from "@/components/ui/button"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ModelsServiceClient, UiServiceClient } from "@/services/grpc-client"
import { ApiKeyField } from "../common/ApiKeyField"
import { ModelInfoView } from "../common/ModelInfoView"
import { ModelSelector } from "../common/ModelSelector"
import { mergeLiveModelIds, nextProviderModelIds, normalizeApiConfiguration } from "../utils/providerUtils"
import { useApiConfigurationHandlers } from "../utils/useApiConfigurationHandlers"
import { SILICONFLOW_INVITE_QR_DATA_URL } from "./siliconflowInviteQr"

// 面板本地常量（同 MiMo 面板写法）：用户自己的邀请链接与邀请码（2026-11-28 用户提供并确认）。
// 官方「推荐官」活动是国内站专属 → 邀请区只在入口=国内站时渲染。
const SILICONFLOW_INVITE_URL = "https://cloud.siliconflow.cn/i/WhUsC4yx"
const SILICONFLOW_INVITE_CODE = "WhUsC4yx"

const BUILTIN_MODELS = siliconflowModels as Record<string, ModelInfo>

/** API 返回了本地没有的模型时用的保守元数据（不带价格：未知模型标错价 = 算错账） */
const FALLBACK_MODEL_INFO: ModelInfo = {
	contextWindow: 131_072,
	maxTokens: 65_536,
	supportsImages: false,
	supportsPromptCache: false,
	supportsReasoning: true,
}

/** 按小写命中内置清单：在线同步回来的 id 大小写可能与清单不一致。 */
function modelInfoFor(id: string): ModelInfo {
	const knownId = resolveSiliconflowModelId(id)
	return (knownId && BUILTIN_MODELS[knownId]) || FALLBACK_MODEL_INFO
}

/** 二维码显示尺寸（原片 175×175；点击在两档间切换——默认紧凑，要看清细节点一下）。 */
const QR_SIZE_SMALL = 110
const QR_SIZE_LARGE = 220

interface SiliconflowProviderProps {
	showModelOptions: boolean
	isPopup?: boolean
	currentMode: Mode
}

/**
 * 硅基流动（SiliconFlow）配置（2026-11-28 新增，KB 08 #281）。
 *
 * 国内/国际双入口下拉（默认国内站；两站独立控制台、各自建钥，换站必须换 Key）——判据
 * 单一来源在 @shared/siliconflow-request，设置页显示、在线同步与请求侧共用同一份；
 * 模型清单以 `GET /v1/models` 在线同步并入内置清单（与 Kimi/DeepSeek/MiMo 同款）。
 *
 * 邀请区（**仅入口=国内站时显示**）：邀请链接 / 邀请码 / 二维码。官方「推荐官」活动
 * （至 2026-12-31，双方各得 16 元代金券）是**国内站专属**，国际站不显示。链接与邀请码
 * 是面板本地常量（同 MiMo 面板写法）；二维码是 base64 data URL（本仓 webview 无二进制
 * 图片资产，CSP 的 img-src 已允许 data:），原片深色模块配透明底 → 垫白色圆角底板。
 *
 * v1 不提供思维强度选择器：请求侧不发任何思考参数（enable_thinking / reasoning_effort
 * 都不碰），多轮思维链回传范围官方无明文——取舍与待对账项见 handler 头注与知识库 29。
 */
export const SiliconflowProvider = ({ showModelOptions, isPopup, currentMode }: SiliconflowProviderProps) => {
	const { t } = useTranslation("settings")
	const { apiConfiguration, planActSeparateModelsSetting } = useExtensionState()
	const { handleFieldChange, handleModeFieldsChange } = useApiConfigurationHandlers()

	const { selectedModelId, selectedModelInfo } = normalizeApiConfiguration(apiConfiguration, currentMode)

	const apiKey = apiConfiguration?.siliconflowApiKey || ""
	const apiLine = (apiConfiguration?.siliconflowApiLine as SiliconflowApiLine | undefined) ?? SILICONFLOW_DEFAULT_API_LINE
	const [liveModelIds, setLiveModelIds] = useState<string[] | null>(null)
	const [isRefreshing, setIsRefreshing] = useState(false)
	const [syncError, setSyncError] = useState<string | null>(null)
	// #232 竞态守卫：每次发起或失效都自增一代；响应回来时只有仍是最新一代才允许写 state
	const requestIdRef = useRef(0)
	const [qrSize, setQrSize] = useState(QR_SIZE_SMALL)

	const refreshModels = useCallback(async (key: string, line: SiliconflowApiLine) => {
		requestIdRef.current += 1
		const requestId = requestIdRef.current
		if (!key) {
			setLiveModelIds(null)
			setSyncError(null)
			setIsRefreshing(false)
			return
		}
		setIsRefreshing(true)
		try {
			const response = await ModelsServiceClient.refreshOpenAiModels({
				metadata: {},
				baseUrl: siliconflowBaseUrlForLine(line),
				apiKey: key,
				// 08 #282：只取对话模型（sub_type=chat），嵌入/生图等不混进下拉
				subType: SILICONFLOW_MODEL_LIST_SUB_TYPE,
			} as any)
			if (requestId !== requestIdRef.current) {
				return // 已被更新的输入/刷新作废：旧响应不写回
			}
			const ids = (response?.values ?? []).filter((id): id is string => !!id)
			setLiveModelIds(ids.length > 0 ? ids : null)
			setSyncError(ids.length > 0 ? null : "接口返回了 0 个模型（密钥有效，但账号下没有可用模型）")
		} catch (error) {
			if (requestId !== requestIdRef.current) {
				return // 过期错误同样不覆盖新结果
			}
			// 离线或 Key 无效时不打断配置流程，但要把原因显示出来（MiMo 卡同款教训）
			setLiveModelIds(null)
			setSyncError(error instanceof Error ? error.message : String(error))
		} finally {
			if (requestId === requestIdRef.current) {
				setIsRefreshing(false)
			}
		}
	}, [])

	// 输入 Key 后自动拉一次；防抖避免逐字符请求（与 Kimi/DeepSeek/MiMo 同款）
	useEffect(() => {
		if (!apiKey) {
			requestIdRef.current += 1
			setLiveModelIds(null)
			setSyncError(null)
			setIsRefreshing(false)
			return
		}
		const timer = setTimeout(() => void refreshModels(apiKey, apiLine), 800)
		return () => {
			clearTimeout(timer)
			requestIdRef.current += 1
		}
	}, [apiKey, apiLine, refreshModels])

	// 内置清单打底、在线清单并入（#62）：在线结果只加不换，避免内置在售款被同步结果抹掉
	const models = useMemo<Record<string, ModelInfo>>(
		() => mergeLiveModelIds(BUILTIN_MODELS, liveModelIds ?? [], resolveSiliconflowModelId, modelInfoFor, selectedModelId),
		[liveModelIds, selectedModelId],
	)

	const open = (url: string) => void UiServiceClient.openUrl({ value: url }).catch(console.error)

	return (
		<div>
			{/* 入口下拉：国内站（默认）/ 国际站。值落 siliconflowApiLine，请求侧与控制台链接共用同一判据 */}
			<div className="flex flex-col gap-1 mb-1">
				<span className="text-xs font-medium">{t("providers.siliconflow.lineLabel")}</span>
				<select
					className="w-full text-xs rounded px-2 py-1.5 cursor-pointer"
					onChange={(e) => void handleFieldChange("siliconflowApiLine", e.target.value)}
					style={{
						background: "var(--vscode-dropdown-background)",
						color: "var(--vscode-dropdown-foreground)",
						border: "1px solid var(--vscode-dropdown-border)",
					}}
					value={apiLine}>
					<option value="china">{t("providers.siliconflow.lineChina")}</option>
					<option value="intl">{t("providers.siliconflow.lineIntl")}</option>
				</select>
				<p className="text-xs m-0" style={{ color: "var(--vscode-descriptionForeground)" }}>
					{t("providers.siliconflow.lineHint")}
				</p>
				<p className="text-xs m-0" style={{ color: "var(--vscode-descriptionForeground)" }}>
					当前调用入口：{siliconflowBaseUrlForLine(apiLine)}
				</p>
			</div>

			<ApiKeyField
				initialValue={apiConfiguration?.siliconflowApiKey || ""}
				onChange={(value) => handleFieldChange("siliconflowApiKey", value)}
				providerName="硅基流动 SiliconFlow"
				signupUrl={siliconflowConsoleUrlForLine(apiLine)}
			/>

			<div className="flex flex-wrap items-center gap-2 mt-2">
				<Button onClick={() => open(siliconflowConsoleUrlForLine(apiLine))} size="sm" variant="outline-primary">
					{t("providers.siliconflow.consoleButton")}
				</Button>
				<Button onClick={() => open(SILICONFLOW_DOCS_URL)} size="sm" variant="outline-primary">
					{t("providers.siliconflow.docsButton")}
				</Button>
			</div>

			{/* 邀请区：仅国内站显示（推荐官活动是国内站专属，国际站不显示邀请内容） */}
			{apiLine === "china" && (
				<div
					className="mt-3 flex flex-col gap-2 rounded p-3"
					style={{
						background: "color-mix(in srgb, var(--vscode-foreground) 4%, transparent)",
						border: "1px solid var(--vscode-panel-border)",
					}}>
					<div className="text-xs font-semibold">{t("providers.siliconflow.inviteTitle")}</div>
					<p className="text-xs m-0" style={{ color: "var(--vscode-descriptionForeground)" }}>
						{t("providers.siliconflow.inviteHint")}
					</p>
					<div className="flex flex-wrap items-center gap-2">
						<Button onClick={() => open(SILICONFLOW_INVITE_URL)} size="sm">
							{t("providers.siliconflow.inviteLinkButton")}
						</Button>
						<CopyButton ariaLabel={t("providers.siliconflow.inviteCopyCode")} textToCopy={SILICONFLOW_INVITE_CODE} />
						<span className="text-xs" style={{ color: "var(--vscode-descriptionForeground)" }}>
							{t("providers.siliconflow.inviteCodeLabel")}：{SILICONFLOW_INVITE_CODE}
						</span>
					</div>
					<div className="flex items-center gap-3">
						{/* 原片深色模块 + 透明底 → 垫白色圆角底板，暗色主题也能扫；点击切换大小 */}
						<img
							alt={t("providers.siliconflow.inviteTitle")}
							className="shrink-0"
							height={qrSize}
							onClick={() => setQrSize((size) => (size === QR_SIZE_SMALL ? QR_SIZE_LARGE : QR_SIZE_SMALL))}
							src={SILICONFLOW_INVITE_QR_DATA_URL}
							style={{ borderRadius: 8, background: "#FFFFFF", padding: 6, cursor: "zoom-in" }}
							title={t("providers.siliconflow.qrToggleHint")}
							width={qrSize}
						/>
						<p className="text-xs m-0" style={{ color: "var(--vscode-descriptionForeground)" }}>
							{t("providers.siliconflow.qrHint")}
						</p>
					</div>
				</div>
			)}

			{showModelOptions && (
				<>
					<ModelSelector
						label={t("settings.model")}
						models={models}
						onChange={(e: any) => {
							const modelId = e.target.value as string
							handleModeFieldsChange(
								{
									modelId: { plan: "planModeApiModelId", act: "actModeApiModelId" },
									modelInfo: {
										plan: "planModeSiliconflowModelInfo",
										act: "actModeSiliconflowModelInfo",
									},
									// #52：设置页与快速切换双写同一份 per-provider 记忆
									providerModelIds: { plan: "planModeProviderModelIds", act: "actModeProviderModelIds" },
								},
								{
									modelId,
									modelInfo: models[modelId],
									providerModelIds: nextProviderModelIds(
										apiConfiguration,
										"siliconflow",
										modelId,
										currentMode,
										planActSeparateModelsSetting,
									),
								},
								currentMode,
							)
						}}
						selectedModelId={selectedModelId}
					/>

					<div className="flex items-center justify-between mt-1">
						<span className="text-xs text-(--vscode-descriptionForeground)">
							{liveModelIds
								? t("providers.siliconflow.syncOk", { count: liveModelIds.length })
								: apiKey
									? t("providers.siliconflow.syncFail")
									: t("providers.siliconflow.syncIdle")}
						</span>
						<button
							className="text-xs underline bg-transparent border-none cursor-pointer p-0"
							disabled={!apiKey || isRefreshing}
							onClick={() => void refreshModels(apiKey, apiLine)}
							style={{ color: "var(--vscode-textLink-foreground)", opacity: apiKey ? 1 : 0.5 }}
							type="button">
							{isRefreshing ? t("providers.siliconflow.refreshing") : t("providers.siliconflow.refresh")}
						</button>
					</div>

					{apiKey && syncError && (
						<div className="mt-1" style={{ color: "var(--vscode-editorWarning-foreground)" }}>
							<p className="text-xs m-0">同步失败原因：{syncError}</p>
							<p className="text-xs m-0 mt-1">
								若原因里是
								401，先核对密钥与入口是否同一站：国内站密钥只能配国内站入口（api.siliconflow.cn），国际站密钥要切到国际站入口（api.siliconflow.com）。
							</p>
						</div>
					)}

					<ModelInfoView isPopup={isPopup} modelInfo={selectedModelInfo} selectedModelId={selectedModelId} />

					{liveModelIds && selectedModelId && !resolveSiliconflowModelId(selectedModelId) && (
						<p className="text-xs m-0 mt-1" style={{ color: "var(--vscode-editorWarning-foreground)" }}>
							{t("providers.siliconflow.unknownModel")}
						</p>
					)}

					<p className="text-xs m-0 mt-1" style={{ color: "var(--vscode-descriptionForeground)" }}>
						{t("providers.siliconflow.priceNote")}
					</p>
				</>
			)}
		</div>
	)
}

import { ADVISOR_DEFAULT_SENTINEL, ADVISOR_INHERIT_SENTINEL, normalizeAdvisorMode } from "@shared/advisor"
import type { ApiProvider, ModelInfo } from "@shared/api"
import { AUXILIARY_SUPPORTED_PROVIDERS } from "@shared/aux-model"
import { UpdateTaskSettingsRequest } from "@shared/proto/cline/state"
import { useMemo } from "react"
import { auxProviderLabel, auxProviderModels } from "@/components/settings/utils/aux-provider-catalog"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "@/services/grpc-client"

/**
 * 聊天底部「模型快速切换」菜单里的「顾问」区块：只在本对话覆盖顾问模型。
 *
 * - 仅在顾问已开启时显示（与设置页文案「开启后在模型菜单里选择顾问」一致）；
 * - 三个语义：跟随全局默认（`__default__`）/ 与主模型相同（`inherit`）/ 指定某家某个模型；
 * - 写入走 `updateTaskSettings`（任务级覆盖，不污染全局默认）；服务端无活动任务时会抛错，
 *   这里吞掉并打日志，不打断菜单交互。
 * - 注意：本组件不能带 `data-provider` 属性，也不渲染与主菜单重复的唯一文本
 *   （`ModelQuickSwitchMenu.test.tsx` 会按 `[data-provider]` 与 `getByText` 断言菜单条目）。
 */

const SEP = "::"

function encodeAdvisorOption(provider: string, modelId: string): string {
	return `${provider}${SEP}${modelId}`
}

function decodeAdvisorOption(value: string): { provider: string; modelId: string } {
	const index = value.indexOf(SEP)
	if (index < 0) {
		return { provider: value, modelId: "" }
	}
	return { provider: value.slice(0, index), modelId: value.slice(index + SEP.length) }
}

const dimColor = "var(--vscode-descriptionForeground, #AAAAAA)"
const textColor = "var(--vscode-foreground, #E7E7E7)"
const borderColor = "var(--vscode-panel-border, #3C3C3C)"
const inputBg = "var(--vscode-dropdown-background, #3C3C3C)"

function updateAdvisorTaskModel(provider: string, modelId: string): void {
	StateServiceClient.updateTaskSettings(
		UpdateTaskSettingsRequest.create({
			settings: {
				advisorTaskProvider: provider,
				advisorTaskModelId: modelId,
			},
		}),
	).catch((error) => {
		console.error("Failed to update advisor task model:", error)
	})
}

export const AdvisorModelMenuSection: React.FC = () => {
	const state = useExtensionState()
	const advisorEnabled = state.advisorEnabled === true
	const defaultProvider = state.advisorDefaultProvider ?? ""
	const defaultModelId = state.advisorDefaultModelId ?? ""
	const taskProvider = state.advisorTaskProvider ?? ADVISOR_DEFAULT_SENTINEL
	const taskModelId = state.advisorTaskModelId ?? ""
	const advisorMode = normalizeAdvisorMode(state.advisorMode)

	const options = useMemo(() => {
		const items: { value: string; label: string }[] = []
		for (const provider of AUXILIARY_SUPPORTED_PROVIDERS) {
			const models = auxProviderModels(provider as ApiProvider)
			const modelIds = models ? Object.keys(models) : []
			if (models && modelIds.length > 0) {
				for (const id of modelIds) {
					const info = models[id] as ModelInfo | undefined
					const name = info?.name || id
					items.push({
						value: encodeAdvisorOption(provider, id),
						label: name === id ? name : `${name}（${id}）`,
					})
				}
			} else {
				items.push({
					value: encodeAdvisorOption(provider, ""),
					label: provider === "free" ? "免费模型（自动路由）" : `${auxProviderLabel(provider)} · 默认`,
				})
			}
		}
		return items
	}, [])

	if (!advisorEnabled) {
		return null
	}

	const explicit = taskProvider && taskProvider !== ADVISOR_DEFAULT_SENTINEL && taskProvider !== ADVISOR_INHERIT_SENTINEL
	const currentValue =
		taskProvider === ADVISOR_INHERIT_SENTINEL
			? ADVISOR_INHERIT_SENTINEL
			: explicit
				? encodeAdvisorOption(taskProvider, taskModelId)
				: ADVISOR_DEFAULT_SENTINEL
	const defaultLabel = defaultProvider
		? `${auxProviderLabel(defaultProvider)}${defaultModelId ? ` · ${defaultModelId}` : ""}`
		: "跟随主模型"
	const currentMissing =
		currentValue !== ADVISOR_DEFAULT_SENTINEL &&
		currentValue !== ADVISOR_INHERIT_SENTINEL &&
		!options.some((option) => option.value === currentValue)
	const modeLabel = advisorMode === "proactive" ? "主动审阅" : "主模型按需调用"

	return (
		<div style={{ borderTop: `1px solid ${borderColor}`, padding: "8px 12px 10px" }}>
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
					<span style={{ fontSize: 12, color: textColor }}>顾问</span>
					<span
						style={{
							fontSize: 9,
							lineHeight: "14px",
							padding: "0 4px",
							border: `1px solid ${borderColor}`,
							borderRadius: 4,
							color: dimColor,
						}}>
						Beta
					</span>
				</span>
				<span style={{ fontSize: 10, color: dimColor, flexShrink: 0 }}>{modeLabel}</span>
			</div>
			<div style={{ marginTop: 6, fontSize: 11, lineHeight: "16px", color: dimColor }}>
				本对话使用的顾问模型，只影响当前对话。
			</div>
			<select
				aria-label="本对话的顾问模型"
				onChange={(event) => {
					const value = event.target.value
					if (value === ADVISOR_DEFAULT_SENTINEL) {
						updateAdvisorTaskModel(ADVISOR_DEFAULT_SENTINEL, "")
						return
					}
					if (value === ADVISOR_INHERIT_SENTINEL) {
						updateAdvisorTaskModel(ADVISOR_INHERIT_SENTINEL, "")
						return
					}
					const next = decodeAdvisorOption(value)
					updateAdvisorTaskModel(next.provider, next.modelId)
				}}
				style={{
					marginTop: 6,
					width: "100%",
					height: 28,
					fontSize: 11,
					color: textColor,
					backgroundColor: inputBg,
					border: `1px solid ${borderColor}`,
					borderRadius: 4,
					padding: "0 6px",
				}}
				value={currentValue}>
				<option value={ADVISOR_DEFAULT_SENTINEL}>跟随默认（{defaultLabel}）</option>
				<option value={ADVISOR_INHERIT_SENTINEL}>与主模型相同</option>
				{currentMissing && (
					<option value={currentValue}>
						{auxProviderLabel(taskProvider)} · {taskModelId || "默认"}
					</option>
				)}
				{AUXILIARY_SUPPORTED_PROVIDERS.map((provider) => {
					const providerOptions = options.filter((option) => option.value.startsWith(`${provider}${SEP}`))
					if (providerOptions.length === 0) {
						return null
					}
					return (
						<optgroup key={provider} label={auxProviderLabel(provider)}>
							{providerOptions.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</optgroup>
					)
				})}
			</select>
		</div>
	)
}

export default AdvisorModelMenuSection

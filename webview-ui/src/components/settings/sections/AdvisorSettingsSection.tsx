import { ADVISOR_MODES, type AdvisorMode, normalizeAdvisorTimeoutSeconds } from "@shared/advisor"
import { AUXILIARY_SUPPORTED_PROVIDERS } from "@shared/aux-model"
import { UpdateSettingsRequest } from "@shared/proto/cline/state"
import { Check, ChevronDown, Info } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { StateServiceClient } from "@/services/grpc-client"
import Section from "../Section"
import { auxProviderLabel, auxProviderModels } from "../utils/aux-provider-catalog"
import { updateSetting } from "../utils/settingsHandlers"

/**
 * 顾问（Advisor）设置区。文案与截图逐字一致：
 * - 「顾问与默认模型」：顾问开关（Beta）+ 默认顾问模型
 * - 「介入方式与超时」：顾问介入方式 + 单次咨询超时
 * 单对话覆盖在聊天模型菜单（ModelQuickSwitchMenu 的 AdvisorModelMenuSection）里改。
 */

const MODE_DESCRIPTIONS: Record<AdvisorMode, string> = {
	tool: "主模型按需调用",
	proactive: "主动审阅（定期 + 交付前）",
}

const MODE_TOOLTIP =
	"主模型按需调用：主模型可随时调用 advisor 工具向你咨询；主动审阅：不向主模型提供工具，由运行时每隔若干步与交付前自动请顾问审阅。"

function modelDisplayLabel(provider: string, modelId: string): string {
	if (!provider) {
		return "跟随主模型"
	}
	if (modelId) {
		return modelId
	}
	return `${auxProviderLabel(provider)} · 默认`
}

function updateAdvisorDefaults(provider: string, modelId: string): void {
	StateServiceClient.updateSettings(
		UpdateSettingsRequest.create({
			advisorDefaultProvider: provider,
			advisorDefaultModelId: modelId,
		}),
	).catch((error) => {
		console.error("Failed to update advisor default model:", error)
	})
}

const AdvisorDefaultModelPicker = ({ provider, modelId }: { provider: string; modelId: string }) => {
	const [open, setOpen] = useState(false)
	const [customProvider, setCustomProvider] = useState(provider || "free")
	const [customModelId, setCustomModelId] = useState(modelId)

	useEffect(() => {
		setCustomProvider(provider || "free")
		setCustomModelId(modelId)
	}, [provider, modelId])

	const select = useCallback((nextProvider: string, nextModelId: string) => {
		setOpen(false)
		updateAdvisorDefaults(nextProvider, nextModelId)
	}, [])

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<button
					className="inline-flex h-8 max-w-[190px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-editor-widget-border/50 bg-input-background px-3 text-xs text-foreground transition-colors hover:bg-list-hover"
					title={provider ? `${auxProviderLabel(provider)} · ${modelId || "默认模型"}` : "跟随主模型"}
					type="button">
					<span className="truncate">{modelDisplayLabel(provider, modelId)}</span>
					<ChevronDown className="size-3.5 shrink-0 opacity-60" />
				</button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-[290px] p-0" side="bottom" sideOffset={6}>
				<div className="max-h-[280px] overflow-y-auto py-1">
					<button
						className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs text-foreground hover:bg-list-hover"
						onClick={() => select("", "")}
						type="button">
						<span>
							<span className="font-medium">跟随主模型</span>
							<span className="ml-1.5 opacity-60">不单独指定顾问模型</span>
						</span>
						{!provider && <Check className="size-3.5 shrink-0" />}
					</button>
					{AUXILIARY_SUPPORTED_PROVIDERS.map((candidate) => {
						const models = auxProviderModels(candidate)
						const modelIds = models ? Object.keys(models) : []
						return (
							<div key={candidate}>
								<div className="px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-description">
									{auxProviderLabel(candidate)}
								</div>
								{models && modelIds.length > 0 ? (
									modelIds.map((id) => {
										const info = models[id]
										const active = provider === candidate && modelId === id
										const name = (info as { name?: string } | undefined)?.name || id
										return (
											<button
												className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-foreground hover:bg-list-hover"
												key={id}
												onClick={() => select(candidate, id)}
												title={id}
												type="button">
												<span className="min-w-0">
													<span className="block truncate">{name}</span>
													{name !== id && (
														<span className="block truncate text-[10px] opacity-50">{id}</span>
													)}
												</span>
												{active && <Check className="size-3.5 shrink-0" />}
											</button>
										)
									})
								) : (
									<button
										className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-foreground hover:bg-list-hover"
										onClick={() => select(candidate, "")}
										type="button">
										<span>{candidate === "free" ? "免费模型（自动路由）" : "默认模型"}</span>
										{provider === candidate && !modelId && <Check className="size-3.5 shrink-0" />}
									</button>
								)}
							</div>
						)
					})}
				</div>
				<div className="border-t border-editor-group-border p-2">
					<div className="mb-1 text-[10px] text-description">自定义模型 ID（留空用默认档）</div>
					<div className="flex items-center gap-1.5">
						<select
							aria-label="顾问 provider"
							className="h-7 w-[100px] shrink-0 rounded-sm border border-editor-widget-border/50 bg-input-background px-1 text-[11px] text-foreground"
							onChange={(event) => setCustomProvider(event.target.value)}
							value={customProvider}>
							{AUXILIARY_SUPPORTED_PROVIDERS.map((candidate) => (
								<option key={candidate} value={candidate}>
									{auxProviderLabel(candidate)}
								</option>
							))}
						</select>
						<input
							aria-label="自定义顾问模型 ID"
							className="h-7 min-w-0 flex-1 rounded-sm border border-editor-widget-border/50 bg-input-background px-1.5 text-[11px] text-foreground"
							onChange={(event) => setCustomModelId(event.target.value)}
							placeholder="如 MiniMax-M3.1-Flash"
							value={customModelId}
						/>
						<button
							className="h-7 shrink-0 cursor-pointer rounded-sm border border-editor-widget-border/50 px-2 text-[11px] text-foreground hover:bg-list-hover"
							onClick={() => select(customProvider, customModelId.trim())}
							type="button">
							应用
						</button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	)
}

const AdvisorSettingsSection = () => {
	const state = useExtensionState()
	const advisorEnabled = state.advisorEnabled === true
	const defaultProvider = state.advisorDefaultProvider ?? ""
	const defaultModelId = state.advisorDefaultModelId ?? ""
	const advisorMode: AdvisorMode = state.advisorMode === "proactive" ? "proactive" : "tool"
	const timeoutSeconds = normalizeAdvisorTimeoutSeconds(state.advisorTimeoutSeconds ?? 300)
	const [timeoutInput, setTimeoutInput] = useState(String(timeoutSeconds))

	useEffect(() => {
		setTimeoutInput(String(timeoutSeconds))
	}, [timeoutSeconds])

	const modeOptions = useMemo(() => ADVISOR_MODES.map((mode) => ({ value: mode, label: MODE_DESCRIPTIONS[mode] })), [])

	const commitTimeout = useCallback(() => {
		const parsed = Number.parseInt(timeoutInput, 10)
		const next = Number.isFinite(parsed) ? normalizeAdvisorTimeoutSeconds(parsed) : timeoutSeconds
		setTimeoutInput(String(next))
		if (next !== timeoutSeconds) {
			updateSetting("advisorTimeoutSeconds", next)
		}
	}, [timeoutInput, timeoutSeconds])

	return (
		<div className="mb-4 flex flex-col gap-5">
			<div>
				<div className="mb-2 px-[16px] text-sm font-semibold text-foreground">顾问与默认模型</div>
				<Section className="py-0">
					<div className="rounded-lg border border-editor-widget-border/50 bg-code/40 px-4">
						<div className="flex items-start justify-between gap-4 py-3.5">
							<div className="min-w-0">
								<div className="flex items-center gap-1.5">
									<span className="text-sm font-medium text-foreground">顾问</span>
									<span className="rounded border border-editor-widget-border/60 px-1.5 py-px text-[10px] leading-4 text-description">
										Beta
									</span>
								</div>
								<div className="mt-1 text-xs leading-5 text-description">
									让另一个模型担任顾问，审阅主模型的工作并给出建议。开启后在模型菜单里选择顾问，建议选比主模型更强的模型。
								</div>
							</div>
							<Switch
								aria-label="顾问"
								checked={advisorEnabled}
								className="mt-0.5"
								onCheckedChange={(checked) => updateSetting("advisorEnabled", checked)}
								size="lg"
							/>
						</div>
						<div className="h-px bg-editor-group-border/60" />
						<div className="flex items-center justify-between gap-4 py-3.5">
							<div className="min-w-0">
								<div className="text-sm font-medium text-foreground">默认顾问模型</div>
								<div className="mt-1 text-xs leading-5 text-description">
									新建对话默认使用的顾问模型，建议选比主模型更强的模型；也可在单个对话的模型菜单中单独修改。
								</div>
							</div>
							<AdvisorDefaultModelPicker modelId={defaultModelId} provider={defaultProvider} />
						</div>
					</div>
				</Section>
			</div>

			<div>
				<div className="mb-2 px-[16px] text-sm font-semibold text-foreground">介入方式与超时</div>
				<Section className="py-0">
					<div className="rounded-lg border border-editor-widget-border/50 bg-code/40 px-4">
						<div className="flex items-center justify-between gap-4 py-3.5">
							<div className="min-w-0">
								<div className="flex items-center gap-1">
									<span className="text-sm font-medium text-foreground">顾问介入方式</span>
									<TooltipProvider>
										<Tooltip>
											<TooltipTrigger asChild>
												<span className="inline-flex cursor-help items-center text-description">
													<Info className="size-3.5" />
												</span>
											</TooltipTrigger>
											<TooltipContent side="top">{MODE_TOOLTIP}</TooltipContent>
										</Tooltip>
									</TooltipProvider>
								</div>
								<div className="mt-1 text-xs leading-5 text-description">选择顾问什么时候查看主模型的工作。</div>
							</div>
							<Select onValueChange={(value) => updateSetting("advisorMode", value)} value={advisorMode}>
								<SelectTrigger
									aria-label="顾问介入方式"
									className="h-8 w-auto min-w-[130px] shrink-0 gap-1.5 rounded-md border-editor-widget-border/50 bg-input-background px-3 text-xs">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{modeOptions.map((option) => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="h-px bg-editor-group-border/60" />
						<div className="flex items-center justify-between gap-4 py-3.5">
							<div className="min-w-0">
								<div className="text-sm font-medium text-foreground">单次咨询超时</div>
								<div className="mt-1 text-xs leading-5 text-description">
									单次顾问咨询或审阅的最长等待时间，超时后自动跳过并让主模型继续工作。
								</div>
							</div>
							<div className="flex shrink-0 items-center gap-1.5">
								<input
									aria-label="单次咨询超时"
									className={cn(
										"h-8 w-[72px] rounded-md border border-editor-widget-border/50 bg-input-background px-2.5 text-right text-xs text-foreground outline-none",
										"focus:border-button-background/70",
									)}
									inputMode="numeric"
									max={1800}
									min={10}
									onBlur={commitTimeout}
									onChange={(event) => setTimeoutInput(event.target.value.replace(/[^\d]/g, ""))}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											commitTimeout()
										}
									}}
									value={timeoutInput}
								/>
								<span className="text-xs text-description">秒</span>
							</div>
						</div>
					</div>
				</Section>
			</div>
		</div>
	)
}

export default AdvisorSettingsSection

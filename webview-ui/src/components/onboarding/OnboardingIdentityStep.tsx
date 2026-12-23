import type { AutoApprovalSettings } from "@shared/AutoApprovalSettings"
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { CheckIcon } from "lucide-react"
import { useRef, useState } from "react"
import { applyIdentityAutoApproval } from "@/components/chat/identity/applyIdentityPreset"
import {
	IDENTITY_MODES,
	type IdentityMode,
	markIdentityChosenInOnboarding,
	readStoredIdentityMode,
	storeIdentityMode,
} from "@/components/chat/identity/identity"
import { useExtensionState } from "@/context/ExtensionStateContext"

interface OnboardingIdentityStepProps {
	onNext: () => void
}

const PLAIN_HINT: Record<IdentityMode, string> = {
	self: "适合：改系统规则、修 bug、改 CSV 定义表。",
	persona: "适合：主要来写口上、改台词。",
	unrestricted: "风险最高：读写和命令都不再逐条确认，新手不建议一上来就用。",
}

/**
 * 首启引导第 4 步：选身份（文件修改范围）。
 * 默认值沿用 localStorage 里已存的模式；点选即写入，与聊天里的身份选择器共用同一份存储。
 * 选「权限全开」时与身份选择器一样把自动批准档位开到最大（切回其他身份恢复原档位）；
 * 选完打上「跳过下一次身份询问」标记，避免进入空对话后立刻又弹同一个选择框。
 */
export default function OnboardingIdentityStep({ onNext }: OnboardingIdentityStepProps) {
	const { autoApprovalSettings } = useExtensionState()
	const [selected, setSelected] = useState<IdentityMode>(() => readStoredIdentityMode())
	const previousActionsRef = useRef<AutoApprovalSettings["actions"] | null>(null)
	const applyChainRef = useRef<Promise<void>>(Promise.resolve())

	const choose = (mode: IdentityMode) => {
		setSelected(mode)
		storeIdentityMode(mode)
		markIdentityChosenInOnboarding()
		if (!autoApprovalSettings?.actions) {
			return
		}
		const settingsSnapshot = autoApprovalSettings
		// 串行应用，避免快速连点时两次请求乱序
		applyChainRef.current = applyChainRef.current
			.then(async () => {
				previousActionsRef.current = await applyIdentityAutoApproval(mode, settingsSnapshot, previousActionsRef.current)
			})
			.catch(() => {
				// applyIdentityAutoApproval 内部已记录日志；这里只保证链不中断
			})
	}

	return (
		<>
			<div>
				<h2 className="text-base font-semibold m-0">选择身份（文件修改范围）</h2>
				<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground) leading-relaxed">
					身份只限制它能直接改哪些文件，不是人设，也不会改变它说话的风格。不在范围内的修改，它必须先征求你同意。选哪个都安全。
				</p>
			</div>

			<div className="flex flex-col gap-2">
				{IDENTITY_MODES.map((mode) => {
					const active = selected === mode.id
					return (
						<button
							aria-pressed={active}
							className="text-left rounded border p-2.5 cursor-pointer flex flex-col gap-1"
							key={mode.id}
							onClick={() => choose(mode.id)}
							style={{
								background: active
									? "var(--vscode-list-activeSelectionBackground, rgba(0,120,215,0.18))"
									: "transparent",
								borderColor: active ? "var(--vscode-focusBorder)" : "var(--vscode-panel-border)",
								color: "var(--vscode-foreground)",
							}}
							type="button">
							<span className="flex items-center gap-1.5 text-sm font-medium">
								{active && <CheckIcon size={13} />}
								{mode.label}
								<span className="text-xs font-normal text-(--vscode-descriptionForeground)">（{mode.hint}）</span>
							</span>
							<span className="text-xs leading-relaxed text-(--vscode-descriptionForeground)">
								{mode.description}
							</span>
							<span className="text-xs leading-relaxed">{PLAIN_HINT[mode.id]}</span>
						</button>
					)
				})}
			</div>

			<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
				对话中随时可以在聊天输入框上方的「身份」按钮切换，也可以在弹窗里勾选「每次新开对话都询问」。这里选过之后，进入对话不会马上再问你一遍。
			</p>

			<VSCodeButton appearance="primary" className="w-full" onClick={onNext}>
				下一步：配置模型服务
			</VSCodeButton>
		</>
	)
}

import { useEffect, useRef, useState } from "react"

/** 关闭引导前的等待秒数：倒计时结束前「确认关闭」不可点 */
export const CLOSE_CONFIRM_SECONDS = 10

export interface CloseOnboardingConfirmProps {
	/** 倒计时秒数（测试可传更小值） */
	seconds?: number
	onCancel: () => void
	onConfirm: () => void
}

const primaryButtonStyle = {
	padding: "8px 12px",
	borderRadius: 4,
	border: "1px solid var(--vscode-button-border, transparent)",
	background: "var(--vscode-button-background)",
	color: "var(--vscode-button-foreground)",
	fontSize: 13,
	fontWeight: 600,
	cursor: "pointer",
	width: "100%",
} as const

const secondaryButtonStyle = {
	padding: "8px 12px",
	borderRadius: 4,
	border: "1px solid var(--vscode-panel-border)",
	background: "transparent",
	color: "var(--vscode-foreground)",
	fontSize: 13,
	width: "100%",
} as const

/**
 * 关闭新手引导的二次确认。
 *
 * 用户裁定：关闭按钮要显眼，但点击关闭时必须提醒新手建议完整看完再继续，
 * 并设置倒计时——倒计时结束前不能立刻确认关闭；倒计时结束后仍然可以关闭。
 */
export default function CloseOnboardingConfirm({
	seconds = CLOSE_CONFIRM_SECONDS,
	onCancel,
	onConfirm,
}: CloseOnboardingConfirmProps) {
	const [remaining, setRemaining] = useState(Math.max(0, seconds))
	const cancelRef = useRef<HTMLButtonElement | null>(null)
	const confirmRef = useRef<HTMLButtonElement | null>(null)
	const onCancelRef = useRef(onCancel)
	onCancelRef.current = onCancel

	useEffect(() => {
		if (remaining <= 0) {
			return
		}
		const timer = window.setTimeout(() => setRemaining((value) => Math.max(0, value - 1)), 1000)
		return () => window.clearTimeout(timer)
	}, [remaining])

	useEffect(() => {
		cancelRef.current?.focus()
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault()
				onCancelRef.current()
				return
			}
			if (event.key !== "Tab") {
				return
			}
			const cancelEl = cancelRef.current
			const confirmEl = confirmRef.current
			const canConfirm = Boolean(confirmEl && !confirmEl.disabled)
			if (!canConfirm) {
				event.preventDefault()
				cancelEl?.focus()
				return
			}
			if (event.shiftKey && document.activeElement === cancelEl) {
				event.preventDefault()
				confirmEl?.focus()
			} else if (!event.shiftKey && document.activeElement === confirmEl) {
				event.preventDefault()
				cancelEl?.focus()
			}
		}
		document.addEventListener("keydown", onKeyDown, true)
		return () => document.removeEventListener("keydown", onKeyDown, true)
	}, [])

	const canClose = remaining <= 0

	return (
		<div
			aria-labelledby="close-onboarding-title"
			aria-modal="true"
			className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4"
			data-testid="close-onboarding-confirm"
			role="dialog">
			<div
				className="w-full max-w-md rounded-md border flex flex-col gap-3 p-5 shadow-lg"
				style={{
					background: "var(--vscode-editorWidget-background)",
					borderColor: "var(--vscode-inputValidation-warningBorder)",
				}}>
				<h2 className="text-sm font-semibold m-0" id="close-onboarding-title">
					真的要先关闭新手引导吗？
				</h2>
				<p className="m-0 text-xs leading-relaxed">
					<strong className="text-xs font-semibold">建议新手把引导完整看完再继续</strong>
					：它会告诉你工作区目录怎么选、插件能读什么改什么、怎么开口让它写口上。跳过之后，可能一上来就不知道从哪里开始。
				</p>
				<p className="m-0 text-xs leading-relaxed">
					关闭后不会自动再弹出。以后想再看：点 era harness 面板右上角的齿轮（设置）→
					<strong className="text-xs font-semibold">「新手引导」→「重新打开新手引导」</strong>
					（也可以在「设置 → 关于」里点「重新查看引导页」）。
				</p>
				<p className="m-0 text-xs leading-relaxed text-description">
					如果还没配置模型服务，关闭后需要先到「设置 → API 配置」里配好才能正常对话。
				</p>
				<div className="flex flex-col gap-2 mt-1">
					<button
						data-testid="close-confirm-cancel"
						onClick={onCancel}
						ref={cancelRef}
						style={primaryButtonStyle}
						type="button">
						继续看完（推荐）
					</button>
					<button
						data-testid="close-confirm-yes"
						disabled={!canClose}
						onClick={() => {
							if (canClose) {
								onConfirm()
							}
						}}
						ref={confirmRef}
						style={{
							...secondaryButtonStyle,
							cursor: canClose ? "pointer" : "not-allowed",
							opacity: canClose ? 1 : 0.55,
						}}
						type="button">
						{canClose ? "确认关闭引导" : `请再等 ${remaining} 秒再关闭`}
					</button>
				</div>
				<div className="text-xs text-description leading-relaxed">
					倒计时结束后「确认关闭引导」才会亮起；不想等就点「继续看完（推荐）」，回到引导。
				</div>
			</div>
		</div>
	)
}

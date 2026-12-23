import { BooleanRequest } from "@shared/proto/cline/common"
import { ArrowLeftIcon, XIcon } from "lucide-react"
import { memo, useEffect, useMemo, useRef, useState } from "react"
import EraLogo from "@/assets/EraLogo"
import BuiltinChatNoticeModal from "@/components/onboarding/BuiltinChatNoticeModal"
import CloseOnboardingConfirm from "@/components/onboarding/CloseOnboardingConfirm"
import OnboardingConfigStep from "@/components/onboarding/OnboardingConfigStep"
import OnboardingIdentityStep from "@/components/onboarding/OnboardingIdentityStep"
import OnboardingIntroStep from "@/components/onboarding/OnboardingIntroStep"
import OnboardingPermissionStep from "@/components/onboarding/OnboardingPermissionStep"
import OnboardingWorkspaceStep from "@/components/onboarding/OnboardingWorkspaceStep"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "@/services/grpc-client"
import { validateApiConfiguration } from "@/utils/validate"

/**
 * era harness 首启引导（纯小白版）。
 *
 * 五步：认识它 → 工作区目录 → 权限与边界 → 选择身份 → 配置模型服务。
 * - 只在首次启动自动出现（welcomeViewCompleted 生命周期，不新增持久化字段）；
 * - 右上角有醒目的关闭按钮；点关闭会弹出带倒计时的确认，建议新手看完再走；
 * - 无论完成还是关闭，都写明以后去哪重新打开：设置 → 新手引导。
 */
const STEPS = [
	{ id: "intro", label: "认识它" },
	{ id: "workspace", label: "工作区目录" },
	{ id: "permission", label: "权限与边界" },
	{ id: "identity", label: "选择身份" },
	{ id: "config", label: "配置模型" },
] as const

const EraOnboardingView = memo(() => {
	const { apiConfiguration, mode } = useExtensionState()
	const [stepIndex, setStepIndex] = useState(0)
	// 首启必须确认的「右侧聊天不是本插件」模态（2026-11-04 用户裁定：太不显眼 → 强制确认）。
	// 仅首启由 App.tsx 的 showWelcome（welcomeViewCompleted）门控，这里只管本次会话内是否已确认。
	const [showBuiltinChatNotice, setShowBuiltinChatNotice] = useState(true)
	const [showCloseConfirm, setShowCloseConfirm] = useState(false)
	const [hasAttempted, setHasAttempted] = useState(false)
	const [completeError, setCompleteError] = useState<string | null>(null)
	const backgroundRef = useRef<HTMLDivElement | null>(null)

	const step = STEPS[stepIndex]?.id ?? "intro"
	// 同步推导校验结果：避免首帧 apiErrorMessage 还是 undefined 时「已有可用的模型配置，直接进入」
	// 闪一下、甚至被点中绕过校验（旧实现用 useEffect 回填，存在一帧竞态）。
	const apiErrorMessage = useMemo(() => validateApiConfiguration(mode, apiConfiguration), [apiConfiguration, mode])

	// 模态显示期间把背景内容置 inert：遮罩只挡鼠标，键盘仍可 Tab 到背景按钮并绕过确认。
	// inert 同时切断鼠标与键盘，卸载/确认后恢复。关闭确认弹层同理。
	const modalOpen = showBuiltinChatNotice || showCloseConfirm
	useEffect(() => {
		const el = backgroundRef.current as (HTMLDivElement & { inert?: boolean }) | null
		if (!el) {
			return
		}
		el.inert = modalOpen
		return () => {
			el.inert = false
		}
	}, [modalOpen])

	const completeOnboarding = async (): Promise<boolean> => {
		setCompleteError(null)
		try {
			await StateServiceClient.setWelcomeViewCompleted(BooleanRequest.create({ value: true }))
			return true
		} catch (error) {
			console.error("Failed to complete welcome view:", error)
			setCompleteError("保存引导状态失败，请重试；若一直失败，可以重载窗口后再试。")
			return false
		}
	}

	const finish = async () => {
		if (apiErrorMessage) {
			setHasAttempted(true)
			return
		}
		await completeOnboarding()
	}

	const confirmClose = async () => {
		setShowCloseConfirm(false)
		await completeOnboarding()
	}

	const isConfigured = !apiErrorMessage

	return (
		<div className="fixed inset-0 flex flex-col overflow-auto">
			<div className="m-auto w-full max-w-[520px] px-6 py-10 flex flex-col gap-5" ref={backgroundRef}>
				{/* 关闭按钮放在背景容器内：模态打开时随背景一起 inert，鼠标与键盘都绕不过去 */}
				<div className="fixed top-3 right-4 z-10">
					<button
						className="flex items-center gap-1.5 rounded cursor-pointer"
						data-testid="onboarding-close-button"
						onClick={() => setShowCloseConfirm(true)}
						style={{
							padding: "7px 12px",
							fontSize: 13,
							fontWeight: 700,
							color: "var(--vscode-foreground)",
							background: "var(--vscode-inputValidation-errorBackground, rgba(190,17,26,0.22))",
							border: "2px solid var(--vscode-errorForeground, #f14c4c)",
							boxShadow: "0 1px 4px rgba(0,0,0,0.35)",
						}}
						type="button">
						<XIcon size={16} />
						跳过引导，先关闭
					</button>
				</div>

				<div className="flex items-center gap-4">
					<EraLogo className="size-16 shrink-0 text-(--vscode-foreground)" />
					<div>
						<h1 className="text-xl font-semibold m-0">era harness</h1>
						<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground)">eraTW 画蛇添足版开发助手</p>
					</div>
				</div>

				<div>
					<div className="flex items-center justify-between gap-2 text-xs text-(--vscode-descriptionForeground)">
						<span>
							第 {stepIndex + 1} 步 / 共 {STEPS.length} 步 · {STEPS[stepIndex]?.label}
						</span>
						<span>大约 1 分钟</span>
					</div>
					<div className="flex gap-1 mt-1.5">
						{STEPS.map((item, index) => (
							<span
								className="h-1 flex-1 rounded"
								key={item.id}
								style={{
									background:
										index <= stepIndex ? "var(--vscode-button-background)" : "var(--vscode-panel-border)",
								}}
							/>
						))}
					</div>
				</div>

				{stepIndex > 0 && (
					<button
						className="flex items-center gap-1 text-xs bg-transparent border-none cursor-pointer p-0 self-start"
						onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
						style={{ color: "var(--vscode-textLink-foreground)" }}
						type="button">
						<ArrowLeftIcon size={12} />
						上一步
					</button>
				)}

				{step === "intro" && (
					<OnboardingIntroStep isConfigured={isConfigured} onFinishNow={finish} onNext={() => setStepIndex(1)} />
				)}
				{step === "workspace" && <OnboardingWorkspaceStep onNext={() => setStepIndex(2)} />}
				{step === "permission" && <OnboardingPermissionStep onNext={() => setStepIndex(3)} />}
				{step === "identity" && <OnboardingIdentityStep onNext={() => setStepIndex(4)} />}
				{step === "config" && (
					<OnboardingConfigStep apiErrorMessage={apiErrorMessage} hasAttempted={hasAttempted} onFinish={finish} />
				)}

				{completeError && (
					<p className="text-xs m-0" style={{ color: "var(--vscode-errorForeground)" }}>
						{completeError}
					</p>
				)}

				<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
					以后想再看这份引导：点 era harness 面板右上角的齿轮（设置）→「新手引导」→「重新打开新手引导」；也可以在「设置
					→ 关于」里点「重新查看引导页」。
				</p>
			</div>

			{/* 不受 step 限制：只要本次会话还没确认就一直挡着，防止切到下一步后提示消失 */}
			{showBuiltinChatNotice && <BuiltinChatNoticeModal onAck={() => setShowBuiltinChatNotice(false)} />}
			{showCloseConfirm && (
				<CloseOnboardingConfirm onCancel={() => setShowCloseConfirm(false)} onConfirm={() => void confirmClose()} />
			)}
		</div>
	)
})

export default EraOnboardingView

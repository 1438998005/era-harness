import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import ApiOptions from "@/components/settings/ApiOptions"
import { useExtensionState } from "@/context/ExtensionStateContext"

interface OnboardingConfigStepProps {
	apiErrorMessage?: string
	hasAttempted: boolean
	onFinish: () => void
}

/**
 * 首启引导第 5 步：配置模型服务（沿用原有 ApiOptions 与校验逻辑）。
 */
export default function OnboardingConfigStep({ apiErrorMessage, hasAttempted, onFinish }: OnboardingConfigStepProps) {
	const { mode } = useExtensionState()

	return (
		<>
			<div>
				<h2 className="text-base font-semibold m-0">配置模型服务</h2>
				<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground) leading-relaxed">
					era harness 自己不会思考，需要你选一个模型服务并填密钥。密钥只保存在本机。推荐 DeepSeek；也可选「OpenAI
					兼容」接入 Ollama / LM Studio / vLLM 等自建服务。
				</p>
			</div>

			<ApiOptions currentMode={mode} showModelOptions={true} />

			{hasAttempted && apiErrorMessage && (
				<p className="text-xs m-0" style={{ color: "var(--vscode-errorForeground)" }}>
					{apiErrorMessage}
				</p>
			)}

			<VSCodeButton appearance="primary" className="w-full" onClick={onFinish}>
				完成，开始使用
			</VSCodeButton>

			<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
				以后想改模型：设置 → API 配置；想重看引导：设置 → 新手引导 → 重新打开新手引导。
			</p>
		</>
	)
}

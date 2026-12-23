import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { BookOpenIcon, FolderOpenIcon, MessageSquareTextIcon, ShieldCheckIcon } from "lucide-react"
import type { ReactNode } from "react"

interface OnboardingIntroStepProps {
	isConfigured: boolean
	onNext: () => void
	onFinishNow: () => void
}

/**
 * 首启引导第 1 步：说清这是什么、能帮你做什么、怎么跟它说话。
 */
export default function OnboardingIntroStep({ isConfigured, onNext, onFinishNow }: OnboardingIntroStepProps) {
	return (
		<>
			<div>
				<h2 className="text-base font-semibold m-0">先认识一下：era harness 能帮你做什么</h2>
				<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground) leading-relaxed">
					era harness 是专门帮 eraTW 这类游戏工程做改造的 AI 助手，尤其适合写口上。你不需要懂代码，用大白话说需求就行。
				</p>
			</div>

			<div className="flex flex-col gap-3">
				<FeatureRow
					description="说清楚「哪个角色、什么情况、想要什么效果」就行；它会先读你的游戏脚本，再动手。"
					icon={<MessageSquareTextIcon size={15} />}
					title="用口述提需求"
				/>
				<FeatureRow
					description="工作区之外的文件夹它看不到，也不会去翻你的桌面或其他磁盘。"
					icon={<FolderOpenIcon size={15} />}
					title="只动你打开的文件夹"
				/>
				<FeatureRow
					description="默认每次写文件前都会先征求你同意；写之前先备份，改坏了可以撤销。"
					icon={<ShieldCheckIcon size={15} />}
					title="改动先给你看"
				/>
				<FeatureRow
					description="自带 8 条通用经验和 400 多条指令手册，还能联动你为这个游戏建的专属知识库。"
					icon={<BookOpenIcon size={15} />}
					title="内置知识与手册"
				/>
			</div>

			<div
				className="rounded px-2.5 py-2 text-xs leading-relaxed"
				style={{
					background: "var(--vscode-textBlockQuote-background, rgba(127,127,127,0.1))",
					borderLeft: "3px solid var(--vscode-textLink-foreground)",
				}}>
				<div className="font-semibold">可以这样说：</div>
				<div className="text-(--vscode-descriptionForeground)">
					「帮我给魔理沙写一段日常聊天的口上，语气自信一点，不要动其他指令。」
				</div>
			</div>

			<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
				接下来有 4 小步：确认工作区目录 → 看懂权限范围 → 选身份 → 配置模型服务。每一步都可以点「上一步」回去改。
			</p>

			<div className="flex flex-col gap-2 mt-1">
				<VSCodeButton appearance="primary" className="w-full" onClick={onNext}>
					下一步：先确认工作区目录
				</VSCodeButton>
				{isConfigured && (
					<button
						className="text-xs bg-transparent border-none cursor-pointer py-1"
						onClick={onFinishNow}
						style={{ color: "var(--vscode-textLink-foreground)" }}
						type="button">
						已有可用的模型配置，直接进入
					</button>
				)}
			</div>
		</>
	)
}

export function FeatureRow({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
	return (
		<div className="flex items-start gap-2.5">
			<span className="mt-0.5 shrink-0 opacity-80">{icon}</span>
			<div>
				<div className="text-sm font-medium">{title}</div>
				<div className="text-xs mt-0.5 text-(--vscode-descriptionForeground) leading-relaxed">{description}</div>
			</div>
		</div>
	)
}

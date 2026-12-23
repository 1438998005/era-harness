import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { StateServiceClient } from "@/services/grpc-client"
import Section from "../settings/Section"
import { GuideArticleBrowser } from "./GuideArticleBrowser"
import { GuideFeatureTourBrowser } from "./GuideFeatureTourBrowser"
import { GuideKnowledgeBrowser } from "./GuideKnowledgeBrowser"
import { GuideManualBrowser } from "./GuideManualBrowser"
import { GuideKnowledgeBasePanel, GuideWorkspacePanel } from "./GuideStatusPanels"
import { GuideNote } from "./GuideUi"
import { GUIDE_KNOWLEDGE } from "./knowledgeData"
import { GUIDE_MANUAL } from "./manualData"
import { GUIDE_UI_TOUR } from "./uiTourData"

interface GuideSectionProps {
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

type GuideTab = "articles" | "features" | "knowledge" | "manual"

const TABS: { id: GuideTab; label: string }[] = [
	{ id: "articles", label: "入门与口上" },
	{ id: "features", label: `插件功能导览（${GUIDE_UI_TOUR.length} 条）` },
	{ id: "knowledge", label: `内置知识条目（${GUIDE_KNOWLEDGE.length} 条）` },
	{ id: "manual", label: `指令手册导读（${GUIDE_MANUAL.length} 条）` },
]

const tabButtonClass = (active: boolean) =>
	`text-xs px-3 py-1.5 rounded border cursor-pointer ${active ? "font-semibold" : "bg-transparent opacity-80 hover:opacity-100"}`

const tabButtonStyle = (active: boolean) => ({
	background: active ? "var(--vscode-button-background)" : "transparent",
	color: active ? "var(--vscode-button-foreground)" : "var(--vscode-foreground)",
	borderColor: "var(--vscode-panel-border)",
})

/**
 * 设置 → 新手引导。
 *
 * 1. 重新打开新手引导（沿用 welcomeViewCompleted 生命周期，不新增持久化字段）；
 * 2. 当前工作区状态 + 专属知识库联动；
 * 3. 浏览入门文章、插件功能导览、内置知识条目与指令手册导读（每张卡片都带「详细解释」按钮）。
 */
const GuideSection = ({ renderSectionHeader }: GuideSectionProps) => {
	const { setShowWelcome } = useExtensionState()
	const [tab, setTab] = useState<GuideTab>("articles")
	const [replayError, setReplayError] = useState<string | null>(null)

	const replayOnboarding = async () => {
		setReplayError(null)
		try {
			await StateServiceClient.setWelcomeViewCompleted({ value: false })
			setShowWelcome?.(true)
		} catch (error) {
			console.error("Failed to reset onboarding state:", error)
			setReplayError("重新打开引导失败，请重载窗口后再试。")
		}
	}

	return (
		<div>
			{renderSectionHeader("guide")}
			<Section>
				<div className="text-xs leading-relaxed">
					<strong className="text-xs font-semibold">第一次用 era harness？</strong>
					第一次打开插件时会自动弹出新手引导，手把手带你确认工作区目录、看懂权限范围、选好身份、配好模型服务。
					如果当时跳过了，或者想再看一遍，点下面的按钮。
					<div className="mt-1 text-description">
						以后想重新打开引导：点 era harness 面板右上角的齿轮（设置）→
						<strong className="text-xs font-semibold">选择「新手引导」（就是这里）→ 点「重新打开新手引导」</strong>
						；也可以在「设置 → 关于」里点「重新查看引导页」。
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<VSCodeButton appearance="primary" onClick={replayOnboarding}>
						重新打开新手引导
					</VSCodeButton>
				</div>
				{replayError && (
					<div className="text-xs" style={{ color: "var(--vscode-errorForeground)" }}>
						{replayError}
					</div>
				)}
			</Section>

			<Section>
				<GuideWorkspacePanel />
				<GuideKnowledgeBasePanel />
			</Section>

			<Section>
				<div className="flex flex-wrap gap-2">
					{TABS.map((item) => (
						<button
							className={tabButtonClass(tab === item.id)}
							key={item.id}
							onClick={() => setTab(item.id)}
							style={tabButtonStyle(tab === item.id)}
							type="button">
							{item.label}
						</button>
					))}
				</div>
				<GuideNote text="每个词条末尾都带一个「我还是听不懂，请你详细解释」按钮（折叠卡片先点开）：点了会跳回聊天页，并把针对这条词条的问题填进输入框——你按回车发送，AI 就会用更简单的话再讲一遍（不会自动发送，也不会改文件）。" />
				{tab === "articles" && <GuideArticleBrowser />}
				{tab === "features" && <GuideFeatureTourBrowser />}
				{tab === "knowledge" && <GuideKnowledgeBrowser />}
				{tab === "manual" && <GuideManualBrowser />}
			</Section>
		</div>
	)
}

export default GuideSection

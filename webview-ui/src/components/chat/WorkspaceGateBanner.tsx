import { FolderOpenIcon } from "lucide-react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { FileServiceClient } from "@/services/grpc-client"
import { hasOpenWorkspace } from "./workspaceGate"

/**
 * 未打开工作区时的引导条。
 *
 * era harness 只在用户打开的文件夹里读写：没有工作区就不发消息（输入框锁住 +
 * useMessageHandlers 里再挡一道），免得工具在空 cwd 上乱撞。
 * 这里直接给「选择游戏文件夹…」按钮和「查看新手引导」入口，而不是让用户自己翻菜单。
 */
export function WorkspaceGateBanner() {
	const { workspaceRoots, navigateToSettings } = useExtensionState()

	if (hasOpenWorkspace(workspaceRoots)) {
		return null
	}

	return (
		<div
			aria-label="工作区提示"
			data-testid="workspace-gate-banner"
			role="region"
			style={{
				display: "flex",
				alignItems: "flex-start",
				gap: 8,
				margin: "0 0 8px",
				padding: "8px 10px",
				borderRadius: 6,
				border: "1px solid var(--vscode-inputValidation-warningBorder, rgba(204, 167, 0, 0.6))",
				background: "var(--vscode-inputValidation-warningBackground, rgba(204, 167, 0, 0.12))",
				color: "var(--vscode-foreground)",
				fontSize: 12,
				lineHeight: 1.5,
			}}>
			<FolderOpenIcon
				size={14}
				style={{ flexShrink: 0, marginTop: 2, color: "var(--vscode-editorWarning-foreground, #cca700)" }}
			/>
			<div style={{ flex: 1, minWidth: 0 }}>
				<div style={{ fontWeight: 600 }}>还没打开工作区文件夹——现在还不能开始对话</div>
				<div style={{ color: "var(--vscode-descriptionForeground)" }}>
					era harness 只能读取你打开的文件夹。请先选择包含游戏的那一层（里面有 ERB、CSV
					等文件夹）；打开后它才会读取这个文件夹里的游戏脚本，不会去翻电脑上的其他地方。
				</div>
				<div style={{ marginTop: 4, color: "var(--vscode-descriptionForeground)" }}>
					没选文件夹时发消息，它不知道你的游戏在哪，也读不到任何文件，所以输入框先锁住了。
				</div>
				<div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6 }}>
					<button
						onClick={() => void FileServiceClient.openWorkspaceFolder({})}
						style={{
							padding: "3px 10px",
							borderRadius: 4,
							border: "1px solid var(--vscode-button-border, transparent)",
							background: "var(--vscode-button-background)",
							color: "var(--vscode-button-foreground)",
							fontSize: 12,
							cursor: "pointer",
						}}
						type="button">
						选择游戏文件夹…
					</button>
					<button
						onClick={() => navigateToSettings?.("guide")}
						style={{
							padding: "3px 10px",
							borderRadius: 4,
							border: "1px solid var(--vscode-panel-border)",
							background: "transparent",
							color: "var(--vscode-textLink-foreground)",
							fontSize: 12,
							cursor: "pointer",
						}}
						type="button">
						查看新手引导
					</button>
				</div>
			</div>
		</div>
	)
}

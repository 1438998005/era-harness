import { BookOpenIcon, FolderOpenIcon } from "lucide-react"
import { GoheiIcon } from "@/assets/TouhouMotifs"
import { hasOpenWorkspace } from "@/components/chat/workspaceGate"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { FileServiceClient } from "@/services/grpc-client"

const EXAMPLES = [
	"「帮我给魔理沙写一段日常聊天的口上，语气自信一点，不要动其他指令。」",
	"「我改了一个口上，但进游戏里她从来不说话，你帮我看看是不是名字写错了。」",
	"「把这段脚本解释给我听，用大白话，别用术语。」",
]

const primaryStyle = {
	padding: "4px 10px",
	borderRadius: 4,
	border: "1px solid var(--vscode-button-border, transparent)",
	background: "var(--vscode-button-background)",
	color: "var(--vscode-button-foreground)",
	fontSize: 12,
	cursor: "pointer",
} as const

const secondaryStyle = {
	padding: "4px 10px",
	borderRadius: 4,
	border: "1px solid color-mix(in srgb, var(--era-accent) 40%, transparent)",
	background: "transparent",
	color: "var(--vscode-textLink-foreground)",
	fontSize: 12,
	cursor: "pointer",
} as const

/**
 * 空对话页的小白起手卡：告诉完全不懂代码的作者现在该做什么、可以怎么说。
 * 只在没有进行中任务时显示（WelcomeSection 内）。
 */
export default function BeginnerQuickStart() {
	const { workspaceRoots, navigateToSettings } = useExtensionState()
	const ready = hasOpenWorkspace(workspaceRoots)

	return (
		<div
			className="mx-5 mb-3 rounded border p-3 flex flex-col gap-2"
			data-testid="beginner-quick-start"
			style={{
				borderColor: "color-mix(in srgb, var(--era-accent) 32%, var(--vscode-panel-border))",
				borderLeft: "3px solid var(--era-accent)",
				background: "color-mix(in srgb, var(--era-accent) 6%, var(--vscode-editor-background))",
			}}>
			<div className="text-sm font-medium flex items-center gap-1.5">
				<GoheiIcon className="size-3.5 text-era-accent shrink-0" />
				<span>第一次用？照着这三步来</span>
			</div>
			<ol className="m-0 pl-4 list-decimal text-xs leading-relaxed flex flex-col gap-1">
				<li>
					先打开工作区文件夹（包含 ERB、CSV 的那一层）——
					{ready ? "已经打开了，可以开始。" : "现在还没打开，插件读不到游戏脚本，输入框也会锁住。"}
				</li>
				<li>在下面输入框里用大白话描述需求，例如下面这些说法。</li>
				<li>它会先读脚本、给你看打算改哪些文件；你点同意它才动手。</li>
			</ol>
			<div className="flex flex-col gap-1">
				{EXAMPLES.map((example) => (
					<div
						className="text-xs px-2 py-1 rounded leading-relaxed"
						key={example}
						style={{
							background: "var(--vscode-editor-background)",
							border: "1px solid color-mix(in srgb, var(--era-accent) 20%, transparent)",
						}}>
						{example}
					</div>
				))}
			</div>
			<div className="flex flex-wrap gap-2">
				{!ready && (
					<button onClick={() => void FileServiceClient.openWorkspaceFolder({})} style={primaryStyle} type="button">
						<FolderOpenIcon size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />
						选择游戏文件夹…
					</button>
				)}
				<button onClick={() => navigateToSettings?.("guide")} style={secondaryStyle} type="button">
					<BookOpenIcon size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />
					打开新手引导与手册
				</button>
			</div>
		</div>
	)
}

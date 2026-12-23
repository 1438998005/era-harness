import type { KnowledgeBaseListItem } from "@shared/knowledgeBase"
import { FolderOpenIcon, RefreshCwIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { hasOpenWorkspace, workspaceRootLabel } from "@/components/chat/workspaceGate"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { FileServiceClient, UiServiceClient } from "@/services/grpc-client"
import { GuideNote } from "./GuideUi"

const primaryButtonStyle = {
	padding: "4px 10px",
	borderRadius: 4,
	border: "1px solid var(--vscode-button-border, transparent)",
	background: "var(--vscode-button-background)",
	color: "var(--vscode-button-foreground)",
	fontSize: 12,
	cursor: "pointer",
} as const

const secondaryButtonStyle = {
	padding: "4px 10px",
	borderRadius: 4,
	border: "1px solid var(--vscode-panel-border)",
	background: "transparent",
	color: "var(--vscode-foreground)",
	fontSize: 12,
	cursor: "pointer",
} as const

/** 设置 → 新手引导：当前工作区状态 + 打开文件夹按钮 */
export function GuideWorkspacePanel() {
	const { workspaceRoots } = useExtensionState()
	const roots = Array.isArray(workspaceRoots) ? workspaceRoots : []
	const ready = hasOpenWorkspace(roots)

	return (
		<div className="rounded border flex flex-col gap-2 p-2.5" style={{ borderColor: "var(--vscode-panel-border)" }}>
			<div className="flex items-center gap-1.5">
				<FolderOpenIcon size={14} />
				<span className="text-sm font-medium">工作区目录</span>
			</div>
			{ready ? (
				<>
					<GuideNote text="已打开的工作区（插件只能读写这些文件夹里的文件，不会去翻电脑上的其他地方）：" />
					<ul className="m-0 pl-4 list-disc flex flex-col gap-1">
						{roots.map((root, index) => (
							<li className="text-xs leading-relaxed break-all" key={`${root.path ?? "root"}-${index}`}>
								<span className="font-medium">{workspaceRootLabel(root)}</span>
								{root.path ? <span className="text-description">（{root.path}）</span> : null}
							</li>
						))}
					</ul>
					<div className="flex flex-wrap gap-2">
						<button
							onClick={() => void FileServiceClient.openWorkspaceFolder({})}
							style={secondaryButtonStyle}
							type="button">
							打开/更换文件夹…
						</button>
					</div>
					<GuideNote text="选错了层级（比如选成游戏里更深的子文件夹）时，重新选包含 ERB、CSV 的那一层即可。" />
				</>
			) : (
				<>
					<div
						className="rounded px-2 py-1.5 text-xs leading-relaxed"
						style={{
							background: "var(--vscode-inputValidation-warningBackground, rgba(204,167,0,0.12))",
							borderLeft: "3px solid var(--vscode-editorWarning-foreground, #cca700)",
						}}>
						还没有打开工作区文件夹。在打开之前，插件读不到游戏脚本，聊天输入框也会锁住、发不出消息——这是故意的，防止它对着空目录乱改。
					</div>
					<GuideNote text="请选择包含游戏的那一层文件夹（里面有 ERB、CSV 等文件夹）。选好后窗口可能会重新加载一次，属于正常现象。" />
					<div className="flex flex-wrap gap-2">
						<button
							onClick={() => void FileServiceClient.openWorkspaceFolder({})}
							style={primaryButtonStyle}
							type="button">
							选择游戏文件夹…
						</button>
					</div>
				</>
			)}
		</div>
	)
}

function kbStatusText(item: KnowledgeBaseListItem): string {
	const parts: string[] = []
	if (item.broken) {
		parts.push("已损坏")
	} else if (item.buildStatus === "building") {
		parts.push("构建中")
	} else if (item.buildStatus === "failed") {
		parts.push("上次未完成")
	} else if (item.buildStatus === "draft") {
		parts.push("空白（仅骨架）")
	} else if (item.buildStatus === "ready") {
		parts.push("已就绪")
	}
	if (item.stale) {
		parts.push("可能过期")
	}
	parts.push(item.enabled ? "已载入对话" : "未载入对话")
	if (typeof item.fileCount === "number") {
		parts.push(`${item.fileCount} 个分片`)
	}
	return parts.join(" · ")
}

/** 设置 → 新手引导：专属知识库联动（只读展示 + 跳转「专属知识库」标签） */
export function GuideKnowledgeBasePanel() {
	const { navigateToSettings } = useExtensionState()
	const [items, setItems] = useState<KnowledgeBaseListItem[]>([])
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)

	const refresh = useCallback(async () => {
		setLoading(true)
		try {
			const response = await UiServiceClient.getKnowledgeBases({})
			const parsed = response?.value ? (JSON.parse(response.value) as KnowledgeBaseListItem[]) : []
			setItems(Array.isArray(parsed) ? parsed : [])
			setError(null)
		} catch (err) {
			console.error("getKnowledgeBases failed", err)
			setError("读取专属知识库列表失败，重载窗口后再试。")
		} finally {
			setLoading(false)
		}
	}, [])

	useEffect(() => {
		void refresh()
	}, [refresh])

	return (
		<div className="rounded border flex flex-col gap-2 p-2.5" style={{ borderColor: "var(--vscode-panel-border)" }}>
			<div className="flex items-center justify-between gap-2">
				<span className="text-sm font-medium">专属知识库（和内置知识怎么配合）</span>
				<button aria-label="刷新专属知识库列表" onClick={() => void refresh()} style={secondaryButtonStyle} type="button">
					<RefreshCwIcon size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />
					刷新
				</button>
			</div>
			<GuideNote text="内置知识条目和指令手册是所有 eraTW 工程通用的；专属知识库是让 AI 读你当前打开的游戏后整理出来的本工程资料（函数、常量、变量槽位、机制）。两者一起用：AI 先按内置规则行事，再查你这份工程的具体细节。" />

			{loading ? (
				<GuideNote text="正在读取专属知识库…" />
			) : error ? (
				<div className="text-xs" style={{ color: "var(--vscode-errorForeground)" }}>
					{error}
				</div>
			) : items.length === 0 ? (
				<GuideNote text="还没有专属知识库。可以到「专属知识库」标签里新建：新建会开一场对话，让 AI 读当前工作区后生成（需要先打开工作区）。" />
			) : (
				<div className="flex flex-col gap-1.5">
					{items.map((item) => (
						<div
							className="flex flex-col gap-0.5 rounded border px-2 py-1.5"
							key={item.slug}
							style={{ borderColor: "var(--vscode-panel-border)" }}>
							<span className="text-xs font-semibold">{item.name}</span>
							<span className="text-xs text-description">{kbStatusText(item)}</span>
						</div>
					))}
				</div>
			)}

			<div className="flex flex-wrap gap-2">
				<button onClick={() => navigateToSettings?.("knowledge")} style={primaryButtonStyle} type="button">
					前往专属知识库
				</button>
			</div>
		</div>
	)
}

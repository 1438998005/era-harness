import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"
import { FolderOpenIcon } from "lucide-react"
import { useState } from "react"
import { hasOpenWorkspace, workspaceRootLabel } from "@/components/chat/workspaceGate"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { FileServiceClient } from "@/services/grpc-client"

interface OnboardingWorkspaceStepProps {
	onNext: () => void
}

/**
 * 首启引导第 2 步：工作区目录（最重要的一步）。
 * 先讲清：它是什么、为什么必须先选、插件会读什么/不会读什么、没选会怎样。
 */
export default function OnboardingWorkspaceStep({ onNext }: OnboardingWorkspaceStepProps) {
	const { workspaceRoots } = useExtensionState()
	const roots = Array.isArray(workspaceRoots) ? workspaceRoots : []
	const ready = hasOpenWorkspace(roots)
	const [openError, setOpenError] = useState<string | null>(null)
	const [requested, setRequested] = useState(false)

	const chooseFolder = async () => {
		setOpenError(null)
		try {
			await FileServiceClient.openWorkspaceFolder({})
			setRequested(true)
		} catch (error) {
			console.error("Failed to open workspace folder:", error)
			setOpenError("没能打开文件夹选择器，请改用编辑器菜单「文件 → 打开文件夹…」。")
		}
	}

	return (
		<>
			<div>
				<h2 className="text-base font-semibold m-0">先确认工作区目录</h2>
				<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground) leading-relaxed">
					工作区目录就是你在编辑器里打开的那个文件夹。era harness
					只能看到、读取、修改这个文件夹里的文件——没打开文件夹，它就不知道你的游戏在哪，也读不到任何脚本。
				</p>
			</div>

			{ready ? (
				<div
					className="rounded px-2.5 py-2 text-xs leading-relaxed"
					style={{
						background: "var(--vscode-inputValidation-infoBackground, rgba(0,120,215,0.12))",
						borderLeft: "3px solid var(--vscode-charts-green, #388a34)",
					}}>
					<div className="font-semibold">已打开工作区：</div>
					<ul className="m-0 mt-1 pl-4 list-disc">
						{roots.map((root, index) => (
							<li className="break-all" key={`${root.path ?? "root"}-${index}`}>
								{workspaceRootLabel(root)}
								{root.path ? `（${root.path}）` : ""}
							</li>
						))}
					</ul>
				</div>
			) : (
				<div
					className="rounded px-2.5 py-2 text-xs leading-relaxed"
					style={{
						background: "var(--vscode-inputValidation-warningBackground, rgba(204,167,0,0.12))",
						borderLeft: "3px solid var(--vscode-editorWarning-foreground, #cca700)",
					}}>
					<div className="font-semibold">还没有打开工作区文件夹。</div>
					<div className="mt-1">
						点下面的「选择游戏文件夹…」，选中包含游戏的那一层（里面有 ERB、CSV
						等文件夹）。不确定就选游戏根目录，插件会自己往下找。
					</div>
				</div>
			)}

			<div>
				<div className="text-xs font-semibold mb-1">读取范围与边界</div>
				<ul className="m-0 pl-4 list-disc flex flex-col gap-1 text-xs leading-relaxed">
					<li>
						只读取你打开的这个文件夹（以及你另外添加的文件夹）里的文件；不会去翻桌面、文档、其他磁盘或别的游戏文件夹。
					</li>
					<li>要写文件时，默认会先把改动内容给你看、等你点同意；写之前会先备份，改坏了可以撤销。</li>
					<li>
						你的对话内容，以及它为了回答而读到的文件片段，会发送给你配置的模型服务（例如
						DeepSeek）；除此之外不会上传到别处。
					</li>
					<li>没选文件夹时，聊天输入框会锁住、发不出消息——这是故意的，防止它对着空目录乱改。</li>
				</ul>
			</div>

			<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
				选好后窗口可能会重新加载一次，属于正常现象。现在没选也可以先继续，但选好之前发不出消息；以后可以在聊天框上方的黄色提示条里选，或在「设置
				→ 新手引导」里再选。
			</p>

			{requested && (
				<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
					已发出打开文件夹请求。如果窗口重新加载了，引导会重新出现，重新选一次即可。
				</p>
			)}
			{openError && (
				<p className="text-xs m-0" style={{ color: "var(--vscode-errorForeground)" }}>
					{openError}
				</p>
			)}

			<div className="flex flex-col gap-2 mt-1">
				<VSCodeButton appearance="primary" className="w-full" onClick={() => void chooseFolder()}>
					<FolderOpenIcon size={13} style={{ marginRight: 6, verticalAlign: "middle" }} />
					选择游戏文件夹…
				</VSCodeButton>
				<VSCodeButton appearance="secondary" className="w-full" onClick={onNext}>
					下一步：它能读什么、改什么
				</VSCodeButton>
			</div>
		</>
	)
}

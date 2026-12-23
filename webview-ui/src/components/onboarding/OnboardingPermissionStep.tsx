import { VSCodeButton } from "@vscode/webview-ui-toolkit/react"

interface OnboardingPermissionStepProps {
	onNext: () => void
}

/**
 * 首启引导第 3 步：权限与边界（读什么、改什么、什么会发给模型服务）。
 */
export default function OnboardingPermissionStep({ onNext }: OnboardingPermissionStepProps) {
	return (
		<>
			<div>
				<h2 className="text-base font-semibold m-0">它能读什么、改什么、会不会上传</h2>
				<p className="text-xs m-0 mt-1 text-(--vscode-descriptionForeground) leading-relaxed">
					一句话：只动你打开的文件夹，默认每步先问你，密钥只存本机。
				</p>
			</div>

			<ul className="m-0 pl-4 list-disc flex flex-col gap-1.5 text-xs leading-relaxed">
				<li>
					<strong className="text-xs font-semibold">能读：</strong>
					只读你打开的工作区文件夹里的文本文件（脚本、CSV、说明文档等）。
				</li>
				<li>
					<strong className="text-xs font-semibold">能写：</strong>
					同样只在这个文件夹里。默认每次写文件或执行命令都会先弹出来问你，你点同意才会做；写之前会先备份，改坏了可以撤销。
				</li>
				<li>
					<strong className="text-xs font-semibold">不会做：</strong>
					不访问没打开的文件夹；不会自己联网下载东西（除了把对话发给模型服务）；不会偷偷运行你不同意的命令。
				</li>
				<li>
					<strong className="text-xs font-semibold">会发给模型服务的：</strong>
					你的聊天文字，以及它为了回答而读到的相关文件片段。密钥只存在这台电脑上，不会发给别人。
				</li>
			</ul>

			<div
				className="rounded px-2.5 py-2 text-xs leading-relaxed"
				style={{
					background: "var(--vscode-inputValidation-warningBackground, rgba(204,167,0,0.12))",
					borderLeft: "3px solid var(--vscode-editorWarning-foreground, #cca700)",
				}}>
				<strong className="text-xs font-semibold">关于自动批准：</strong>
				如果你在设置里打开了自动批准，它会跳过逐条确认。新手建议先别开，熟悉了再说；下一步的「权限全开」身份同样会跳过逐条确认。
			</div>

			<p className="text-xs m-0 text-(--vscode-descriptionForeground) leading-relaxed">
				下一步要选一个「身份」——它只是限制它能直接改哪些文件，不会改变它说话的风格。
			</p>

			<VSCodeButton appearance="primary" className="w-full" onClick={onNext}>
				下一步：选择身份
			</VSCodeButton>
		</>
	)
}

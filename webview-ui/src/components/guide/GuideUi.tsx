import { ChevronDownIcon, ChevronRightIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import type { GuideBlock } from "./types"

/**
 * 手册/知识浏览用的小组件：可折叠卡片 + 内容块渲染。
 * 颜色全部走 VS Code 主题变量，深色/浅色主题都能读。
 */
export function GuideCard({
	title,
	oneLine,
	meta,
	defaultOpen = false,
	children,
}: {
	title: string
	oneLine?: string
	meta?: string
	defaultOpen?: boolean
	children: ReactNode
}) {
	const [open, setOpen] = useState(defaultOpen)
	return (
		<div className="rounded border flex flex-col" style={{ borderColor: "var(--vscode-panel-border)" }}>
			<button
				aria-expanded={open}
				className="flex items-start gap-2 text-left bg-transparent border-none cursor-pointer p-2 w-full"
				onClick={() => setOpen((value) => !value)}
				type="button">
				<span className="shrink-0 mt-0.5 opacity-70">
					{open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
				</span>
				<span className="flex flex-col gap-0.5 min-w-0">
					<span className="text-sm font-medium">{title}</span>
					{oneLine && <span className="text-xs text-description leading-relaxed">{oneLine}</span>}
					{meta && <span className="text-xs text-description">{meta}</span>}
				</span>
			</button>
			{open && (
				<div
					className="px-3 pb-3 pt-2 flex flex-col gap-2 border-t"
					style={{ borderColor: "var(--vscode-panel-border)" }}>
					{children}
				</div>
			)}
		</div>
	)
}

export function GuideBlocks({ blocks }: { blocks: GuideBlock[] }) {
	return (
		<div className="flex flex-col gap-2">
			{blocks.map((block, index) => {
				const key = `${block.kind}-${index}`
				if (block.kind === "p") {
					return (
						<p className="m-0 text-xs leading-relaxed" key={key}>
							{block.text}
						</p>
					)
				}
				if (block.kind === "list") {
					return (
						<ul className="m-0 pl-4 list-disc flex flex-col gap-1" key={key}>
							{block.items.map((item, i) => (
								<li className="text-xs leading-relaxed" key={`${key}-${i}`}>
									{item}
								</li>
							))}
						</ul>
					)
				}
				if (block.kind === "steps") {
					return (
						<ol className="m-0 pl-4 list-decimal flex flex-col gap-1" key={key}>
							{block.items.map((item, i) => (
								<li className="text-xs leading-relaxed" key={`${key}-${i}`}>
									{item}
								</li>
							))}
						</ol>
					)
				}
				if (block.kind === "tip") {
					return (
						<div
							className="rounded px-2 py-1.5 text-xs leading-relaxed"
							key={key}
							style={{
								background: "var(--vscode-textBlockQuote-background, rgba(127,127,127,0.1))",
								borderLeft: "3px solid var(--vscode-textLink-foreground)",
							}}>
							<span className="font-semibold">小提示：</span>
							{block.text}
						</div>
					)
				}
				if (block.kind === "warn") {
					return (
						<div
							className="rounded px-2 py-1.5 text-xs leading-relaxed"
							key={key}
							style={{
								background: "var(--vscode-inputValidation-warningBackground, rgba(204,167,0,0.12))",
								borderLeft: "3px solid var(--vscode-editorWarning-foreground, #cca700)",
							}}>
							<span className="font-semibold">注意：</span>
							{block.text}
						</div>
					)
				}
				return (
					<div className="flex flex-col gap-1" key={key}>
						{block.title && <div className="text-xs font-semibold">{block.title}</div>}
						<pre
							className="m-0 p-2 rounded overflow-x-auto text-xs leading-relaxed"
							style={{
								background: "var(--vscode-textCodeBlock-background, rgba(127,127,127,0.12))",
								fontFamily: "var(--vscode-editor-font-family, monospace)",
							}}>
							{block.lines.join("\n")}
						</pre>
					</div>
				)
			})}
		</div>
	)
}

export function GuideNote({ text }: { text: string }) {
	return <div className="text-xs text-description leading-relaxed">{text}</div>
}

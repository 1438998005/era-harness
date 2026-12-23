import { SearchIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { buildExplainPrompt } from "./explainPrompt"
import { GuideCard, GuideNote } from "./GuideUi"
import { GUIDE_MANUAL, GUIDE_MANUAL_GROUPS } from "./manualData"

const ALL_GROUP = "全部"

const chipClass = (active: boolean) =>
	`text-xs px-2.5 py-1 rounded border cursor-pointer ${
		active ? "font-semibold" : "bg-transparent opacity-80 hover:opacity-100"
	}`

const chipStyle = (active: boolean) => ({
	background: active ? "var(--vscode-button-background)" : "transparent",
	color: active ? "var(--vscode-button-foreground)" : "var(--vscode-foreground)",
	borderColor: "var(--vscode-panel-border)",
})

/**
 * 设置 → 新手引导 → 指令手册导读：内置手册 27 条入门教程的白话摘要，可搜索、按组筛选。
 */
export function GuideManualBrowser() {
	const [group, setGroup] = useState<string>(ALL_GROUP)
	const [query, setQuery] = useState("")

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase()
		return GUIDE_MANUAL.filter((item) => {
			if (group !== ALL_GROUP && item.group !== group) {
				return false
			}
			if (!q) {
				return true
			}
			return [item.title, item.oneLine, item.detail, item.id].some((field) => field.toLowerCase().includes(q))
		})
	}, [group, query])

	return (
		<div className="flex flex-col gap-2">
			<GuideNote text="内置指令手册共 404 条（指令参考 312 条 + 引擎规格 65 条 + 入门教程 27 条）。这里放的是 27 条教程的原创中文导读，方便你直接浏览；查某条具体指令时，在对话里问 AI 即可（它用内置手册工具查）。手册原文来自 emuera.sk.doc（CC BY-NC 4.0），本页是摘要不是原文。" />

			<div className="flex items-center gap-2">
				<div
					className="flex items-center gap-1.5 flex-1 rounded border px-2 py-1"
					style={{ borderColor: "var(--vscode-panel-border)" }}>
					<SearchIcon className="shrink-0 opacity-60" size={13} />
					<input
						aria-label="搜索手册导读"
						className="flex-1 bg-transparent border-none outline-none text-xs"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="搜标题或关键词，例如：PRINTFORM、循环、口上"
						style={{ color: "var(--vscode-foreground)" }}
						type="text"
						value={query}
					/>
				</div>
			</div>

			<div className="flex flex-wrap gap-2">
				{[ALL_GROUP, ...GUIDE_MANUAL_GROUPS].map((item) => (
					<button
						className={chipClass(group === item)}
						key={item}
						onClick={() => setGroup(item)}
						style={chipStyle(group === item)}
						type="button">
						{item}
					</button>
				))}
			</div>

			{filtered.length === 0 ? (
				<GuideNote text="没有找到匹配的条目。换个关键词试试，或者直接在对话里问 AI。" />
			) : (
				<div className="flex flex-col gap-2">
					{filtered.map((item) => (
						<GuideCard
							explainPrompt={buildExplainPrompt({ id: item.id, kind: "manual", title: item.title })}
							key={item.id}
							meta={`${item.group} · ${item.id}`}
							oneLine={item.oneLine}
							title={item.title}>
							<p className="m-0 text-xs leading-relaxed">{item.detail}</p>
						</GuideCard>
					))}
				</div>
			)}
		</div>
	)
}

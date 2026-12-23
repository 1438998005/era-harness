import { useState } from "react"
import { GUIDE_BASICS } from "./basicsData"
import { buildExplainPrompt } from "./explainPrompt"
import { GuideBlocks, GuideCard, GuideExplainButton, GuideNote } from "./GuideUi"
import { GUIDE_GLOSSARY, GUIDE_KOJO } from "./kojoData"
import { GUIDE_WORKSPACE } from "./workspaceData"

type ArticleTab = "basics" | "kojo" | "glossary"

const TABS: { id: ArticleTab; label: string; hint: string }[] = [
	{ id: "basics", label: "基础必读", hint: "这是什么、怎么开口、工作区、权限、身份、模型" },
	{ id: "kojo", label: "口上入门", hint: "口上是什么、怎么写第一段、命名规则、排查" },
	{ id: "glossary", label: "术语表", hint: "看不懂的词来这里查" },
]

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
 * 设置 → 新手引导 → 入门与口上：浏览原创中文摘要（基础必读 + 口上入门 + 术语表）。
 */
export function GuideArticleBrowser() {
	const [tab, setTab] = useState<ArticleTab>("basics")
	const current = TABS.find((item) => item.id === tab) ?? TABS[0]

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap gap-2">
				{TABS.map((item) => (
					<button
						className={chipClass(tab === item.id)}
						key={item.id}
						onClick={() => setTab(item.id)}
						style={chipStyle(tab === item.id)}
						type="button">
						{item.label}
					</button>
				))}
			</div>
			<GuideNote text={current.hint} />

			{tab === "glossary" ? (
				<div className="flex flex-col gap-1.5">
					{GUIDE_GLOSSARY.map((item) => (
						<div
							className="flex flex-col gap-0.5 rounded border px-2 py-1.5"
							key={item.term}
							style={{ borderColor: "var(--vscode-panel-border)" }}>
							<span className="text-xs font-semibold">{item.term}</span>
							<span className="text-xs leading-relaxed text-description">{item.plain}</span>
							<GuideExplainButton prompt={buildExplainPrompt({ kind: "glossary", title: item.term })} />
						</div>
					))}
				</div>
			) : (
				<div className="flex flex-col gap-2">
					{(tab === "kojo" ? GUIDE_KOJO : [...GUIDE_BASICS, ...GUIDE_WORKSPACE]).map((article, index) => (
						<GuideCard
							defaultOpen={index === 0}
							explainPrompt={buildExplainPrompt({ id: article.id, kind: "article", title: article.title })}
							key={article.id}
							oneLine={article.oneLine}
							title={article.title}>
							<GuideBlocks blocks={article.blocks} />
							{article.verified && <GuideNote text={`核验说明：${article.verified}`} />}
						</GuideCard>
					))}
				</div>
			)}
		</div>
	)
}

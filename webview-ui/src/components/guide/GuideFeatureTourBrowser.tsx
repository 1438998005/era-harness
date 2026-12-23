import { useMemo, useState } from "react"
import { buildExplainPrompt } from "./explainPrompt"
import { GuideCard, GuideNote } from "./GuideUi"
import { GUIDE_UI_TOUR } from "./uiTourData"

const ALL_GROUP = "全部"
const GROUPS = Array.from(new Set(GUIDE_UI_TOUR.map((item) => item.group)))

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
 * 设置 → 新手引导 → 插件功能导览：逐个说明 era harness 自己的按钮 / 开关 / 页面。
 * 每条都带「我还是听不懂，请你详细解释」按钮（跳到聊天并预填问题）。
 */
export function GuideFeatureTourBrowser() {
	const [group, setGroup] = useState(ALL_GROUP)

	const filtered = useMemo(
		() => (group === ALL_GROUP ? GUIDE_UI_TOUR : GUIDE_UI_TOUR.filter((item) => item.group === group)),
		[group],
	)

	return (
		<div className="flex flex-col gap-2">
			<GuideNote text="这里把 era harness 自己的每个按钮、开关和页面按位置讲一遍：在哪里、点了会怎样、什么时候用。第一次用建议先看「输入框周围」和「对话里的按钮」；标着「先不用管」的可以以后再看。哪条没看懂，点卡片末尾的「我还是听不懂，请你详细解释」，会自动跳回聊天并把问题填进输入框。" />

			<div className="flex flex-wrap gap-2">
				{[ALL_GROUP, ...GROUPS].map((item) => (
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

			<div className="flex flex-col gap-2">
				{filtered.map((item, index) => (
					<GuideCard
						defaultOpen={index === 0 && group !== ALL_GROUP}
						explainPrompt={buildExplainPrompt({ kind: "feature", title: item.title, where: item.group })}
						key={`${group}-${item.id}`}
						meta={item.group}
						title={item.title}>
						<div className="flex flex-col gap-1">
							<span className="text-xs font-semibold">在哪里</span>
							<span className="text-xs leading-relaxed">{item.where}</span>
						</div>
						<div className="flex flex-col gap-1">
							<span className="text-xs font-semibold">点了会怎样</span>
							<span className="text-xs leading-relaxed">{item.effect}</span>
						</div>
						{item.tip && <GuideNote text={`小建议：${item.tip}`} />}
					</GuideCard>
				))}
			</div>
		</div>
	)
}

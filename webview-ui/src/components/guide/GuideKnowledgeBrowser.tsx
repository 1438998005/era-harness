import { buildExplainPrompt } from "./explainPrompt"
import { GuideCard, GuideNote } from "./GuideUi"
import { GUIDE_KNOWLEDGE } from "./knowledgeData"

/**
 * 设置 → 新手引导 → 内置知识条目：8 条内置知识的白话版。
 */
export function GuideKnowledgeBrowser() {
	return (
		<div className="flex flex-col gap-2">
			<GuideNote text="这 8 条是插件自带的通用经验，AI 在对话里也会用它们。下面是给作者看的白话摘要（原创改写，不是原文搬运）；每条末尾都标了核验基准。" />
			{GUIDE_KNOWLEDGE.map((item, index) => (
				<GuideCard
					defaultOpen={index === 0}
					explainPrompt={buildExplainPrompt({ id: item.id, kind: "knowledge", title: item.title })}
					key={item.id}
					meta={`条目 id：${item.id}`}
					oneLine={item.oneLine}
					title={item.title}>
					<div className="flex flex-col gap-1">
						<span className="text-xs font-semibold">为什么和你有关</span>
						<span className="text-xs leading-relaxed">{item.whyItMatters}</span>
					</div>
					<div className="flex flex-col gap-1">
						<span className="text-xs font-semibold">要点</span>
						<ul className="m-0 pl-4 list-disc flex flex-col gap-1">
							{item.points.map((point) => (
								<li className="text-xs leading-relaxed" key={point}>
									{point}
								</li>
							))}
						</ul>
					</div>
					{item.pitfalls && item.pitfalls.length > 0 && (
						<div className="flex flex-col gap-1">
							<span className="text-xs font-semibold">常见坑</span>
							<ul className="m-0 pl-4 list-disc flex flex-col gap-1">
								{item.pitfalls.map((pitfall) => (
									<li className="text-xs leading-relaxed" key={pitfall}>
										{pitfall}
									</li>
								))}
							</ul>
						</div>
					)}
					<GuideNote text={`核验说明：${item.verified}`} />
				</GuideCard>
			))}
		</div>
	)
}

/**
 * 新手引导 / 使用手册（webview 侧）共享类型。
 *
 * 这些内容全部是原创中文摘要：写给完全不懂代码、只想用口述方式提需求的口上作者。
 * 不搬运原始资料正文；与内置知识库/手册的对应关系用 id 标注（见各数据文件）。
 */

export type GuideBlock =
	| { kind: "p"; text: string }
	| { kind: "list"; items: string[] }
	| { kind: "steps"; items: string[] }
	| { kind: "tip"; text: string }
	| { kind: "warn"; text: string }
	| { kind: "example"; title?: string; lines: string[] }

export interface GuideArticle {
	/** 文章稳定 id（用于展开状态与测试定位） */
	id: string
	title: string
	/** 一句话概括 */
	oneLine: string
	blocks: GuideBlock[]
	/** 核验说明：这条内容是照什么版本/什么文件核对出来的 */
	verified?: string
}

export interface GuideKnowledgeItem {
	/** 与核心库内置知识条目 id 一致（packages/era-harness-core/src/knowledge/data） */
	id: string
	title: string
	oneLine: string
	whyItMatters: string
	points: string[]
	pitfalls?: string[]
	verified: string
}

export interface GuideManualItem {
	/** 内置指令手册条目 id（tutorial/*） */
	id: string
	title: string
	group: string
	oneLine: string
	detail: string
}

export interface GuideGlossaryItem {
	term: string
	plain: string
}

/** 「我还是听不懂，请你详细解释」按钮指向的教程词条类型 */
export type GuideExplainTarget =
	| { kind: "article"; title: string; id?: string }
	| { kind: "knowledge"; title: string; id: string }
	| { kind: "manual"; title: string; id: string }
	| { kind: "glossary"; title: string }
	| { kind: "feature"; title: string; where?: string }

/** 插件功能导览条目：一个按钮 / 功能 / 页面的说明 */
export interface GuideFeatureTourItem {
	id: string
	group: string
	title: string
	/** 在哪里能看到它 */
	where: string
	/** 点了 / 打开后会发生什么 */
	effect: string
	/** 给小白的使用建议或提醒（可选） */
	tip?: string
}

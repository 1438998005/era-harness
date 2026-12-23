import type { GuideExplainTarget } from "./types"

/**
 * 教程词条旁「我还是听不懂，请你详细解释」按钮的预填文本。
 *
 * 约束：
 * - 用第一人称把词条名 + 所在位置带给 AI，这样用户只需按回车，不必自己复述；
 * - 明确要求「不改任何文件」——这只是讲解，不应触发工具落盘；
 * - 纯 webview 侧字符串拼装，不依赖核心库。
 */
const COMMON_TAIL =
	"请用最通俗的大白话再讲一遍，尽量别用术语；如果必须用术语，先用一句话解释它。可以举一个 eraTW 里的具体例子。回答前如果需要，可以读我当前打开的工作区确认；先不要修改任何文件。"

export function buildExplainPrompt(target: GuideExplainTarget): string {
	switch (target.kind) {
		case "article":
			return `我在看 era harness 新手引导里的文章「${target.title}」，还是没完全看懂。${COMMON_TAIL}`
		case "knowledge":
			return `我在看 era harness 的内置知识「${target.title}」（条目 id：${target.id}），还是没完全看懂。请讲清：它是什么意思、和我写口上或改 eraTW 工程有什么关系、容易踩哪些坑。${COMMON_TAIL}`
		case "manual":
			return `我在看 era harness 的「指令手册导读」里的「${target.title}」（条目 id：${target.id}），还是没完全看懂。请讲清它是做什么的、什么时候会用到，并给一个最短的 eraTW 示例。${COMMON_TAIL}`
		case "glossary":
			return `我在看 era harness 新手引导的术语表，不太懂「${target.title}」这个词。${COMMON_TAIL}`
		case "feature":
			return `我在看 era harness 的「插件功能导览」，不太懂「${target.title}」${target.where ? `（在${target.where}）` : ""}这个功能是做什么的、点了会怎样。请讲清它在哪里、有什么用、什么时候该点、点了有什么效果或风险。${COMMON_TAIL}`
	}
}

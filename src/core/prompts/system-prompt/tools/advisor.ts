import { ModelFamily } from "@/shared/prompts"
import { ClineDefaultTool } from "@/shared/tools"
import { isZhCN } from "../i18n/getLocaleText"
import type { ClineToolSpec } from "../spec"
import type { SystemPromptContext } from "../types"

const id = ClineDefaultTool.ADVISOR

const DESCRIPTION_ZH_CN = `咨询更强的审阅模型，请它审阅你目前的工作。本工具不需要参数：你的整段对话（任务、每次工具调用与结果、你写的内容）会自动转发给它。它只返回建议，不会替你读文件或执行命令。当你卡住、不确定方案、或准备交付前想请更强模型复核时调用；不要在对话没有新进展时重复调用。`

const DESCRIPTION_EN = `Consult a stronger reviewer model about your work so far. This tool takes NO parameters: your entire conversation is forwarded automatically, including the task, every tool call and result, and what you have written. It returns advice; it does not read files or run commands for you. Call it when you are stuck, unsure about the approach, or want a stronger model to double-check before delivering; do not repeat the call when the conversation has made no new progress.`

const generic: ClineToolSpec = {
	variant: ModelFamily.GENERIC,
	id,
	name: "advisor",
	description: (context: SystemPromptContext) => (isZhCN(context.locale) ? DESCRIPTION_ZH_CN : DESCRIPTION_EN),
	// 只有 tool 模式会暴露本工具；proactive 模式由运行时定期与交付前主动审阅（与上游一致）
	contextRequirements: (context: SystemPromptContext) => context.advisorEnabled === true && !context.isSubagentRun,
	parameters: [],
}

export const advisor_variants = [generic]

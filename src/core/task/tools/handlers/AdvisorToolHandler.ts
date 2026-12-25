import type { ToolUse } from "@core/assistant-message"
import { formatResponse } from "@core/prompts/responses"
import { formatAdvisorToolResultText } from "@shared/advisor"
import { ClineDefaultTool } from "@shared/tools"
import type { ToolResponse } from "../../index"
import type { IToolHandler } from "../ToolExecutorCoordinator"
import type { TaskConfig } from "../types/TaskConfig"
import {
	getAdvisorModeForConfig,
	getAdvisorProgressSignature,
	getLastAdvisorToolConsultSignature,
	isAdvisorEnabledForConfig,
	resetAdvisorWorkSteps,
	runAdvisorConsultationForTask,
	setLastAdvisorToolConsultSignature,
} from "../utils/advisor"

/**
 * advisor 工具（顾问，tool 模式）：零参数，由主模型按需调用。
 * 不调用 askApproval（不弹审批），超时/失败返回普通 tool result（不污染 consecutiveMistakeCount）。
 */
export class AdvisorToolHandler implements IToolHandler {
	readonly name = ClineDefaultTool.ADVISOR

	getDescription(block: ToolUse): string {
		return `[${block.name}]`
	}

	async execute(config: TaskConfig, _block: ToolUse): Promise<ToolResponse> {
		if (config.isSubagentExecution || !isAdvisorEnabledForConfig(config)) {
			return formatResponse.toolResult("顾问当前未开启，无法咨询。请继续按自己的判断工作。")
		}
		if (getAdvisorModeForConfig(config) === "proactive") {
			return formatResponse.toolResult(
				"当前为主动审阅模式：顾问会定期与交付前自动查看你的工作，无需调用本工具。请继续工作。",
			)
		}

		// 同一对话无新进展的紧邻重复咨询直接拦截，避免烧 token 空转。
		// 签名只看真实工作进展（工具执行次数 + 用户新反馈次数），不看消息条数 / 顾问卡片 / lastToolName
		// —— 那些每轮都会变（api_req_started、顾问卡片、advisor 自身调用），算进去会让拦截永远失效。
		const signature = getAdvisorProgressSignature(config)
		if (getLastAdvisorToolConsultSignature(config.taskId) === signature) {
			return formatResponse.toolResult(
				"自上次咨询以来对话没有新进展，无需重复咨询。请先推进工作（读取/修改文件或执行命令）后再咨询，或直接按自己的判断继续。",
			)
		}
		setLastAdvisorToolConsultSignature(config.taskId, signature)

		const result = await runAdvisorConsultationForTask(config, { trigger: "tool", alwaysEmitCard: true })
		resetAdvisorWorkSteps(config)
		return formatResponse.toolResult(formatAdvisorToolResultText(result))
	}
}

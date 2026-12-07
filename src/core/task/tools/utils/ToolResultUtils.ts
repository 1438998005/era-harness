import { ToolUse } from "@core/assistant-message"
import { formatResponse } from "@core/prompts/responses"
import { ToolResponse } from "@core/task"
import { processFilesIntoText } from "@/integrations/misc/extract-text"
import { shouldAnnounceAiApprovedAction } from "@/shared/aiApproval"
import { ClineAsk } from "@/shared/ExtensionMessage"
import { Logger } from "@/shared/services/Logger"
import type { ToolExecutorCoordinator } from "../ToolExecutorCoordinator"
import { TaskCallbacks, TaskConfig } from "../types/TaskConfig"
import {
	type AiApprovalRequestOptions,
	announceAiApprovalReferral,
	isAiApprovalEnabled,
	requestAiApproval,
	withAiApprovalLock,
} from "./aiApproval"

/**
 * Utility functions for handling tool results and feedback
 */
export class ToolResultUtils {
	/**
	 * Push tool result to user message content with proper formatting
	 */
	static pushToolResult(
		content: ToolResponse,
		block: ToolUse,
		userMessageContent: any[],
		toolDescription: (block: ToolUse) => string,
		coordinator?: ToolExecutorCoordinator,
		toolUseIdMap?: Map<string, string>,
	): void {
		if (typeof content === "string") {
			const resultText = content || "(tool did not return anything)"

			// Try to get description from coordinator first, otherwise use the provided function
			const description = coordinator
				? (() => {
						const handler = coordinator.getHandler(block.name)
						return handler ? handler.getDescription(block) : toolDescription(block)
					})()
				: toolDescription(block)

			// Get tool_use_id from map using call_id, or use "cline" as fallback for backward compatibility
			const toolUseId = toolUseIdMap?.get(block.call_id || "") || "cline"

			// If we have already added a tool result for this tool use, skip adding another one
			if (
				userMessageContent.some((item) => item.type === "tool_result" && item.tool_use_id === toolUseId && item.content)
			) {
				Logger.warn(`ToolResultUtils: Tool result for tool_use_id ${toolUseId} already exists. Skipping duplicate.`)
				return
			}

			// Create ToolResultBlockParam with description and result
			userMessageContent.push(
				ToolResultUtils.createToolResultBlock(`${description} Result:\n${resultText}`, toolUseId, block.call_id),
			)
		} else {
			// For complex content (arrays with text/image blocks), pass it through directly
			// The content array should already be properly formatted with type, text, source, etc.
			const toolUseId = toolUseIdMap?.get(block.call_id || "") || "cline"

			// If using backward-compatible "cline" ID and content is an array, spread it directly
			// instead of wrapping it (which would cause JSON.stringify in createToolResultBlock)
			if ((toolUseId === "cline" || !toolUseId) && Array.isArray(content)) {
				userMessageContent.push(...content)
			} else {
				userMessageContent.push(ToolResultUtils.createToolResultBlock(content, toolUseId, block.call_id))
			}
		}
	}

	private static createToolResultBlock(content: ToolResponse, id?: string, call_id?: string) {
		// If id is "cline", we treat it as a plain text result for backward compatibility
		// as we cannot find any existing tool call that matches this id.
		if (id === "cline" || !id) {
			return {
				type: "text",
				text: typeof content === "string" ? content : JSON.stringify(content, null, 2),
			}
		}

		// For tool_result blocks, content can be either a string or an array of content blocks
		// When it's a string, we need to wrap it in the proper format
		// When it's an array, it should already be properly formatted (e.g., with text and image blocks)
		return {
			type: "tool_result",
			tool_use_id: id,
			call_id: call_id,
			content: typeof content === "string" ? content : content,
		}
	}

	/**
	 * Push additional tool feedback from user to message content
	 */
	static pushAdditionalToolFeedback(
		userMessageContent: any[],
		feedback?: string,
		images?: string[],
		fileContentString?: string,
	): void {
		// Check if we have any meaningful content to add
		const hasMeaningfulFeedback = feedback && feedback.trim() !== ""
		const hasImages = images && images.length > 0
		const hasMeaningfulFileContent = fileContentString && fileContentString.trim() !== ""

		// Only proceed if we have at least one meaningful piece of content
		if (!hasMeaningfulFeedback && !hasImages && !hasMeaningfulFileContent) {
			return
		}

		// Build the feedback text only if we have meaningful feedback
		const feedbackText = hasMeaningfulFeedback
			? `The user provided the following feedback:\n<feedback>\n${feedback}\n</feedback>`
			: "The user provided additional content:"

		const content = formatResponse.toolResult(feedbackText, images, hasMeaningfulFileContent ? fileContentString : undefined)
		if (typeof content === "string") {
			userMessageContent.push({
				type: "text",
				text: content,
			})
		} else {
			userMessageContent.push(...content)
		}
	}

	/**
	 * Handles tool approval flow and processes any user feedback
	 *
	 * 08 #289：开关打开时，「原本会弹审批」的操作先送 AI 审查——放行走下方自动批准流程
	 * （摘半截卡 + 按 handler 惯例补 say）；拒绝 / 失败在卡片前播报一行理由再照常 ask
	 * （say 先于 ask，KB 12 §12.37 安全侧）。审查、播报与 ask 整体在每任务锁内串行化。
	 * `options.aiReview = false` 供命令权限闸等硬闸场景显式跳过送审（硬闸不交给 AI）。
	 */
	static async askApprovalAndPushFeedback(
		type: ClineAsk,
		completeMessage: string,
		config: TaskConfig,
		options?: AiApprovalRequestOptions,
	) {
		if (config.isSubagentExecution) {
			return true
		}

		if (isAiApprovalEnabled(config)) {
			return withAiApprovalLock(config, async () => {
				const verdict = await requestAiApproval(config, type, completeMessage, options)
				if (verdict === "allow") {
					await config.callbacks.removeLastPartialMessageIfExistsWithType("ask", type)
					// #297 B7：announceWhenAiApproved = 卡型是 readFile 而 handler 自动路径有播报时，
					// AI 放行也补一条（log_diagnose 用）
					if (options?.announceWhenAiApproved === true || shouldAnnounceAiApprovedAction(type, completeMessage)) {
						// shouldAnnounceAiApprovedAction 只对 command / tool / use_mcp_server / use_subagents
						// 返回 true——都是 ClineAsk ∩ ClineSay 的同名成员（契约上的合法交集）
						const sayType = type as unknown as Parameters<TaskCallbacks["say"]>[0]
						await config.callbacks.say(sayType, completeMessage, undefined, undefined, false)
					}
					return true
				}
				if (verdict === "deny" || verdict === "failed") {
					// #293：先摘半截卡再播报（机制在 aiApprovalCore），随后 ask 才不会另起一张卡
					await announceAiApprovalReferral(config, verdict, type)
				}
				return ToolResultUtils.doAskApprovalAndPushFeedback(type, completeMessage, config)
			})
		}

		return ToolResultUtils.doAskApprovalAndPushFeedback(type, completeMessage, config)
	}

	/** 原有人工审批流程（AI 审批开与关共用；ask 之后的反馈处理不变）。 */
	private static async doAskApprovalAndPushFeedback(type: ClineAsk, completeMessage: string, config: TaskConfig) {
		const { response, text, images, files } = await config.callbacks.ask(type, completeMessage, false)

		if (text || (images && images.length > 0) || (files && files.length > 0)) {
			let fileContentString = ""
			if (files && files.length > 0) {
				fileContentString = await processFilesIntoText(files)
			}

			ToolResultUtils.pushAdditionalToolFeedback(config.taskState.userMessageContent, text, images, fileContentString)
			await config.callbacks.say("user_feedback", text, images, files)
		}

		if (response !== "yesButtonClicked") {
			// User pressed reject button or responded with a message, which we treat as a rejection
			config.taskState.didRejectTool = true // Prevent further tool uses in this message
			return false
		}
		// User hit the approve button, and may have provided feedback
		return true
	}
}

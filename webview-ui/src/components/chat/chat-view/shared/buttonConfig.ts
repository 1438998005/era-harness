import type { ClineMessage, ClineSayTool } from "@shared/ExtensionMessage"
import type { Mode } from "@shared/storage/types"

/**
 * Button action types that determine the behavior
 */
export type ButtonActionType =
	| "approve" // Send yesButtonClicked
	| "reject" // Send noButtonClicked
	| "proceed" // Send messageResponse or yesButtonClicked
	| "new_task" // Start a new task
	| "cancel" // Cancel streaming
	| "utility" // Execute utility function (condense, report_bug)
	| "retry" // Retry the last action

/**
 * Button configuration for different message states
 */
export interface ButtonConfig {
	sendingDisabled: boolean
	enableButtons: boolean
	primaryTextKey?: string
	secondaryTextKey?: string
	primaryAction?: ButtonActionType
	secondaryAction?: ButtonActionType
	/** 08 #280：待审批操作可以点「解释」让 AI 用白话说明这一步做什么（只标在批准+拒绝卡片上） */
	explainable?: boolean
}

/**
 * Centralized button state configurations based on task lifecycle
 * This is the single source of truth for both button display and actions
 */
export const BUTTON_CONFIGS: Record<string, ButtonConfig> = {
	// Error recovery states - user must take action
	api_req_failed: {
		sendingDisabled: true,
		enableButtons: true,
		primaryTextKey: "buttons.retry",
		secondaryTextKey: "buttons.startNewTask",
		primaryAction: "retry",
		secondaryAction: "new_task",
	},
	mistake_limit_reached: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.proceedAnyways",
		secondaryTextKey: "buttons.startNewTask",
		primaryAction: "proceed",
		secondaryAction: "new_task",
	},

	// Tool approval states - most common during task execution
	tool_approve: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.approve",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},
	tool_save: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.save",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},

	// Command execution states
	command: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.runCommand",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},
	command_output: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.proceedWhileRunning",
		secondaryTextKey: undefined,
		primaryAction: "proceed",
		secondaryAction: undefined,
	},

	// Browser and external tool states
	browser_action_launch: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.approve",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},
	use_mcp_server: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.approve",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},
	use_subagents: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.approve",
		secondaryTextKey: "buttons.reject",
		primaryAction: "approve",
		secondaryAction: "reject",
		explainable: true,
	},
	followup: {
		sendingDisabled: false,
		enableButtons: false,
		primaryTextKey: undefined,
		secondaryTextKey: undefined,
		primaryAction: undefined,
		secondaryAction: undefined,
	},
	plan_mode_respond: {
		sendingDisabled: false,
		enableButtons: false,
		primaryTextKey: undefined,
		secondaryTextKey: undefined,
		primaryAction: undefined,
		secondaryAction: undefined,
	},

	// Task lifecycle states
	completion_result: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.startNewTask",
		secondaryTextKey: undefined,
		primaryAction: "new_task",
		secondaryAction: undefined,
	},
	resume_task: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.resumeTask",
		secondaryTextKey: undefined,
		primaryAction: "proceed",
		secondaryAction: undefined,
	},
	resume_completed_task: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.startNewTask",
		secondaryTextKey: undefined,
		primaryAction: "new_task",
		secondaryAction: undefined,
	},
	new_task: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.startNewTaskWithContext",
		secondaryTextKey: undefined,
		primaryAction: "new_task",
		secondaryAction: undefined,
	},

	// Utility states
	condense: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.condenseConversation",
		secondaryTextKey: undefined,
		primaryAction: "utility",
		secondaryAction: undefined,
	},
	report_bug: {
		sendingDisabled: false,
		enableButtons: true,
		primaryTextKey: "buttons.reportGithubIssue",
		secondaryTextKey: undefined,
		primaryAction: "utility",
		secondaryAction: undefined,
	},

	// Streaming/partial states - disable interaction during streaming
	partial: {
		sendingDisabled: true,
		enableButtons: true,
		primaryTextKey: undefined,
		secondaryTextKey: "buttons.cancel",
		primaryAction: undefined,
		secondaryAction: "cancel",
	},

	// Default states
	default: {
		sendingDisabled: false,
		enableButtons: false,
		primaryTextKey: undefined,
		secondaryTextKey: undefined,
		primaryAction: undefined,
		secondaryAction: undefined,
	},
	api_req_active: {
		sendingDisabled: true,
		enableButtons: true,
		primaryTextKey: undefined,
		secondaryTextKey: "buttons.cancel",
		primaryAction: undefined,
		secondaryAction: "cancel",
	},
}

const errorTypes = ["api_req_failed", "mistake_limit_reached"]

/**
 * 08 #280：当前消息是否该显示「解释」按钮。
 * 只看 BUTTON_CONFIGS 的 explainable 位——partial（流式半截）与非审批卡片自然为 false，
 * 宿主侧解释请求是纯旁路（不碰任务消息流，KB 12 §12.37）。
 */
export function isExplainableAsk(message: ClineMessage | undefined): boolean {
	if (!message) {
		return false
	}
	return getButtonConfig(message).explainable === true
}

/**
 * Determines button configuration based on message type and state
 * This is the single source of truth used by both ActionButtons and useMessageHandlers
 */
export function getButtonConfig(message: ClineMessage | undefined, _mode: Mode = "act"): ButtonConfig {
	if (!message) {
		return BUTTON_CONFIGS.default
	}

	const isStreaming = message.partial === true
	const isError = message?.ask ? errorTypes.includes(message.ask) : false

	// Special case: command_output should show "Proceed While Running" button even while streaming
	// This allows terminal output to stream while still showing the action button
	if (message.type === "ask" && message.ask === "command_output") {
		return BUTTON_CONFIGS.command_output
	}

	// Handle partial/streaming messages first (most common during task execution)
	// This must be checked before any other conditions to ensure streaming state takes precedence
	if (isStreaming && !isError) {
		return BUTTON_CONFIGS.partial
	}

	// Handle ask messages (user interaction required)
	if (message.type === "ask") {
		switch (message.ask) {
			// Error recovery states
			case "api_req_failed":
				return BUTTON_CONFIGS.api_req_failed
			case "mistake_limit_reached":
				return BUTTON_CONFIGS.mistake_limit_reached

			// Tool approval (most common)
			case "tool": {
				// Only parse JSON if we need to determine save vs approve
				try {
					const tool = JSON.parse(message.text || "{}") as ClineSayTool
					if (tool.tool === "editedExistingFile" || tool.tool === "newFileCreated" || tool.tool === "fileDeleted") {
						return BUTTON_CONFIGS.tool_save
					}
				} catch {
					// Fall through to default tool approval
				}
				return BUTTON_CONFIGS.tool_approve
			}

			// Command execution
			case "command":
				return BUTTON_CONFIGS.command
			case "command_output":
				return BUTTON_CONFIGS.command_output

			// Standard approvals
			case "followup":
				return BUTTON_CONFIGS.followup
			case "browser_action_launch":
				return BUTTON_CONFIGS.browser_action_launch
			case "use_mcp_server":
				return BUTTON_CONFIGS.use_mcp_server
			case "use_subagents":
				return BUTTON_CONFIGS.use_subagents
			case "plan_mode_respond":
				return BUTTON_CONFIGS.plan_mode_respond

			// Task lifecycle
			case "completion_result":
				return BUTTON_CONFIGS.completion_result
			case "resume_task":
				return BUTTON_CONFIGS.resume_task
			case "resume_completed_task":
				return BUTTON_CONFIGS.resume_completed_task
			case "new_task":
				return BUTTON_CONFIGS.new_task

			// Utility
			case "condense":
				return BUTTON_CONFIGS.condense
			case "report_bug":
				return BUTTON_CONFIGS.report_bug

			default:
				return BUTTON_CONFIGS.tool_approve
		}
	}

	// Handle say messages (typically don't require buttons except in special cases)
	if (message.type === "say" && message.say === "api_req_started") {
		return BUTTON_CONFIGS.api_req_active
	}

	// Special case: command_output say messages should show "Proceed While Running" button
	// This allows terminal output to stream while still showing the action button
	if (message.type === "say" && message.say === "command_output") {
		return BUTTON_CONFIGS.command_output
	}

	return BUTTON_CONFIGS.partial
}

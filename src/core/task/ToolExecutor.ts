import { ApiHandler } from "@core/api"
import { FileContextTracker } from "@core/context/context-tracking/FileContextTracker"
import { getHookModelContext } from "@core/hooks/hook-model-context"
import { getHooksEnabledSafe } from "@core/hooks/hooks-utils"
import { ClineIgnoreController } from "@core/ignore/ClineIgnoreController"
import { recordAudit } from "@core/logging/auditLog"
import { CommandPermissionController } from "@core/permissions"
import { DiffViewProvider } from "@integrations/editor/DiffViewProvider"
import type { CommandExecutionOptions } from "@integrations/terminal"
import { McpHub } from "@services/mcp/McpHub"
import { ClineAsk, ClineSay } from "@shared/ExtensionMessage"
import { ClineContent } from "@shared/messages/content"
import { Logger } from "@shared/services/Logger"
import { ClineDefaultTool, toolUseNames } from "@shared/tools"
import { ClineAskResponse } from "@shared/WebviewMessage"
import { isParallelToolCallingEnabled } from "@/utils/model-utils"
import { ToolUse } from "../assistant-message"
import { ContextManager } from "../context/context-management/ContextManager"
import { formatResponse } from "../prompts/responses"
import { StateManager } from "../storage/StateManager"
import { WorkspaceRootManager } from "../workspace"
import { ToolResponse } from "."
import { buildToolParamSnapshot, buildUnclosedTagFailureMessage, findDialectResidueParam } from "./dialect-guard"
import {
	checkRepeatedToolCall,
	extractApplyPatchPaths,
	invalidateRepeatWindowForPath,
	LOOP_DETECTION_SOFT_THRESHOLD,
	readDedupeKey,
	shouldEscalateLoop,
	toolCallSignature,
} from "./loop-detection"
import { MessageStateHandler } from "./message-state"
import { TaskState } from "./TaskState"
import {
	type CommandExecutionMeta,
	commandOutcomeFromMeta,
	outcomeFromToolResponse,
	type ToolExecutionResult,
} from "./tool-outcome"
import { AutoApprove } from "./tools/autoApprove"
import { IPartialBlockHandler, ToolExecutorCoordinator } from "./tools/ToolExecutorCoordinator"
import { ToolValidator } from "./tools/ToolValidator"
import { TaskConfig, validateTaskConfig } from "./tools/types/TaskConfig"
import { createUIHelpers } from "./tools/types/UIHelpers"
import { noteAdvisorToolStepAndMaybeReview } from "./tools/utils/advisor"
import { aiApprovalAuditDetail } from "./tools/utils/aiApprovalCore"
import { ToolDisplayUtils } from "./tools/utils/ToolDisplayUtils"
import { ToolResultUtils } from "./tools/utils/ToolResultUtils"

// Tools that change file contents. A successful call invalidates the repetition
// history for the touched path (see invalidateRepeatWindowForPath).
const FILE_MUTATING_TOOLS = new Set<string>([ClineDefaultTool.FILE_NEW, ClineDefaultTool.FILE_EDIT, ClineDefaultTool.APPLY_PATCH])

export function canonicalizeAttemptCompletionParams(block: ToolUse): boolean {
	if (block.name === ClineDefaultTool.ATTEMPT && !block.params?.result && typeof block.params?.response === "string") {
		block.params.result = block.params.response
		return true
	}

	return false
}

export class ToolExecutor {
	private autoApprover: AutoApprove
	private coordinator: ToolExecutorCoordinator

	// Auto-approval methods using the AutoApprove class
	private shouldAutoApproveTool(toolName: ClineDefaultTool): boolean | [boolean, boolean] {
		return this.autoApprover.shouldAutoApproveTool(toolName)
	}

	private async shouldAutoApproveToolWithPath(
		blockname: ClineDefaultTool,
		autoApproveActionpath: string | undefined,
	): Promise<boolean> {
		return this.autoApprover.shouldAutoApproveToolWithPath(blockname, autoApproveActionpath)
	}

	constructor(
		// Core Services & Managers
		private taskState: TaskState,
		private messageStateHandler: MessageStateHandler,
		// era harness（D4，2026-10-25）：改取 getter——Controller 切 provider 时会直接替换
		// task.api（controller/index.ts 四处 `task.api = buildApiHandler(...)`），构造期捕获的
		// 引用从此失联，审计里会拼出「provider=free + model=旧模型」的嵌合记录（08 #46 实锤）。
		private getApi: () => ApiHandler,
		private diffViewProvider: DiffViewProvider,
		private mcpHub: McpHub,
		private fileContextTracker: FileContextTracker,
		private clineIgnoreController: ClineIgnoreController,
		private commandPermissionController: CommandPermissionController,
		private contextManager: ContextManager,
		private stateManager: StateManager,

		// Configuration & Settings

		private cwd: string,
		private taskId: string,
		private ulid: string,
		private vscodeTerminalExecutionMode: "vscodeTerminal" | "backgroundExec",

		// Workspace Management
		private workspaceManager: WorkspaceRootManager | undefined,
		private isMultiRootEnabled: boolean,

		// Callbacks to the Task (Entity)
		private say: (
			type: ClineSay,
			text?: string,
			images?: string[],
			files?: string[],
			partial?: boolean,
		) => Promise<number | undefined>,
		private ask: (
			type: ClineAsk,
			text?: string,
			partial?: boolean,
		) => Promise<{
			response: ClineAskResponse
			text?: string
			images?: string[]
			files?: string[]
		}>,
		private saveCheckpoint: (isAttemptCompletionMessage?: boolean, completionMessageTs?: number) => Promise<void>,
		private sayAndCreateMissingParamError: (toolName: ClineDefaultTool, paramName: string, relPath?: string) => Promise<any>,
		private removeLastPartialMessageIfExistsWithType: (type: "ask" | "say", askOrSay: ClineAsk | ClineSay) => Promise<void>,
		private executeCommandTool: (
			command: string,
			timeoutSeconds: number | undefined,
			options?: CommandExecutionOptions,
		) => Promise<[boolean, any, CommandExecutionMeta?]>,
		private cancelRunningCommandTool: () => Promise<boolean>,
		private doesLatestTaskCompletionHaveNewChanges: () => Promise<boolean>,
		private updateFCListFromToolResponse: (taskProgress: string | undefined) => Promise<void>,
		private switchToActMode: () => Promise<boolean>,
		private cancelTask: () => Promise<void>,

		// Atomic hook state helpers from Task
		private setActiveHookExecution: (hookExecution: NonNullable<typeof taskState.activeHookExecution>) => Promise<void>,
		private clearActiveHookExecution: () => Promise<void>,
		private getActiveHookExecution: () => Promise<typeof taskState.activeHookExecution>,
		private runUserPromptSubmitHook: (
			userContent: ClineContent[],
			context: "initial_task" | "resume" | "feedback",
		) => Promise<{ cancel?: boolean; wasCancelled?: boolean; contextModification?: string; errorMessage?: string }>,
	) {
		this.autoApprover = new AutoApprove(this.stateManager)

		// Initialize the coordinator and register all tool handlers
		this.coordinator = new ToolExecutorCoordinator()
		this.registerToolHandlers()
	}

	// Create a properly typed TaskConfig object for handlers
	// NOTE: modifying this object in the tool handlers is okay since these are all references to the singular ToolExecutor instance's variables.
	private asToolConfig(): TaskConfig {
		const config: TaskConfig = {
			taskId: this.taskId,
			ulid: this.ulid,
			mode: this.stateManager.getGlobalSettingsKey("mode"),
			strictPlanModeEnabled: this.stateManager.getGlobalSettingsKey("strictPlanModeEnabled"),
			yoloModeToggled: this.stateManager.getGlobalSettingsKey("yoloModeToggled"),
			doubleCheckCompletionEnabled: this.stateManager.getGlobalSettingsKey("doubleCheckCompletionEnabled"),
			vscodeTerminalExecutionMode: this.vscodeTerminalExecutionMode,
			enableParallelToolCalling: this.isParallelToolCallingEnabled(),
			isSubagentExecution: false,
			cwd: this.cwd,
			workspaceManager: this.workspaceManager,
			isMultiRootEnabled: this.isMultiRootEnabled,
			taskState: this.taskState,
			messageState: this.messageStateHandler,
			api: this.getApi(),
			autoApprovalSettings: this.stateManager.getGlobalSettingsKey("autoApprovalSettings"),
			autoApprover: this.autoApprover,
			focusChainSettings: this.stateManager.getGlobalSettingsKey("focusChainSettings"),
			services: {
				mcpHub: this.mcpHub,
				diffViewProvider: this.diffViewProvider,
				fileContextTracker: this.fileContextTracker,
				clineIgnoreController: this.clineIgnoreController,
				commandPermissionController: this.commandPermissionController,
				contextManager: this.contextManager,
				stateManager: this.stateManager,
			},
			callbacks: {
				say: this.say,
				ask: this.ask,
				saveCheckpoint: this.saveCheckpoint,
				postStateToWebview: async () => {},
				reinitExistingTaskFromId: async () => {},
				cancelTask: this.cancelTask,
				updateTaskHistory: async () => [],
				executeCommandTool: this.executeCommandTool,
				cancelRunningCommandTool: this.cancelRunningCommandTool,
				doesLatestTaskCompletionHaveNewChanges: this.doesLatestTaskCompletionHaveNewChanges,
				updateFCListFromToolResponse: this.updateFCListFromToolResponse,
				sayAndCreateMissingParamError: this.sayAndCreateMissingParamError,
				removeLastPartialMessageIfExistsWithType: this.removeLastPartialMessageIfExistsWithType,
				shouldAutoApproveTool: this.shouldAutoApproveTool.bind(this),
				shouldAutoApproveToolWithPath: this.shouldAutoApproveToolWithPath.bind(this),
				switchToActMode: this.switchToActMode,
				setActiveHookExecution: this.setActiveHookExecution,
				clearActiveHookExecution: this.clearActiveHookExecution,
				getActiveHookExecution: this.getActiveHookExecution,
				runUserPromptSubmitHook: this.runUserPromptSubmitHook,
			},
			coordinator: this.coordinator,
		}

		// Validate the config at runtime to catch any missing properties
		validateTaskConfig(config)
		return config
	}

	/**
	 * Register all tool handlers with the coordinator
	 */
	private registerToolHandlers(): void {
		const validator = new ToolValidator(this.clineIgnoreController)
		// Register all tools via toolUseNames
		for (const tool of toolUseNames) {
			this.coordinator.registerByName(tool, validator)
		}
	}

	/**
	 * Main entry point for tool execution - called by Task class
	 */
	public async executeTool(block: ToolUse): Promise<void> {
		// 流式分片（partial）只用于渲染 UI：一次真实调用会触发几十次，且参数字路是半截的。
		// 在这里记账会把「读过几次、命中几次」彻底冲成噪声，所以只对完整块记账。
		if (block.partial) {
			await this.execute(block)
			return
		}

		const startedAt = Date.now()
		const model = this.auditModelInfo()
		// era harness（08 #289，#297 B5）：判词读取与清空移到 try 之前——工具抛异常时
		// 判词也要并进 error 事件的 detail，否则「审查放行了但工具炸了」在诊断包里变成无头案。
		const aiMeta = this.taskState.lastAiApprovalMeta
		this.taskState.lastAiApprovalMeta = undefined
		const aiDetail = aiApprovalAuditDetail(aiMeta)

		try {
			const result = await this.execute(block)
			// era harness（D3，2026-10-25）：read_file 缓存命中元数据由 handler 经 taskState
			// 传入，这里单点并入审计并清空——同一次调用只写一条事件（此前两条间隔 ~200ms）。
			const readMeta = block.name === ClineDefaultTool.FILE_READ ? this.taskState.readToolAuditMeta : undefined
			this.taskState.readToolAuditMeta = undefined
			recordAudit({
				event: "tool",
				taskId: this.taskId,
				turn: this.taskState.apiRequestCount,
				tool: block.name,
				...this.auditTarget(block),
				outcome: result.outcome,
				ms: Date.now() - startedAt,
				message: result.message,
				snapshot: result.snapshot,
				suspect: result.suspect || undefined,
				cacheHit: readMeta?.cacheHit,
				readCount: readMeta?.readCount,
				detail: aiDetail,
				...model,
			})
		} catch (error) {
			recordAudit({
				event: "tool",
				taskId: this.taskId,
				turn: this.taskState.apiRequestCount,
				tool: block.name,
				...this.auditTarget(block),
				outcome: "error",
				ms: Date.now() - startedAt,
				message: error instanceof Error ? error.message : String(error),
				detail: aiDetail,
				...model,
			})
			throw error
		}
	}

	/** 审计用的 provider/model；任何一项拿不到就不写，绝不影响任务。 */
	private auditModelInfo(): { provider?: string; model?: string } {
		try {
			// #205：优先用请求时快照——免费池每轮换模型，实时设置会把 tool 事件
			// 记成「下一轮的模型」，与同 turn 的 api/usage 对不上（诊断包无法归因）。
			const snapshot = this.taskState.lastRequestProviderInfo
			if (snapshot?.provider && snapshot?.model) {
				return { provider: snapshot.provider, model: snapshot.model }
			}
			const apiConfig = this.stateManager.getApiConfiguration()
			const mode = this.stateManager.getGlobalSettingsKey("mode")
			const provider = (mode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider) as string
			return { provider: provider || undefined, model: this.getApi().getModel().id }
		} catch {
			return {}
		}
	}

	/** 从工具参数里取可审计的元数据（不取命令全文、不取文件正文）。 */
	private auditTarget(block: ToolUse): {
		target?: string
		range?: [number, number]
		query?: string
		pattern?: string
		dedupeKey?: string
	} {
		const params = block.params ?? {}
		const target = params.path ?? params.url
		const startLine = params.start_line ? Number.parseInt(params.start_line, 10) : undefined
		const endLine = params.end_line ? Number.parseInt(params.end_line, 10) : undefined
		const range: [number, number] | undefined =
			startLine !== undefined && endLine !== undefined && !Number.isNaN(startLine) && !Number.isNaN(endLine)
				? [startLine, endLine]
				: undefined

		return {
			target: target || undefined,
			range,
			query: params.regex || undefined,
			pattern: params.file_pattern || undefined,
			dedupeKey:
				target && block.name === ClineDefaultTool.FILE_READ ? readDedupeKey(target, startLine, endLine) : undefined,
		}
	}

	/**
	 * Handles errors during tool execution.
	 *
	 * Logs the error, displays it to the user via the UI, and adds an error
	 * result to the conversation context so the AI can see what went wrong.
	 *
	 * @param action Description of what was being attempted (e.g., "executing read_file")
	 * @param error The error that occurred
	 * @param block The tool use block that caused the error
	 */
	private async handleError(action: string, error: Error, block: ToolUse): Promise<string> {
		const errorString = `Error ${action}: ${error.message}`
		await this.say("error", errorString)

		// Create error response for the tool
		const errorResponse = formatResponse.toolError(errorString)
		this.pushToolResult(errorResponse, block)

		// 返回值给 execute()：错误已在內部被吃成 toolError，不冒泡，审计只能靠这个结果。
		return errorString
	}

	/**
	 * Pushes a tool result to the user message content.
	 *
	 * This is a critical method that:
	 * - Formats the tool result appropriately for the API
	 * - Adds it to the conversation context
	 * - Marks that a tool has been used in this turn
	 *
	 * @param content The tool response content to add
	 * @param block The tool use block that generated this result
	 */
	private pushToolResult = (content: ToolResponse, block: ToolUse) => {
		// Use the ToolResultUtils to properly format and push the tool result
		ToolResultUtils.pushToolResult(
			content,
			block,
			this.taskState.userMessageContent,
			(block: ToolUse) => ToolDisplayUtils.getToolDescription(block),
			this.coordinator,
			this.taskState.toolUseIdMap,
		)
		// Mark that a tool has been used (only matters when parallel tool calling is disabled)
		if (!this.isParallelToolCallingEnabled()) {
			this.taskState.didAlreadyUseTool = true
		}
	}

	/**
	 * Check if parallel tool calling is enabled.
	 * Parallel tool calling is enabled if:
	 * 1. User has enabled it in settings, OR
	 * 2. The current model/provider supports native tool calling and handles parallel tools well
	 */
	private isParallelToolCallingEnabled(): boolean {
		const enableParallelSetting = this.stateManager.getGlobalSettingsKey("enableParallelToolCalling")
		const model = this.getApi().getModel()
		const apiConfig = this.stateManager.getApiConfiguration()
		const mode = this.stateManager.getGlobalSettingsKey("mode")
		const providerId = (mode === "plan" ? apiConfig.planModeApiProvider : apiConfig.actModeApiProvider) as string
		return isParallelToolCallingEnabled(enableParallelSetting, { providerId, model, mode })
	}

	/**
	 * Tools that are restricted in plan mode and can only be used in act mode
	 */
	private static readonly PLAN_MODE_RESTRICTED_TOOLS: ClineDefaultTool[] = [
		ClineDefaultTool.FILE_NEW,
		ClineDefaultTool.FILE_EDIT,
		ClineDefaultTool.NEW_RULE,
		ClineDefaultTool.APPLY_PATCH,
	]

	/**
	 * Execute a tool through the coordinator if it's registered.
	 *
	 * This is the main entry point for tool execution, called by the Task class.
	 * It handles:
	 * - Checking if the tool is registered with the coordinator
	 * - Validating tool execution is allowed (not rejected, not already used, etc.)
	 * - Enforcing plan mode restrictions on file modification tools
	 * - Delegating to partial or complete block handlers
	 * - Error handling and checkpointing
	 *
	 * @param block The tool use block to execute
	 * @returns 执行结果（outcome 供审计使用）；未注册的工具返回 ok
	 */
	private async execute(block: ToolUse): Promise<ToolExecutionResult> {
		// Note: MCP tool name transformation happens earlier in ToolUseHandler.getPartialToolUsesAsContent()
		// The toolUseIdMap is updated at the point of transformation in index.ts

		if (!this.coordinator.has(block.name)) {
			return { outcome: "ok" } // Tool not handled by coordinator
		}
		canonicalizeAttemptCompletionParams(block)

		const config = this.asToolConfig()

		try {
			// Check if user rejected a previous tool
			if (this.taskState.didRejectTool) {
				const reason = block.partial
					? "Tool was interrupted and not executed due to user rejecting a previous tool."
					: "Skipping tool due to user rejecting a previous tool."
				this.createToolRejectionMessage(block, reason)
				return { outcome: "denied", message: reason }
			}

			// Check if a tool has already been used in this message (only enforced when parallel tool calling is disabled)
			if (!this.isParallelToolCallingEnabled() && this.taskState.didAlreadyUseTool) {
				const alreadyUsedMessage = formatResponse.toolAlreadyUsed(block.name)
				this.taskState.userMessageContent.push({ type: "text", text: alreadyUsedMessage })
				return { outcome: "denied", message: alreadyUsedMessage }
			}

			// Logic for plan-mode tool call restrictions
			if (
				this.stateManager.getGlobalSettingsKey("strictPlanModeEnabled") &&
				this.stateManager.getGlobalSettingsKey("mode") === "plan" &&
				block.name &&
				this.isPlanModeToolRestricted(block.name)
			) {
				const errorMessage = `Tool '${block.name}' is not available in PLAN MODE. This tool is restricted to ACT MODE for file modifications. Only use tools available for PLAN MODE when in that mode.`
				await this.removeLastPartialMessageIfExistsWithType("say", "error")
				await this.say("error", errorMessage)
				// Only push the final error message when the streaming is done.
				if (!block.partial) {
					this.pushToolResult(formatResponse.toolError(errorMessage), block)
				}
				return { outcome: "denied", message: errorMessage }
			}

			// Handle partial blocks
			if (block.partial) {
				await this.handlePartialBlock(block, config)
				return { outcome: "ok" }
			}

			// Handle complete blocks
			return await this.handleCompleteBlock(block, config)
		} catch (error) {
			const message = await this.handleError(`executing ${block.name}`, error as Error, block)
			return { outcome: "error", message }
		}
	}

	/**
	 * Check if a tool is restricted in plan mode.
	 *
	 * In strict plan mode, file modification tools (write_to_file, editedExistingFile, etc.)
	 * are blocked. The AI must switch to Act mode to use these tools.
	 *
	 * @param toolName The name of the tool to check
	 * @returns true if the tool is restricted in plan mode, false otherwise
	 */
	private isPlanModeToolRestricted(toolName: ClineDefaultTool): boolean {
		return ToolExecutor.PLAN_MODE_RESTRICTED_TOOLS.includes(toolName)
	}

	/**
	 * Create a tool rejection message and add it to user message content.
	 *
	 * Used when a tool cannot be executed (e.g., user rejected a previous tool,
	 * tool was interrupted, etc.). Adds a text message to the conversation explaining
	 * why the tool was not executed.
	 *
	 * @param block The tool use block that was rejected
	 * @param reason Human-readable explanation of why the tool was rejected
	 */
	private createToolRejectionMessage(block: ToolUse, reason: string): void {
		this.taskState.userMessageContent.push({
			type: "text",
			text: `${reason} ${ToolDisplayUtils.getToolDescription(block, this.coordinator)}`,
		})
	}

	/**
	 * Adds hook context modification to the conversation if provided.
	 * Parses the context to extract type prefix and formats as XML.
	 *
	 * @param contextModification The context string from the hook output
	 * @param source The hook source name ("PreToolUse" or "PostToolUse")
	 */
	private addHookContextToConversation(contextModification: string | undefined, source: string): void {
		if (!contextModification) {
			return
		}

		const contextText = contextModification.trim()
		if (!contextText) {
			return
		}

		// Extract context type from first line if specified (e.g., "WORKSPACE_RULES: ...")
		const lines = contextText.split("\n")
		const firstLine = lines[0]
		let contextType = "general"
		let content = contextText

		// Check if first line specifies a type: "TYPE: content"
		const typeMatchRegex = /^([A-Z_]+):\s*(.*)/
		const typeMatch = typeMatchRegex.exec(firstLine)
		if (typeMatch) {
			contextType = typeMatch[1].toLowerCase()
			const remainingLines = lines.slice(1).filter((l: string) => l.trim())
			content = typeMatch[2] ? [typeMatch[2], ...remainingLines].join("\n") : remainingLines.join("\n")
		}

		const hookContextBlock = {
			type: "text" as const,
			text: `<hook_context source="${source}" type="${contextType}">\n${content}\n</hook_context>`,
		}

		this.taskState.userMessageContent.push(hookContextBlock)
	}

	/**
	 * Runs the PostToolUse hook after tool execution.
	 * This is extracted from handleCompleteBlock to eliminate code duplication
	 * between success and error paths.
	 *
	 * @param block The tool use block that was executed
	 * @param toolResult The result from the tool execution
	 * @param executionSuccess Whether the tool executed successfully
	 * @param executionStartTime The timestamp when tool execution started
	 * @returns true if hook requested cancellation, false otherwise
	 */
	private async runPostToolUseHook(
		block: ToolUse,
		toolResult: any,
		executionSuccess: boolean,
		executionStartTime: number,
		hooksEnabled: boolean,
	): Promise<boolean> {
		const { executeHook } = await import("../hooks/hook-executor")

		const executionTimeMs = Date.now() - executionStartTime

		const postToolResult = await executeHook({
			hookName: "PostToolUse",
			hookInput: {
				postToolUse: {
					toolName: block.name,
					parameters: block.params,
					result: typeof toolResult === "string" ? toolResult : JSON.stringify(toolResult),
					success: executionSuccess,
					executionTimeMs,
				},
			},
			isCancellable: true,
			say: this.say,
			setActiveHookExecution: this.setActiveHookExecution,
			clearActiveHookExecution: this.clearActiveHookExecution,
			messageStateHandler: this.messageStateHandler,
			taskId: this.taskId,
			hooksEnabled,
			model: getHookModelContext(this.getApi(), this.stateManager),
			toolName: block.name,
		})

		// Handle cancellation request
		if (postToolResult.cancel === true) {
			const errorMessage = postToolResult.errorMessage || "Hook requested task cancellation"
			await this.say("error", errorMessage)
			return true
		}

		// Add context modification to the conversation if provided
		if (postToolResult.contextModification) {
			this.addHookContextToConversation(postToolResult.contextModification, "PostToolUse")
		}

		return false
	}

	/**
	 * Handle partial block streaming UI updates.
	 *
	 * During streaming API responses, the AI sends partial tool use blocks as they're
	 * generated. This method updates the UI to show the tool being constructed in real-time.
	 *
	 * NOTE: This is ONLY for UI updates. No tool results are pushed to the conversation
	 * during partial block handling. The complete block handler will add the final result.
	 *
	 * @param block The partial tool use block with incomplete parameters
	 * @param config The task configuration containing all necessary context
	 */
	private async handlePartialBlock(block: ToolUse, config: TaskConfig): Promise<void> {
		// NOTE: We don't push tool results in partial blocks because this is only for UI streaming.
		// The ToolExecutor will handle pushToolResult() when the complete block is processed.
		// This maintains separation of concerns: partial = UI updates, complete = final state changes.
		const handler = this.coordinator.getHandler(block.name)

		// Check if handler supports partial blocks with proper typing
		if (handler && "handlePartialBlock" in handler) {
			const uiHelpers = createUIHelpers(config)
			const partialHandler = handler as IPartialBlockHandler
			await partialHandler.handlePartialBlock(block, uiHelpers)
		}
	}

	/**
	 * Handle complete block execution.
	 *
	 * This is the main execution flow for a tool:
	 * 1. Execute the actual tool (tool handlers now run PreToolUse hooks post-approval)
	 * 2. Run PostToolUse hooks (if enabled) - cannot block, only observe
	 * 3. Add hook context modifications to the conversation
	 * 4. Update focus chain tracking
	 *
	 * Note: PreToolUse hooks are now executed by individual tool handlers after approval
	 * and before the actual tool operation. This provides better UX as approval dialogs
	 * appear immediately without hook execution delay.
	 *
	 * PostToolUse hooks are for observation/logging only and cannot block.
	 *
	 * @param block The complete tool use block with all parameters
	 * @param config The task configuration containing all necessary context
	 */
	private async handleCompleteBlock(block: ToolUse, config: any): Promise<ToolExecutionResult> {
		// Check abort flag at the very start to prevent execution after cancellation
		if (this.taskState.abort) {
			return { outcome: "cancelled", message: "aborted before execution" }
		}

		// era harness（2026-10-25 修复目标升级，08 #45）：污染值不得静默执行——定位类参数
		// 带方言残片时拒绝执行。msg9 实弹取证：file_pattern 带 DSML 残片仍 outcome ok，
		// rg 得 "Found 0 results"，模型误信空结果继续推进，比缺参红字更危险。
		// 报错指名污染参数（模型下轮自纠），审计附参数快照（诊断包可见完整残片形状）。
		const pollutedParam = findDialectResidueParam(block.params)
		if (pollutedParam) {
			config.taskState.consecutiveMistakeCount++
			// 08 #239：本防线在 handler 之前执行，畸形标签残片会先被它拦下；若只把专用归因写在
			// SearchFilesToolHandler 里，模型端到端永远看不到「疑似工具标签未闭合」。故命中标签残片时
			// 在这里复用同一单源归因（已 scrub 的参数快照 + 正确写法示例），其余 DSML 残片沿用 #45 通用文案。
			// review 修订：本 message 直推模型/UI、不过 serializeAuditEntry，故脱敏在
			// buildUnclosedTagFailureMessage 生成处就完成，不能依赖 audit 层兜底。
			// 传入 pollutedParam 钉住「被拦的就是被归因的那个参数」，避免多参数同时污染时又指错方向。
			const message =
				buildUnclosedTagFailureMessage(block.params, pollutedParam) ??
				`Invalid '${pollutedParam}' for ${block.name}: the value contains unresolved tool-call dialect markup (DSML delimiters or stray parameter tags). The tool was NOT executed because a polluted value could silently corrupt the operation (e.g. a search returning misleading empty results). Re-issue the call with clean plain-text values.`
			await this.say(
				"error",
				`era harness tried to use ${block.name} with dialect residue in parameter '${pollutedParam}'. Blocked to prevent silent corruption. Retrying...`,
			)
			// #45 原防线只 say("error")（UI 通知），未回 tool_result：模型拿不到归因，只能靠连续犯错
			// 熔断兜底。这里按 plan-mode 分支的既有写法补推 toolError，让模型下一轮就能一步改对。
			this.pushToolResult(formatResponse.toolError(message), block)
			return { outcome: "error", message, snapshot: buildToolParamSnapshot(block.params) }
		}

		const hooksEnabled = getHooksEnabledSafe(this.stateManager.getGlobalSettingsKey("hooksEnabled"))

		// Track if we need to cancel after hooks complete
		let shouldCancelAfterHook = false

		let executionSuccess = true
		let toolResult: any = null
		let toolWasExecuted = false
		let toolOutcome: ToolExecutionResult = { outcome: "ok" }
		const executionStartTime = Date.now()

		try {
			// Final abort check immediately before tool execution
			if (this.taskState.abort) {
				return { outcome: "cancelled", message: "aborted before execution" }
			}

			// Execute the actual tool
			toolResult = await this.coordinator.execute(config, block)
			toolWasExecuted = true
			this.pushToolResult(toolResult, block)

			// handler 正常 resolve 的 toolError / 用户拒绝也算失败，只有抛异常会被 catch 看到
			toolOutcome = outcomeFromToolResponse(toolResult)

			// 08 #238：命令结果的结构化元数据由 handler 经 taskState 透传（照 readToolAuditMeta 的
			// 写入/消费/清空模式），在这里单点叠加成审计 outcome；读取后立即清空，避免串到下一次调用。
			if (block.name === ClineDefaultTool.BASH) {
				// 清理统一放在 finally：abort / 异常等路径也不会残留到下一次调用。
				toolOutcome = commandOutcomeFromMeta(this.taskState.lastCommandMeta, toolOutcome)
			}

			// A successful edit changes the file's content, so earlier reads of it are no
			// longer "the same content" — forget them to avoid suppressing a legitimate re-read.
			// 被拒绝/失败的写没有改动文件，不能清读历史，否则等于白送模型一次全文重读。
			if (FILE_MUTATING_TOOLS.has(block.name) && toolOutcome.outcome === "ok") {
				if (block.name === ClineDefaultTool.APPLY_PATCH) {
					// apply_patch 没有 path 参数，受影响路径只能从 patch 文本里取；
					// 不解析它的话「读 → patch → 读」循环会被误判成重复读。
					for (const patchedPath of extractApplyPatchPaths(block.params?.input)) {
						invalidateRepeatWindowForPath(this.taskState, patchedPath)
					}
				} else {
					invalidateRepeatWindowForPath(this.taskState, block.params?.path)
				}
			}

			// 顾问（proactive 模式）：累计助手步，达到间隔即自动审阅并把建议注入下一轮。
			// 开关关 / tool 模式 / 子代理 / advisor 与 attempt_completion 自身都在函数内直接返回。
			if (!this.taskState.abort && block.name !== ClineDefaultTool.ADVISOR && block.name !== ClineDefaultTool.ATTEMPT) {
				try {
					await noteAdvisorToolStepAndMaybeReview(config, block.name)
				} catch (error) {
					Logger.warn(`[advisor] proactive review failed: ${error}`)
				}
			}

			// --- Repeated tool call loop detection ---
			// Must run BEFORE updating lastToolName/lastToolParams so we compare
			// against the previous call's values, not the current one.
			const currentSignature = toolCallSignature(block.params, block.name)
			const loopCheck = checkRepeatedToolCall(this.taskState, block.name, currentSignature)

			if (loopCheck.softWarning) {
				this.taskState.userMessageContent.push({
					type: "text",
					text: formatResponse.repeatedToolCall(
						block.name,
						Math.max(loopCheck.windowCount, LOOP_DETECTION_SOFT_THRESHOLD),
						block.name === ClineDefaultTool.FILE_READ
							? "The same file+range has been read repeatedly: continue from the content you already have, or read a different start_line/end_line."
							: undefined,
					),
				})
			}

			// 已降级成 [SAME CONTENT] 的读不按第 5 次判死（yolo 下会直接把任务 fail 掉），
			// 延后到**同一区间第 8 次读**；判据见 shouldEscalateLoop。
			const escalate = shouldEscalateLoop({
				hardEscalation: loopCheck.hardEscalation,
				toolName: block.name,
				response: toolResult,
			})
			if (escalate) {
				this.taskState.consecutiveMistakeCount = this.stateManager.getGlobalSettingsKey("maxConsecutiveMistakes")
				// 标记熔断来源：用户点「仍然继续」时据此注入换策略提示（task/index.ts），
				// 否则只重置计数会回到同一个死循环。
				this.taskState.fuseArmedByLoopEscalation = true
			}

			// Update state AFTER comparison
			this.taskState.lastToolName = block.name
			this.taskState.lastToolParams = currentSignature

			// Check abort before running PostToolUse hook (success path)
			if (this.taskState.abort) {
				return toolOutcome
			}

			// Run PostToolUse hook for successful tool execution
			// Skip for attempt_completion since it marks task completion, not actual work
			if (hooksEnabled && block.name !== "attempt_completion") {
				const hookRequestedCancel = await this.runPostToolUseHook(
					block,
					toolResult,
					executionSuccess,
					executionStartTime,
					hooksEnabled, // always true here - already checked by caller
				)
				if (hookRequestedCancel) {
					await config.callbacks.cancelTask()
					shouldCancelAfterHook = true
				}
			}
		} catch (error) {
			executionSuccess = false
			toolResult = formatResponse.toolError(`Tool execution failed: ${error}`)

			// Check abort before running PostToolUse hook (error path)
			if (this.taskState.abort) {
				throw error
			}

			// Run PostToolUse hook for failed tool execution
			// Skip for attempt_completion since it marks task completion, not actual work
			if (toolWasExecuted && hooksEnabled && block.name !== "attempt_completion") {
				const hookRequestedCancel = await this.runPostToolUseHook(
					block,
					toolResult,
					executionSuccess,
					executionStartTime,
					hooksEnabled, // always true here - already checked by caller
				)
				if (hookRequestedCancel) {
					await config.callbacks.cancelTask()
					shouldCancelAfterHook = true
				}
			}

			// Re-throw the error after PostToolUse completes
			throw error
		} finally {
			// 08 #238（review 修订）：不论成功 / abort / pushToolResult 抛异常，BASH 的瞬时
			// meta 一律清空，避免残留被下一次工具调用误消费。读取发生在上面的成功路径，
			// 顺序上先读后清，不影响本次判定。
			if (block.name === ClineDefaultTool.BASH) {
				this.taskState.lastCommandMeta = undefined
			}
		}

		// Early return if hook requested cancellation
		if (shouldCancelAfterHook) {
			return toolOutcome
		}

		// Handle focus chain updates
		if (!block.partial && this.stateManager.getGlobalSettingsKey("focusChainSettings").enabled) {
			await this.updateFCListFromToolResponse(block.params.task_progress)
		}

		return toolOutcome
	}
}

import CheckpointTracker from "@integrations/checkpoints/CheckpointTracker"
import { EventEmitter } from "events"
import getFolderSize from "get-folder-size"
import Mutex from "p-mutex"
import { findLastIndex } from "@/shared/array"
import { combineApiRequests } from "@/shared/combineApiRequests"
import { combineCommandSequences } from "@/shared/combineCommandSequences"
import { ClineMessage } from "@/shared/ExtensionMessage"
import { getApiMetrics } from "@/shared/getApiMetrics"
import { HistoryItem } from "@/shared/HistoryItem"
import { ClineStorageMessage } from "@/shared/messages/content"
import { Logger } from "@/shared/services/Logger"
import { getCwd, getDesktopDir } from "@/utils/path"
import { ensureTaskDirectoryExists, saveApiConversationHistory, saveClineMessages } from "../storage/disk"
import { TaskState } from "./TaskState"

// Event types for clineMessages changes
export type ClineMessageChangeType = "add" | "update" | "delete" | "set"

export interface ClineMessageChange {
	type: ClineMessageChangeType
	/** The full array after the change */
	messages: ClineMessage[]
	/** The affected index (for add/update/delete) */
	index?: number
	/** The new/updated message (for add/update) */
	message?: ClineMessage
	/** The old message before change (for update/delete) */
	previousMessage?: ClineMessage
	/** The entire previous array (for set) */
	previousMessages?: ClineMessage[]
}

// Strongly-typed event emitter interface
export interface MessageStateHandlerEvents {
	clineMessagesChanged: [change: ClineMessageChange]
}

interface MessageStateHandlerParams {
	taskId: string
	ulid: string
	taskIsFavorited?: boolean
	updateTaskHistory: (historyItem: HistoryItem) => Promise<HistoryItem[]>
	taskState: TaskState
	checkpointManagerErrorMessage?: string
}

export class MessageStateHandler extends EventEmitter<MessageStateHandlerEvents> {
	private apiConversationHistory: ClineStorageMessage[] = []
	private clineMessages: ClineMessage[] = []
	private taskIsFavorited: boolean
	private checkpointTracker: CheckpointTracker | undefined
	private updateTaskHistory: (historyItem: HistoryItem) => Promise<HistoryItem[]>
	private taskId: string
	private ulid: string
	private taskState: TaskState

	// B2：流式预览的落盘合并窗口（KB 08 #308）。
	// 逐块 partial 更新原先每块都整份写 ui_messages.json + 重算历史，
	// 24KB 的会话刷 100 块就是 8MB 级写放大。这里把「纯预览文本变化」压到最多 1 次/800ms，
	// 任何非预览变化（状态位、工具结果、用户输入、审批、结束）仍立即落盘。
	private pendingSaveTimer: NodeJS.Timeout | undefined
	private static readonly PREVIEW_SAVE_INTERVAL_MS = 800

	/**
	 * 任务实例已注销（取消/结束）。
	 *
	 * 场景（KB 08 #311 R6）：800ms 合并窗口里还挂着一次写，此时任务被结束；
	 * 若不清掉，这次迟到写会把 ui_messages.json 连同历史条目重新落回磁盘，
	 * 而 saveClineMessages 内部是 `mkdir -p`——目录若已被删，会被「复活」。
	 *
	 * ⚠️ 只覆盖本窗口：另一个窗口删除本任务时，本实例收不到通知，仍可能写回一次。
	 * 彻底解决需要跨进程墓碑文件，本批不做（见 KB 08 #311）。
	 */
	private disposed = false

	/** 标记本实例已注销：取消挂起的合并写，之后的任何内部保存都不再落盘 */
	markDisposed(): void {
		this.disposed = true
		if (this.pendingSaveTimer) {
			clearTimeout(this.pendingSaveTimer)
			this.pendingSaveTimer = undefined
		}
	}

	// Mutex to prevent concurrent state modifications (RC-4)
	// Protects against data loss from race conditions when multiple
	// operations try to modify message state simultaneously
	// This follows the same pattern as Task.stateMutex for consistency
	private stateMutex = new Mutex()

	constructor(params: MessageStateHandlerParams) {
		super()
		this.taskId = params.taskId
		this.ulid = params.ulid
		this.taskState = params.taskState
		this.taskIsFavorited = params.taskIsFavorited ?? false
		this.updateTaskHistory = params.updateTaskHistory
	}

	/**
	 * Emit a clineMessagesChanged event with the change details
	 */
	private emitClineMessagesChanged(change: ClineMessageChange): void {
		this.emit("clineMessagesChanged", change)
	}

	setCheckpointTracker(tracker: CheckpointTracker | undefined) {
		this.checkpointTracker = tracker
	}

	/**
	 * Execute function with exclusive lock on message state
	 * Use this for ANY state modification to prevent race conditions
	 * This follows the same pattern as Task.withStateLock for consistency
	 */
	private async withStateLock<T>(fn: () => T | Promise<T>): Promise<T> {
		return await this.stateMutex.withLock(fn)
	}

	getApiConversationHistory(): ClineStorageMessage[] {
		return this.apiConversationHistory
	}

	setApiConversationHistory(newHistory: ClineStorageMessage[]): void {
		this.apiConversationHistory = newHistory
	}

	getClineMessages(): ClineMessage[] {
		return this.clineMessages
	}

	setClineMessages(newMessages: ClineMessage[]) {
		const previousMessages = this.clineMessages
		this.clineMessages = newMessages
		this.emitClineMessagesChanged({
			type: "set",
			messages: this.clineMessages,
			previousMessages,
		})
	}

	/**
	 * Internal method to save messages and update history (without mutex protection)
	 * This is used by methods that already hold the stateMutex lock
	 * Should NOT be called directly - use saveClineMessagesAndUpdateHistory() instead
	 */
	private async saveClineMessagesAndUpdateHistoryInternal(): Promise<void> {
		// R6：已注销的实例不得再落盘（含挂起的合并写补交）
		if (this.disposed) {
			return
		}
		try {
			await saveClineMessages(this.taskId, this.clineMessages)

			// combined as they are in ChatView
			const apiMetrics = getApiMetrics(combineApiRequests(combineCommandSequences(this.clineMessages.slice(1))))
			const taskMessage = this.clineMessages[0] // first message is always the task say
			const lastRelevantMessage =
				this.clineMessages[
					findLastIndex(
						this.clineMessages,
						(message) => !(message.ask === "resume_task" || message.ask === "resume_completed_task"),
					)
				]
			const lastModelInfo = [...this.apiConversationHistory].reverse().find((msg) => msg.modelInfo !== undefined)
			const taskDir = await ensureTaskDirectoryExists(this.taskId)
			let taskDirSize = 0
			try {
				// getFolderSize.loose silently ignores errors
				// returns # of bytes, size/1000/1000 = MB
				taskDirSize = await getFolderSize.loose(taskDir)
			} catch (error) {
				Logger.error("Failed to get task directory size:", taskDir, error)
			}
			const cwd = await getCwd(getDesktopDir())
			await this.updateTaskHistory({
				id: this.taskId,
				ulid: this.ulid,
				ts: lastRelevantMessage.ts,
				task: taskMessage.text ?? "",
				tokensIn: apiMetrics.totalTokensIn,
				tokensOut: apiMetrics.totalTokensOut,
				cacheWrites: apiMetrics.totalCacheWrites,
				cacheReads: apiMetrics.totalCacheReads,
				totalCost: apiMetrics.totalCost,
				size: taskDirSize,
				shadowGitConfigWorkTree: await this.checkpointTracker?.getShadowGitConfigWorkTree(),
				cwdOnTaskInitialization: cwd,
				conversationHistoryDeletedRange: this.taskState.conversationHistoryDeletedRange,
				isFavorited: this.taskIsFavorited,
				checkpointManagerErrorMessage: this.taskState.checkpointManagerErrorMessage,
				modelId: lastModelInfo?.modelInfo?.modelId,
			})
		} catch (error) {
			Logger.error("Failed to save cline messages:", error)
		}
	}

	/**
	 * Save cline messages and update task history (public API with mutex protection)
	 * This is the main entry point for saving message state from external callers
	 */
	async saveClineMessagesAndUpdateHistory(): Promise<void> {
		return await this.withStateLock(async () => {
			// B2：任何显式保存都先把「流式预览合并窗口」里挂着的写补上——
			// 用户输入 / 审批 / 工具结果 / 任务结束都会走到这里，所以这些边界不会丢最后一段正文。
			if (this.pendingSaveTimer) {
				clearTimeout(this.pendingSaveTimer)
				this.pendingSaveTimer = undefined
			}
			await this.saveClineMessagesAndUpdateHistoryInternal()
		})
	}

	async addToApiConversationHistory(message: ClineStorageMessage) {
		// Protect with mutex to prevent concurrent modifications from corrupting data (RC-4)
		return await this.withStateLock(async () => {
			this.apiConversationHistory.push(message)
			await saveApiConversationHistory(this.taskId, this.apiConversationHistory)
		})
	}

	async overwriteApiConversationHistory(newHistory: ClineStorageMessage[]): Promise<void> {
		// Protect with mutex to prevent concurrent modifications from corrupting data (RC-4)
		return await this.withStateLock(async () => {
			this.apiConversationHistory = newHistory
			await saveApiConversationHistory(this.taskId, this.apiConversationHistory)
		})
	}

	/**
	 * Add a new message to clineMessages array with proper index tracking
	 * CRITICAL: This entire operation must be atomic to prevent race conditions (RC-4)
	 * The conversationHistoryIndex must be set correctly based on the current state,
	 * and the message must be added and saved without any interleaving operations
	 */
	async addToClineMessages(message: ClineMessage) {
		return await this.withStateLock(async () => {
			// these values allow us to reconstruct the conversation history at the time this cline message was created
			// it's important that apiConversationHistory is initialized before we add cline messages
			message.conversationHistoryIndex = this.apiConversationHistory.length - 1 // NOTE: this is the index of the last added message which is the user message, and once the clinemessages have been presented we update the apiconversationhistory with the completed assistant message. This means when resetting to a message, we need to +1 this index to get the correct assistant message that this tool use corresponds to
			message.conversationHistoryDeletedRange = this.taskState.conversationHistoryDeletedRange
			const index = this.clineMessages.length
			this.clineMessages.push(message)
			this.emitClineMessagesChanged({
				type: "add",
				messages: this.clineMessages,
				index,
				message,
			})
			await this.saveClineMessagesAndUpdateHistoryInternal()
		})
	}

	/**
	 * Replace the entire clineMessages array with new messages
	 * Protected by mutex to prevent concurrent modifications (RC-4)
	 */
	async overwriteClineMessages(newMessages: ClineMessage[]) {
		return await this.withStateLock(async () => {
			const previousMessages = this.clineMessages
			this.clineMessages = newMessages
			this.emitClineMessagesChanged({
				type: "set",
				messages: this.clineMessages,
				previousMessages,
			})
			await this.saveClineMessagesAndUpdateHistoryInternal()
		})
	}

	/**
	 * 只改了「正在流式输出的那条消息的正文」——这种变化可以合并落盘。
	 *
	 * 判据刻意保守：只有 partial 消息、且本次 updates 只碰 text 才算；
	 * 状态位（partial:false）、工具结果、审批、用户输入一律走立即落盘。
	 */
	private isPreviewOnlyUpdate(message: ClineMessage, updates: Partial<ClineMessage>): boolean {
		if (message.partial !== true) {
			return false
		}
		const keys = Object.keys(updates)
		return keys.length === 1 && keys[0] === "text"
	}

	private scheduleSave(): void {
		if (this.disposed || this.pendingSaveTimer) {
			return
		}
		this.pendingSaveTimer = setTimeout(() => {
			this.pendingSaveTimer = undefined
			// 定时器里再抢锁，避免与正在进行的 ask/say 写交叉
			void this.withStateLock(async () => {
				await this.saveClineMessagesAndUpdateHistoryInternal()
			})
		}, MessageStateHandler.PREVIEW_SAVE_INTERVAL_MS)
	}

	/**
	 * Update a specific message in the clineMessages array
	 * The entire operation (validate, update, save) is atomic to prevent races (RC-4)
	 */
	async updateClineMessage(index: number, updates: Partial<ClineMessage>): Promise<void> {
		return await this.withStateLock(async () => {
			if (index < 0 || index >= this.clineMessages.length) {
				throw new Error(`Invalid message index: ${index}`)
			}

			// Capture previous state before mutation
			const previousMessage = { ...this.clineMessages[index] }

			// Apply updates to the message
			Object.assign(this.clineMessages[index], updates)

			this.emitClineMessagesChanged({
				type: "update",
				messages: this.clineMessages,
				index,
				previousMessage,
				message: this.clineMessages[index],
			})

			// B2：流式预览合并落盘；其余变化立即落盘
			if (this.isPreviewOnlyUpdate(this.clineMessages[index], updates)) {
				this.scheduleSave()
				return
			}
			if (this.pendingSaveTimer) {
				clearTimeout(this.pendingSaveTimer)
				this.pendingSaveTimer = undefined
			}
			// Save changes and update history
			await this.saveClineMessagesAndUpdateHistoryInternal()
		})
	}

	/**
	 * Delete a specific message from the clineMessages array
	 * The entire operation (validate, delete, save) is atomic to prevent races (RC-4)
	 */
	async deleteClineMessage(index: number): Promise<void> {
		return await this.withStateLock(async () => {
			if (index < 0 || index >= this.clineMessages.length) {
				throw new Error(`Invalid message index: ${index}`)
			}

			// Capture the message before deletion
			const previousMessage = this.clineMessages[index]

			// Remove the message at the specified index
			this.clineMessages.splice(index, 1)

			this.emitClineMessagesChanged({
				type: "delete",
				messages: this.clineMessages,
				index,
				previousMessage,
			})

			// Save changes and update history
			await this.saveClineMessagesAndUpdateHistoryInternal()
		})
	}
}

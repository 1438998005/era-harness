import { getSavedClineMessages, getTaskHistoryStateFilePath, getTaskMetadata, readTaskHistoryState } from "@core/storage/disk"
import { HostProvider } from "@hosts/host-provider"
import { ClineMessage } from "@shared/ExtensionMessage"
import { HistoryItem } from "@shared/HistoryItem"
import { ShowMessageType } from "@shared/proto/host/window"
import { fileExistsAtPath } from "@utils/fs"
import * as fs from "fs/promises"
import * as path from "path"
import { ulid } from "ulid"
import { Logger } from "@/shared/services/Logger"

interface TaskReconstructionResult {
	totalTasks: number
	reconstructedTasks: number
	skippedTasks: number
	errors: string[]
	/** 原始 taskHistory 的备份文件（没有原件时为 undefined） */
	backupPath?: string
	/** 是否真的写了新索引；false = 保留原件未动 */
	wrote: boolean
}

/**
 * Reconstructs task history from existing task folders
 * @param showNotifications Whether to show user-facing notifications and dialogs
 * @returns Reconstruction result or null if cancelled
 */
export async function reconstructTaskHistory(showNotifications = true): Promise<TaskReconstructionResult | null> {
	try {
		// Show confirmation dialog using HostProvider
		const proceed = await HostProvider.window.showMessage({
			type: ShowMessageType.WARNING,
			message:
				"This will rebuild your task history from existing task data. This operation will backup your current task history and attempt to reconstruct it from task folders. Continue?",
			options: {
				items: ["Yes, Reconstruct", "Cancel"],
			},
		})

		if (proceed?.selectedOption !== "Yes, Reconstruct") {
			return null
		}

		if (showNotifications) {
			// Show initial progress message
			HostProvider.window.showMessage({
				type: ShowMessageType.INFORMATION,
				message: "Reconstructing task history...",
			})
		}

		const result = await performTaskHistoryReconstruction()

		// Show results
		if (showNotifications) {
			const backupNote = result.backupPath ? `\n\nBackup: ${result.backupPath}` : ""
			if (result.errors.length > 0 || !result.wrote) {
				const errorMessage = `Reconstruction completed with warnings:\n- Reconstructed: ${result.reconstructedTasks} tasks\n- Skipped: ${result.skippedTasks} tasks\n- Errors: ${result.errors.length}\n- Original file kept: ${result.wrote ? "no (replaced)" : "yes"}${backupNote}\n\nFirst few errors:\n${result.errors.slice(0, 3).join("\n")}`

				HostProvider.window.showMessage({
					type: ShowMessageType.WARNING,
					message: errorMessage,
				})
			} else {
				HostProvider.window.showMessage({
					type: ShowMessageType.INFORMATION,
					message: `Task history successfully reconstructed! Found and restored ${result.reconstructedTasks} tasks.${backupNote}`,
				})
			}
		}

		return result
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error)
		if (showNotifications) {
			HostProvider.window.showMessage({
				type: ShowMessageType.ERROR,
				message: `Failed to reconstruct task history: ${errorMessage}`,
			})
		}
		return null
	}
}

async function performTaskHistoryReconstruction(): Promise<TaskReconstructionResult> {
	const result: TaskReconstructionResult = {
		totalTasks: 0,
		reconstructedTasks: 0,
		skippedTasks: 0,
		errors: [],
		wrote: false,
	}

	// Backup existing task history —— 只读原始字节，⛔ 不走带自愈的读取器（KB 08 #304）
	result.backupPath = await backupExistingTaskHistory()

	// 旧索引里的「只存索引、盘上没有」的信息必须原样带回来（KB 08 #311 R5）：
	// 收藏位与 ULID 都不在任务目录里，重建时若丢掉，用户会发现收藏全没了、外部引用失联。
	const prior = await readPriorHistoryEntries()
	if (prior === undefined) {
		result.errors.push("原 taskHistory 读不出来（可能已损坏），重建后收藏位与 ULID 无法保留；原件已备份")
	}
	const priorById = prior ?? new Map<string, PriorHistoryEntry>()

	// Get tasks directory
	const tasksDir = path.join(HostProvider.get().globalStorageFsPath, "tasks")

	// Check if tasks directory exists
	if (!(await fileExistsAtPath(tasksDir))) {
		throw new Error("No tasks directory found. Nothing to reconstruct.")
	}

	// Scan for task directories
	const taskIds = await scanTaskDirectories(tasksDir)
	result.totalTasks = taskIds.length

	if (taskIds.length === 0) {
		throw new Error("No task directories found. Nothing to reconstruct.")
	}

	// Process each task
	const reconstructedItems: HistoryItem[] = []

	for (const taskId of taskIds) {
		try {
			const historyItem = await reconstructTaskHistoryItem(taskId, priorById.get(taskId))
			if (historyItem) {
				reconstructedItems.push(historyItem)
				result.reconstructedTasks++
			} else {
				result.skippedTasks++
			}
		} catch (error) {
			result.skippedTasks++
			const errorMsg = error instanceof Error ? error.message : String(error)
			result.errors.push(`Task ${taskId}: ${errorMsg}`)
		}
	}

	// Sort by timestamp (newest first)
	reconstructedItems.sort((a, b) => b.ts - a.ts)

	// 「目录在、但一条都重建不出来」不等于「历史是空的」：这时候写盘就是拿空索引覆盖原件
	if (reconstructedItems.length === 0) {
		result.errors.push("任务目录存在但没有可重建的消息，已保留原 taskHistory（未写盘）")
		return result
	}

	// 先写临时文件、回读校验，再原子替换
	await writeVerifiedTaskHistory(reconstructedItems)
	result.wrote = true

	return result
}

/**
 * 备份原始 taskHistory.json —— 按**原始字节**另存，不经过 JSON 解析。
 *
 * 旧实现有三个洞（KB 08 #304）：① 调用带自愈的 `readTaskHistoryFromState`，坏 JSON 时
 * 触发第二次重建（备份变修复）；② 解析失败拿到空数组 → `length > 0` 不成立 → 一份都不备；
 * ③ 备份失败被吞掉，后续照样覆盖原件。现在：读不到就中止（原件保留），写完回读比对字节。
 */
async function backupExistingTaskHistory(): Promise<string | undefined> {
	const sourcePath = await getTaskHistoryStateFilePath()
	let raw: Buffer
	try {
		raw = await fs.readFile(sourcePath)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return undefined // 没有原件可备份（首次启动就损坏的极端场景也走这里）
		}
		throw new Error(`备份现有 taskHistory 失败（读不到原件）：${error instanceof Error ? error.message : String(error)}`)
	}

	const backupPath = path.join(HostProvider.get().globalStorageFsPath, "state", `taskHistory.backup.${Date.now()}.json`)
	try {
		await fs.mkdir(path.dirname(backupPath), { recursive: true })
		await fs.writeFile(backupPath, raw)
		const verify = await fs.readFile(backupPath)
		if (!verify.equals(raw)) {
			throw new Error("回读字节与原件不一致")
		}
	} catch (error) {
		throw new Error(
			`备份现有 taskHistory 失败（已中止重建，原件未动）：${error instanceof Error ? error.message : String(error)}`,
		)
	}
	Logger.info(`[taskHistory] 已备份原件到 ${backupPath}`)
	return backupPath
}

/** 写重建结果：临时文件 → 回读校验（字节 + JSON）→ 原子替换。任何一步失败都不碰原件。 */
async function writeVerifiedTaskHistory(items: HistoryItem[]): Promise<void> {
	const target = await getTaskHistoryStateFilePath()
	const payload = JSON.stringify(items)
	const tmp = `${target}.tmp.${Date.now()}.json`
	try {
		// #316：rename 前 fsync（读回校验保留在 fsync 之后，双保险）
		const handle = await fs.open(tmp, "w")
		try {
			await handle.writeFile(payload, "utf8")
			await handle.sync()
		} finally {
			await handle.close()
		}
		const readBack = await fs.readFile(tmp, "utf8")
		if (readBack !== payload) {
			throw new Error("回读内容与写入内容不一致")
		}
		JSON.parse(readBack)
		await fs.rename(tmp, target)
	} catch (error) {
		await fs.unlink(tmp).catch(() => {})
		throw new Error(`写入重建结果失败（原件未动）：${error instanceof Error ? error.message : String(error)}`)
	}
}

/** 旧索引里「只活在索引里」的字段（任务目录里没有）。 */
interface PriorHistoryEntry {
	ulid?: string
	isFavorited?: boolean
	conversationHistoryDeletedRange?: [number, number]
}

/**
 * 读旧索引用于继承收藏位/ULID（KB 08 #311 R5）。
 *
 * 读不出来（损坏/缺失）返回 `undefined`，由调用方如实告知「这两项保不住」；
 * ⛔ 不在这里抛错 —— 重建本身就是为了救坏索引，不能因为旧索引坏而中止。
 */
async function readPriorHistoryEntries(): Promise<Map<string, PriorHistoryEntry> | undefined> {
	try {
		const state = await readTaskHistoryState()
		if (state.status !== "ok") {
			return state.status === "missing" ? new Map() : undefined
		}
		return new Map(
			state.items.map((item) => [
				item.id,
				{
					ulid: item.ulid,
					isFavorited: item.isFavorited,
					conversationHistoryDeletedRange: item.conversationHistoryDeletedRange,
				},
			]),
		)
	} catch {
		return undefined
	}
}

async function scanTaskDirectories(tasksDir: string): Promise<string[]> {
	const fs = await import("fs/promises")

	try {
		const entries = await fs.readdir(tasksDir, { withFileTypes: true })
		return entries
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
			.filter((name) => /^\d+$/.test(name)) // Only numeric task IDs
	} catch (error) {
		throw new Error(`Failed to scan tasks directory: ${error}`)
	}
}

async function reconstructTaskHistoryItem(taskId: string, prior?: PriorHistoryEntry): Promise<HistoryItem | null> {
	try {
		// Load UI messages to extract task info
		const clineMessages = await getSavedClineMessages(taskId)
		if (clineMessages.length === 0) {
			return null // Skip empty tasks
		}

		// Load task metadata for token usage
		const metadata = await getTaskMetadata(taskId)

		// Extract task information
		const taskInfo = extractTaskInformation(clineMessages, metadata)

		// Create HistoryItem
		const historyItem: HistoryItem = {
			id: taskId,
			// 旧索引里的 ULID 必须沿用：外部引用（导出、审计、跨窗口排序）按它对账，
			// 重建一次全换新等于让这些引用全部失联（KB 08 #311 R5）
			ulid: prior?.ulid ?? taskInfo.ulid ?? ulid(),
			ts: taskInfo.timestamp,
			task: taskInfo.taskDescription,
			tokensIn: taskInfo.tokensIn,
			tokensOut: taskInfo.tokensOut,
			cacheWrites: taskInfo.cacheWrites,
			cacheReads: taskInfo.cacheReads,
			totalCost: taskInfo.totalCost,
			size: taskInfo.size,
			// 收藏位只存在索引里，任务目录没有 → 只能从旧索引继承，否则重建等于「全部取消收藏」
			isFavorited: prior?.isFavorited ?? taskInfo.isFavorited,
			conversationHistoryDeletedRange: prior?.conversationHistoryDeletedRange ?? taskInfo.conversationHistoryDeletedRange,
		}

		return historyItem
	} catch (error) {
		throw new Error(`Failed to reconstruct task ${taskId}: ${error}`)
	}
}

interface TaskInfo {
	ulid?: string
	timestamp: number
	taskDescription: string
	tokensIn: number
	tokensOut: number
	cacheWrites?: number
	cacheReads?: number
	totalCost: number
	size?: number
	isFavorited?: boolean
	conversationHistoryDeletedRange?: [number, number]
}

function extractTaskInformation(clineMessages: ClineMessage[], metadata: any): TaskInfo {
	// 任务正文优先取 `say=task`（Task.startTask 写的第一条），旧数据缺它才回退 `say=text`
	// —— 只认 text 会把标题取成助手首段回复（KB 08 #304 实测）
	const taskMessage = clineMessages.find((msg) => msg.type === "say" && msg.say === "task" && msg.text)
	const firstTextMessage = clineMessages.find((msg) => msg.type === "say" && msg.say === "text" && msg.text)
	const firstUserMessage = taskMessage ?? firstTextMessage

	// Extract timestamp from first message or use task ID as fallback
	const timestamp = clineMessages.length > 0 ? clineMessages[0].ts : Date.now()

	// Extract task description
	let taskDescription = "Untitled Task"
	if (firstUserMessage?.text) {
		// Clean up the task description
		const cleanText = firstUserMessage.text
			.replace(/<task>\s*/g, "")
			.replace(/\s*<\/task>/g, "")
			.trim()

		const firstLine = cleanText.split("\n")[0]
		if (firstLine) {
			taskDescription = firstLine.substring(0, 100) // Limit length
		}
	}

	// Calculate token usage from API request messages
	let tokensIn = 0
	let tokensOut = 0
	let cacheWrites = 0
	let cacheReads = 0
	let totalCost = 0

	// Look for usage-carrying messages with token info
	const apiReqMessages = clineMessages.filter(
		(msg) => msg.type === "say" && (msg.say === "api_req_started" || msg.say === "subagent_usage") && msg.text,
	)

	for (const msg of apiReqMessages) {
		try {
			if (msg.text) {
				const apiInfo = JSON.parse(msg.text) as unknown
				if (!apiInfo || typeof apiInfo !== "object") {
					continue
				}

				const usage = apiInfo as Record<string, unknown>
				if (typeof usage.tokensIn === "number" && Number.isFinite(usage.tokensIn)) {
					tokensIn += usage.tokensIn
				}
				if (typeof usage.tokensOut === "number" && Number.isFinite(usage.tokensOut)) {
					tokensOut += usage.tokensOut
				}
				if (typeof usage.cacheWrites === "number" && Number.isFinite(usage.cacheWrites)) {
					cacheWrites += usage.cacheWrites
				}
				if (typeof usage.cacheReads === "number" && Number.isFinite(usage.cacheReads)) {
					cacheReads += usage.cacheReads
				}
				if (typeof usage.cost === "number" && Number.isFinite(usage.cost)) {
					totalCost += usage.cost
				}
			}
		} catch {
			// Ignore parsing errors
		}
	}

	// Use metadata if available and no tokens found in messages
	if (tokensIn === 0 && tokensOut === 0 && metadata.model_usage) {
		for (const usage of metadata.model_usage) {
			tokensIn += usage.tokensIn || 0
			tokensOut += usage.tokensOut || 0
			cacheWrites += usage.cacheWrites || 0
			cacheReads += usage.cacheReads || 0
			totalCost += usage.totalCost || 0
		}
	}

	// Calculate approximate size (rough estimate)
	const messageSize = JSON.stringify(clineMessages).length
	const size = Math.floor(messageSize / 1024) // KB

	return {
		timestamp,
		taskDescription,
		tokensIn,
		tokensOut,
		cacheWrites: cacheWrites > 0 ? cacheWrites : undefined,
		cacheReads: cacheReads > 0 ? cacheReads : undefined,
		totalCost,
		size,
	}
}

/** 每次激活最多提示一次（KB 08 #304：修复只由用户显式发起，不在读取路径里偷偷跑） */
let repairOffered = false

/**
 * 启动时的损坏检查：只读判断 + 最多一次询问，不阻塞激活。
 * 拒绝/失败都保持原件不动；用户之后仍可从命令面板手动重建。
 */
export async function offerTaskHistoryRepairOnce(): Promise<void> {
	if (repairOffered) {
		return
	}
	repairOffered = true
	try {
		const state = await readTaskHistoryState()
		if (state.status !== "corrupt") {
			return
		}
		const choice = await HostProvider.window.showMessage({
			type: ShowMessageType.WARNING,
			message:
				"任务历史索引（taskHistory.json）已损坏，历史列表暂时为空。可以从任务目录重建：重建前会先把原件按字节备份到 state/ 下，备份或校验失败则保留原件不动。",
			options: { items: ["重建任务历史", "稍后"] },
		})
		if (choice?.selectedOption === "重建任务历史") {
			await reconstructTaskHistory()
		}
	} catch (error) {
		Logger.warn(`[taskHistory] 损坏检查失败（忽略，不影响启动）: ${error}`)
	}
}

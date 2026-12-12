import crypto from "node:crypto"
import { HistoryItem } from "@shared/HistoryItem"
import fs from "fs/promises"
import { Logger } from "@/shared/services/Logger"
import { getTaskHistoryStateFilePath, readTaskHistoryState, writeTaskHistoryToState } from "./disk"

/**
 * 任务历史索引的写入通道（KB 08 #306 的 B1b 半段）。
 *
 * 旧实现的写入是「读缓存 → 改数组 → 整体写回」：两个窗口各自的缓存互不可见，
 * 后写的那个会把另一个刚加的条目整体覆盖掉（丢条目），删除也可能被旧缓存「复活」。
 * 现在所有写操作都收敛成**意图**（upsert / patch / delete / keepOnly），
 * 在「进程内串行 + 跨进程文件锁」的保护下重新读盘、只应用自己这一条意图、再原子写回，
 * 因此别人新加的条目不会因为我的缓存落后而消失。
 *
 * 只改 taskHistory.json 这一个文件，布局不变（仍是 HistoryItem[]）。
 */

export type TaskHistoryIntent =
	| { kind: "upsert"; item: HistoryItem }
	| { kind: "patch"; id: string; patch: Partial<HistoryItem> }
	| { kind: "delete"; id: string }
	| { kind: "keepOnly"; ids: string[] }
	| { kind: "dropNonFavorites" }

/** 进程内串行队列：同一进程里并发的意图按提交顺序逐个落地。 */
let intentQueue: Promise<unknown> = Promise.resolve()
let pendingIntents = 0

/**
 * 是否有意图尚未落盘。StateManager 的文件监视回调用它来判断
 * 「现在读到的盘上内容可能还没包含我刚提交的修改」，从而不覆盖内存缓存。
 */
export function isTaskHistoryIntentPending(): boolean {
	return pendingIntents > 0
}

const LOCK_RETRY_MS = 25
const LOCK_TIMEOUT_MS = 4_000
/**
 * 锁多久没更新算「持有者已死」。
 *
 * 取 60s 而不是 10s（KB 08 #311 R7）：一次意图提交要「读盘 + 解析 + 原子写 + 回读」，
 * 慢盘、杀毒软件扫描、任务历史几 MB 时都可能超过 10s；阈值太短会把**活着**的锁
 * 当成陈旧回收，于是两个进程同时写——正是这把锁要防的事。
 * 代价是崩溃后的锁最长留 60s，期间写入报错并提示重试，不会坏数据。
 */
const LOCK_STALE_MS = 60_000

interface LockRecord {
	pid: number
	token: string
	ts: number
}

/** 锁文件是否已陈旧（按 mtime 判定，导出给测试用）。 */
export function isTaskHistoryLockStale(mtimeMs: number, now: number = Date.now()): boolean {
	return now - mtimeMs > LOCK_STALE_MS
}

/**
 * 释放锁前判断这把锁还是不是自己的。
 * 读不到内容（已被别人删/刚创建）时允许删；token 不匹配说明锁已换人，绝不能删。
 */
export function shouldReleaseTaskHistoryLock(record: { token?: string } | undefined, token: string): boolean {
	return !record || record.token === token
}

async function readLockRecord(lockPath: string): Promise<LockRecord | undefined> {
	try {
		const raw = await fs.readFile(lockPath, "utf8")
		const parsed = JSON.parse(raw) as Partial<LockRecord>
		return typeof parsed.token === "string" ? (parsed as LockRecord) : undefined
	} catch {
		return undefined
	}
}

/**
 * 跨进程文件锁：`taskHistory.json.lock` 以 `wx` 独占创建，内容写入持锁者 token。
 * 进程崩溃留下的锁（mtime 超过 60s）视为陈旧并回收，避免永久卡死。
 * 拿不到锁就报错而不是盲写——宁可让这一次收藏/删除失败，也不覆盖别人的历史。
 */
async function withTaskHistoryFileLock<T>(fn: () => Promise<T>): Promise<T> {
	const lockPath = `${await getTaskHistoryStateFilePath()}.lock`
	const deadline = Date.now() + LOCK_TIMEOUT_MS
	const token = crypto.randomUUID()
	let handle: Awaited<ReturnType<typeof fs.open>> | undefined

	for (;;) {
		try {
			handle = await fs.open(lockPath, "wx")
			// 先写 token 再干活：回收陈旧锁的一方据此确认「我看到的那把锁没换人」
			await handle.writeFile(JSON.stringify({ pid: process.pid, token, ts: Date.now() }), "utf8")
			break
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				await handle?.close().catch(() => {})
				handle = undefined
				throw error
			}
			await handle?.close().catch(() => {})
			handle = undefined
			try {
				const stat = await fs.stat(lockPath)
				if (isTaskHistoryLockStale(stat.mtimeMs)) {
					// 先读 token 再复核一次：确认这把锁在这几毫秒里没有被别人回收重建。
					// 读不到 token（对方刚 wx 创建、还没写入内容）时不回收——回收等于双写。
					const seen = await readLockRecord(lockPath)
					if (seen) {
						const confirm = await fs.stat(lockPath).catch(() => undefined)
						const current = await readLockRecord(lockPath)
						if (confirm && isTaskHistoryLockStale(confirm.mtimeMs) && current?.token === seen.token) {
							await fs.unlink(lockPath).catch(() => {})
						}
					}
					continue
				}
			} catch {
				// 锁刚被释放，直接重试
				continue
			}
			if (Date.now() > deadline) {
				throw new Error("taskHistory.json 正被其他窗口写入，本次修改超时未落盘")
			}
			await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS))
		}
	}

	try {
		return await fn()
	} finally {
		await handle?.close().catch(() => {})
		// 只删自己的锁：若本锁已被判陈旧回收、别人又重新建了一把，
		// 无条件 unlink 会删掉别人的锁（R7）
		const record = await readLockRecord(lockPath)
		if (shouldReleaseTaskHistoryLock(record, token)) {
			await fs.unlink(lockPath).catch(() => {})
		}
	}
}

/** 盘上内容的复用缓存：文件没变就不重复解析整份 JSON。 */
let diskCache: { filePath: string; mtimeMs: number; size: number; items: HistoryItem[] } | undefined

async function readLatestHistory(filePath: string): Promise<{ items: HistoryItem[]; missing: boolean }> {
	try {
		const stat = await fs.stat(filePath)
		if (diskCache && diskCache.filePath === filePath && diskCache.mtimeMs === stat.mtimeMs && diskCache.size === stat.size) {
			return { items: diskCache.items, missing: false }
		}
		const state = await readTaskHistoryState()
		if (state.status === "corrupt") {
			throw new Error("taskHistory.json 已损坏，本次写入已中止——请先运行「重建任务历史」命令")
		}
		const items = state.status === "ok" ? state.items : []
		diskCache = { filePath, mtimeMs: stat.mtimeMs, size: stat.size, items }
		return { items, missing: state.status === "missing" }
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return { items: [], missing: true }
		}
		throw error
	}
}

function applyIntent(items: HistoryItem[], intent: TaskHistoryIntent): HistoryItem[] {
	switch (intent.kind) {
		case "upsert": {
			const next = items.slice()
			const index = next.findIndex((item) => item.id === intent.item.id)
			if (index === -1) {
				next.push(intent.item)
			} else {
				// 合并而不是替换：调用方只带部分字段时不要把旧字段清空
				next[index] = { ...next[index], ...intent.item }
			}
			return next
		}
		case "patch":
			return items.map((item) => (item.id === intent.id ? { ...item, ...intent.patch } : item))
		case "delete":
			return items.filter((item) => item.id !== intent.id)
		case "keepOnly": {
			const keep = new Set(intent.ids)
			return items.filter((item) => keep.has(item.id))
		}
		// 「删除全部（保留收藏）」按**落盘时**的收藏位判断，而不是按调用方那份可能落后的缓存
		case "dropNonFavorites":
			return items.filter((item) => item.isFavorited === true)
	}
}

/**
 * 提交一条历史写入意图，返回落盘后的完整列表（调用方据此刷新缓存）。
 * 抛错即「这次没写」，磁盘保持原样。
 */
export async function commitTaskHistoryIntent(intent: TaskHistoryIntent): Promise<HistoryItem[]> {
	pendingIntents++
	const run = intentQueue.then(() =>
		withTaskHistoryFileLock(async () => {
			const filePath = await getTaskHistoryStateFilePath()
			const { items } = await readLatestHistory(filePath)
			const next = applyIntent(items, intent)
			if (JSON.stringify(next) !== JSON.stringify(items)) {
				await writeTaskHistoryToState(next)
				diskCache = undefined
			}
			return next
		}),
	)
	intentQueue = run.then(
		() => undefined,
		() => undefined,
	)
	try {
		return await run
	} catch (error) {
		Logger.error("[TaskHistory] Intent commit failed:", error)
		throw error
	} finally {
		pendingIntents--
	}
}

/** 测试/迁移用：丢掉进程内的盘上缓存，强制下一次重读。 */
export function resetTaskHistoryDiskCache(): void {
	diskCache = undefined
}

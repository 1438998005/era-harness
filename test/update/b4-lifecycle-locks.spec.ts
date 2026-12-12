/**
 * KB 08 #311 R6 / R7：任务生命周期收尾与历史锁。
 *
 * R6：800ms 合并窗口里挂着一次写，任务随后被结束；迟到的写会把 ui_messages.json
 *     连同历史条目重新落盘（saveClineMessages 是 mkdir -p，目录被删也会被复活）。
 * R7：锁以 mtime >10s 判陈旧、finally 无条件 unlink。慢盘/杀毒下会把活锁当死锁回收，
 *     或删掉别人刚重建的锁，两种都直接导致双写。
 *
 * ⚠️ R6 只覆盖本窗口；另一窗口删除本任务时仍可能写回一次（需跨进程墓碑，未做）。
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import fsSync from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { isTaskHistoryLockStale, shouldReleaseTaskHistoryLock } from "../../src/core/storage/taskHistoryMerge"
import { MessageStateHandler } from "../../src/core/task/message-state"
import { HostProvider } from "../../src/hosts/host-provider"

const STORAGE = fsSync.mkdtempSync(path.join(os.tmpdir(), "era-b4-lifecycle-"))
const thrower = (() => {
	throw new Error("not available in tests")
}) as any

HostProvider.initialize(
	thrower,
	thrower,
	thrower,
	thrower,
	{
		workspaceClient: {},
		envClient: { getHostVersion: async () => ({ platform: "test", version: "test", clineType: "test" }) },
		windowClient: { showMessage: async () => ({ selectedOption: "" }), showTextDocument: async () => ({}) },
		diffClient: {},
	} as any,
	() => {},
	async () => "",
	async () => "",
	".",
	STORAGE,
)

function makeHandler(taskId: string): MessageStateHandler {
	return new MessageStateHandler({
		taskId,
		ulid: `ulid-${taskId}`,
		updateTaskHistory: async () => [],
		taskState: {} as any,
	})
}

test("R6：markDisposed 后新增消息不再落盘（目录不被重建）", async () => {
	const taskId = "1690000000001"
	const handler = makeHandler(taskId)
	handler.markDisposed()

	await handler.addToClineMessages({ ts: 1, type: "say", say: "text", text: "late write" } as any)

	const file = path.join(STORAGE, "tasks", taskId, "ui_messages.json")
	assert.equal(fs.existsSync(file), false, "已注销实例不能把 ui_messages.json 写回来")
})

test("R6：markDisposed 清掉挂起的合并写，超时后也不会补交", async () => {
	const taskId = "1690000000002"
	const handler = makeHandler(taskId)

	// 直接走私有排期入口，模拟「预览更新已排期、任务随即被结束」
	;(handler as any).scheduleSave()
	assert.ok((handler as any).pendingSaveTimer, "应先挂上一个合并窗口")

	handler.markDisposed()
	assert.equal((handler as any).pendingSaveTimer, undefined, "注销时必须清掉定时器")

	await new Promise((resolve) => setTimeout(resolve, 900))
	const file = path.join(STORAGE, "tasks", taskId, "ui_messages.json")
	assert.equal(fs.existsSync(file), false, "过期定时器不得补交写盘")
})

test("R6：取消流程在释放任务锁之前注销消息状态", () => {
	const indexSrc = fs
		.readFileSync(path.join(process.cwd(), "src/core/task/index.ts"), "utf8")
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
	const disposeAt = indexSrc.indexOf("this.messageStateHandler.markDisposed()")
	assert.ok(disposeAt > 0, "取消流程必须注销消息状态")
	const lockAt = indexSrc.indexOf("await releaseTaskLock(this.taskId)")
	assert.ok(lockAt > disposeAt, "注销要在释放任务锁之前完成，避免收尾期间又写盘")
})

test("R7：陈旧阈值是 60s，10s 的活锁不能被回收", () => {
	const now = 1_700_000_000_000
	assert.equal(isTaskHistoryLockStale(now - 10_000, now), false, "10s 只说明写得慢，不能当死锁")
	assert.equal(isTaskHistoryLockStale(now - 59_000, now), false)
	assert.equal(isTaskHistoryLockStale(now - 61_000, now), true)
	assert.equal(isTaskHistoryLockStale(Date.now() - 10_000), false, "默认 now 下 10s 也应为活锁")
})

test("R7：只释放自己的锁，别人重建的锁不能删", () => {
	assert.equal(shouldReleaseTaskHistoryLock(undefined, "mine"), true, "锁已不在，无需保留")
	assert.equal(shouldReleaseTaskHistoryLock({ token: "mine" }, "mine"), true)
	assert.equal(shouldReleaseTaskHistoryLock({ token: "other" }, "mine"), false, "锁已换人，删了就是双写")
})

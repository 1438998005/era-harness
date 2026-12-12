/**
 * KB 08 #304：任务历史「读取 / 备份 / 修复」三分离。
 *
 * 旧实现的闭环（外部审查实测到的形态）：
 *   readTaskHistoryFromState（坏 JSON）→ reconstructTaskHistory → backupExistingTaskHistory
 *   → readTaskHistoryFromState（又坏）→ reconstructTaskHistory → ……
 * 结果是「先备份再修复」变成「备份时又发起一次修复」：备份恒为 0 份，原件被重建结果
 * （可能是空数组、可能是错标题）原子覆盖。
 *
 * 这里锁五件事：
 * ① 纯读取只回答四态（ok / missing / corrupt / IO 错误抛出），**绝不写盘、绝不弹窗**；
 * ② 损坏时 compat 读取返回空数组，但磁盘字节一字不动；
 * ③ 重建先把原件按**原始字节**备份并回读校验，备份失败就中止；
 * ④ 一条都重建不出来时**不写盘**（不能拿空索引覆盖原件）；
 * ⑤ 标题优先取 `say=task` 原文，旧数据缺它才回退 `say=text`。
 */

import assert from "node:assert/strict"
import fsSync from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { offerTaskHistoryRepairOnce, reconstructTaskHistory } from "../../src/core/commands/reconstructTaskHistory"
import { getTaskHistoryStateFilePath, readTaskHistoryFromState, readTaskHistoryState } from "../../src/core/storage/disk"
import { HostProvider } from "../../src/hosts/host-provider"

/** 测试用存储根：HostProvider 的 globalStorageFsPath 在初始化时固定，各用例靠清空子目录隔离 */
const STORAGE = fsSync.mkdtempSync(path.join(os.tmpdir(), "era-taskhistory-"))

const thrower = (() => {
	throw new Error("not available in tests")
}) as any

const showMessageCalls: Array<{ message: string; items?: string[] }> = []
let scriptedAnswers: string[] = []

HostProvider.initialize(
	thrower,
	thrower,
	thrower,
	thrower,
	{
		workspaceClient: {},
		envClient: {
			// 损坏路径会走 telemetryService.captureExtensionStorageError → TelemetryService.create
			getHostVersion: async () => ({ platform: "test", version: "test", clineType: "test" }),
		},
		windowClient: {
			showMessage: async (request: any) => {
				showMessageCalls.push({ message: request?.message, items: request?.options?.items })
				return { selectedOption: scriptedAnswers.shift() ?? "" }
			},
			showTextDocument: async () => ({}),
		},
		diffClient: {},
	} as any,
	() => {},
	async () => "",
	async () => "",
	".",
	STORAGE,
)

/** 每个用例从一张白纸开始：清掉 state/ 与 tasks/ */
async function resetStorage(): Promise<void> {
	await fs.rm(path.join(STORAGE, "state"), { recursive: true, force: true })
	await fs.rm(path.join(STORAGE, "tasks"), { recursive: true, force: true })
	showMessageCalls.length = 0
	scriptedAnswers = []
}

async function writeBrokenHistory(bytes = "{"): Promise<string> {
	const target = await getTaskHistoryStateFilePath()
	await fs.mkdir(path.dirname(target), { recursive: true })
	await fs.writeFile(target, bytes, "utf8")
	return target
}

async function writeTaskMessages(taskId: string, messages: unknown[]): Promise<void> {
	const dir = path.join(STORAGE, "tasks", taskId)
	await fs.mkdir(dir, { recursive: true })
	await fs.writeFile(path.join(dir, "ui_messages.json"), JSON.stringify(messages), "utf8")
}

test("① 纯读取返回四态，且损坏时不写盘", async () => {
	await resetStorage()

	assert.deepEqual(await readTaskHistoryState(), { status: "missing" })

	const target = await writeBrokenHistory("{")
	const broken = await readTaskHistoryState()
	assert.equal(broken.status, "corrupt")
	assert.equal(await fs.readFile(target, "utf8"), "{", "纯读取不得改动原件")

	// 顶层不是数组同样算损坏（旧实现会把它当合法数据往下传）
	await fs.writeFile(target, '{"files":[]}', "utf8")
	assert.equal((await readTaskHistoryState()).status, "corrupt")

	await fs.writeFile(target, "[]", "utf8")
	const ok = await readTaskHistoryState()
	assert.equal(ok.status, "ok")
	assert.deepEqual(ok.status === "ok" ? ok.items : null, [])
})

test("② 损坏时 compat 读取返回空数组、不弹窗、不动磁盘", async () => {
	await resetStorage()
	const target = await writeBrokenHistory("{")

	assert.deepEqual(await readTaskHistoryFromState(), [])
	assert.equal(showMessageCalls.length, 0, "读取路径不得触发任何确认框")
	assert.equal(await fs.readFile(target, "utf8"), "{")
})

test("③ 目录在但一条都重建不出来：保留原件、备份字节一致、不写盘", async () => {
	await resetStorage()
	const target = await writeBrokenHistory("{")
	await writeTaskMessages("1699999999999", [])
	scriptedAnswers = ["Yes, Reconstruct"]

	const result = await reconstructTaskHistory()
	assert.ok(result, "重建不应抛到外层")
	assert.equal(result?.wrote, false)
	assert.equal(await fs.readFile(target, "utf8"), "{", "重建失败必须原样保留")

	assert.ok(result?.backupPath, "必须先备份再动手")
	const backupBytes = await fs.readFile(result!.backupPath!, "utf8")
	assert.equal(backupBytes, "{", "备份必须是原始字节，不是解析后的结果")
})

test("④ 有效任务：写入成功、标题取 say=task 原文、备份为原始字节", async () => {
	await resetStorage()
	const target = await writeBrokenHistory("{")
	// 顺序故意「助手回复在前、任务正文在后」：只认 say=text 的老逻辑会取到 ASSISTANT REPLY
	await writeTaskMessages("1698888888888", [
		{ ts: 1_698_888_888_888, type: "say", say: "text", text: "ASSISTANT REPLY" },
		{ ts: 1_698_888_888_000, type: "say", say: "task", text: "ORIGINAL TITLE" },
	])
	scriptedAnswers = ["Yes, Reconstruct"]

	const result = await reconstructTaskHistory()
	assert.equal(result?.wrote, true)
	assert.equal(result?.reconstructedTasks, 1)

	const items = await readTaskHistoryFromState()
	assert.equal(items.length, 1)
	assert.equal(items[0].task, "ORIGINAL TITLE", "标题必须取任务原文")
	assert.equal(items[0].id, "1698888888888")

	const backupBytes = await fs.readFile(result!.backupPath!, "utf8")
	assert.equal(backupBytes, "{", "备份应是重建前的原始字节")
	assert.notEqual(await fs.readFile(target, "utf8"), "{")
})

test("⑤ 备份无法完成：中止重建，原件与任务目录都不动", async () => {
	await resetStorage()
	// 把 taskHistory.json 造成目录 —— 备份读原件必然失败（EISDIR），用来验证「读不到就中止」
	const target = await getTaskHistoryStateFilePath()
	await fs.mkdir(target, { recursive: true })
	await writeTaskMessages("1697777777777", [{ ts: 1, type: "say", say: "task", text: "T" }])
	scriptedAnswers = ["Yes, Reconstruct"]

	const result = await reconstructTaskHistory()
	assert.equal(result, null, "备份失败必须整次中止")
	assert.equal((await fs.stat(target)).isDirectory(), true, "原件不得被替换")

	const codes = showMessageCalls.map((call) => call.message)
	assert.ok(
		codes.some((message) => /备份现有 taskHistory 失败/.test(message ?? "")),
		"必须把失败原因如实说出来",
	)
})

test("⑤-b 重建保留旧索引的收藏位与 ULID（#311 R5）", async () => {
	await resetStorage()
	const target = await getTaskHistoryStateFilePath()
	await fs.mkdir(path.dirname(target), { recursive: true })
	await fs.writeFile(
		target,
		JSON.stringify([
			{
				id: "1696666666666",
				ulid: "01HQ0000000000000000000001",
				ts: 1_696_666_666_666,
				task: "OLD TITLE",
				tokensIn: 1,
				tokensOut: 1,
				totalCost: 0,
				isFavorited: true,
			},
		]),
		"utf8",
	)
	await writeTaskMessages("1696666666666", [{ ts: 1_696_666_666_666, type: "say", say: "task", text: "NEW TITLE" }])
	scriptedAnswers = ["Yes, Reconstruct"]

	const result = await reconstructTaskHistory()
	assert.equal(result?.wrote, true)

	const items = await readTaskHistoryFromState()
	assert.equal(items.length, 1)
	assert.equal(items[0].task, "NEW TITLE", "标题仍应从任务消息重建")
	assert.equal(items[0].isFavorited, true, "收藏位只存在索引里，重建不得丢")
	assert.equal(items[0].ulid, "01HQ0000000000000000000001", "ULID 必须沿用旧值，不能每次重建都换新")
})

test("⑥ 启动检查只询问一次", async () => {
	await resetStorage()
	await writeBrokenHistory("{")
	scriptedAnswers = ["稍后", "重建任务历史"]

	await offerTaskHistoryRepairOnce()
	const afterFirst = showMessageCalls.length
	assert.equal(afterFirst, 1, "第一次应询问")

	await offerTaskHistoryRepairOnce()
	assert.equal(showMessageCalls.length, afterFirst, "同一次激活只问一次")
})

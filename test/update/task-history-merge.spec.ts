/**
 * KB 08 #306 / B1b：任务历史写入改为「意图合并」。
 *
 * 旧写法是「读本窗口缓存 → 改数组 → 整体写回」。两个窗口的缓存互不可见，
 * 于是后写的那个会把另一个刚加的条目整体覆盖掉，删除也可能被旧缓存复活。
 * 这里用单进程模拟那个交错：所有写操作都必须只声明自己的意图，
 * 由存储层在文件锁内重新读盘再合并。
 */

import assert from "node:assert/strict"
import fsSync from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { getTaskHistoryStateFilePath } from "../../src/core/storage/disk"
import {
	commitTaskHistoryIntent,
	isTaskHistoryIntentPending,
	resetTaskHistoryDiskCache,
} from "../../src/core/storage/taskHistoryMerge"
import { HostProvider } from "../../src/hosts/host-provider"
import type { HistoryItem } from "../../src/shared/HistoryItem"

const STORAGE = fsSync.mkdtempSync(path.join(os.tmpdir(), "era-taskhistory-merge-"))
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

function item(id: string, extra: Partial<HistoryItem> = {}): HistoryItem {
	return { id, ulid: id, ts: 1, task: `task-${id}`, tokensIn: 0, tokensOut: 0, totalCost: 0, size: 0, ...extra } as HistoryItem
}

async function seed(items: HistoryItem[]): Promise<void> {
	const target = await getTaskHistoryStateFilePath()
	await fs.mkdir(path.dirname(target), { recursive: true })
	await fs.writeFile(target, JSON.stringify(items), "utf8")
	resetTaskHistoryDiskCache()
}

async function onDisk(): Promise<HistoryItem[]> {
	resetTaskHistoryDiskCache()
	return JSON.parse(await fs.readFile(await getTaskHistoryStateFilePath(), "utf8"))
}

test("① 陈旧基线不再覆盖别人刚加的条目", async () => {
	await seed([])

	// 窗口 A 打开时读到的是空索引（这就是它的「缓存」）
	const staleBaseline = await onDisk()
	assert.equal(staleBaseline.length, 0)

	// 窗口 B 先加了一条
	await commitTaskHistoryIntent({ kind: "upsert", item: item("B") })

	// 窗口 A 此时提交自己的条目：旧写法会用 staleBaseline 写回 [A]，把 B 抹掉
	const merged = await commitTaskHistoryIntent({ kind: "upsert", item: item("A") })
	assert.deepEqual(
		merged.map((entry) => entry.id),
		["B", "A"],
	)

	// 再看磁盘（重新读，不走进程内缓存）
	assert.deepEqual(
		(await onDisk()).map((entry) => entry.id),
		["B", "A"],
	)
})

test("② 删除只删自己那一条，不顺手抹掉别人新加的", async () => {
	await seed([item("A"), item("B")])

	await commitTaskHistoryIntent({ kind: "delete", id: "A" })
	await commitTaskHistoryIntent({ kind: "upsert", item: item("C") })

	assert.deepEqual(
		(await onDisk()).map((entry) => entry.id),
		["B", "C"],
	)
})

test("③ 收藏位是单字段补丁，不会把整条记录替换成残缺对象", async () => {
	await seed([item("A", { tokensIn: 1234, size: 9 }), item("B")])

	const result = await commitTaskHistoryIntent({ kind: "patch", id: "A", patch: { isFavorited: true } })
	const patched = result.find((entry) => entry.id === "A")
	assert.equal(patched?.isFavorited, true)
	assert.equal(patched?.tokensIn, 1234, "未参与本次修改的字段必须原样保留")
	assert.equal(patched?.size, 9)
})

test("④ upsert 是字段合并：只带部分字段不会清空旧值", async () => {
	await seed([item("A", { tokensOut: 77, modelId: "m-1" })])

	const merged = await commitTaskHistoryIntent({ kind: "upsert", item: { id: "A", task: "renamed" } as HistoryItem })
	const entry = merged.find((it) => it.id === "A")
	assert.equal(entry?.task, "renamed")
	assert.equal(entry?.tokensOut, 77)
	assert.equal(entry?.modelId, "m-1")
})

test("⑤ 「删除全部（保留收藏）」按落盘时的收藏位判断", async () => {
	await seed([item("A", { isFavorited: true }), item("B")])

	// 另一个窗口刚把 C 标成收藏
	await commitTaskHistoryIntent({ kind: "patch", id: "B", patch: { isFavorited: true } })

	const remaining = await commitTaskHistoryIntent({ kind: "dropNonFavorites" })
	assert.deepEqual(remaining.map((entry) => entry.id).sort(), ["A", "B"])

	// 「全部删除」也是同一通道，落盘为空数组
	assert.deepEqual(await commitTaskHistoryIntent({ kind: "keepOnly", ids: [] }), [])
	assert.deepEqual(await onDisk(), [])
})

test("⑥ 同进程并发 20 条 upsert 一条不丢", async () => {
	await seed([])

	await Promise.all(Array.from({ length: 20 }, (_, i) => commitTaskHistoryIntent({ kind: "upsert", item: item(`T${i}`) })))

	const ids = (await onDisk()).map((entry) => entry.id)
	assert.equal(ids.length, 20)
	for (let i = 0; i < 20; i++) {
		assert.ok(ids.includes(`T${i}`), `T${i} 应已落盘`)
	}
})

test("⑦ 索引损坏时拒绝写入，原字节保持不变", async () => {
	const target = await getTaskHistoryStateFilePath()
	await fs.writeFile(target, "{", "utf8")
	resetTaskHistoryDiskCache()

	await assert.rejects(() => commitTaskHistoryIntent({ kind: "upsert", item: item("A") }), /已损坏/)
	assert.equal(await fs.readFile(target, "utf8"), "{", "损坏文件不能被顺手覆盖")
})

test("⑧ 锁用完即释放，且没有待落盘意图泄漏", async () => {
	await seed([])
	assert.equal(isTaskHistoryIntentPending(), false)

	const pending = commitTaskHistoryIntent({ kind: "upsert", item: item("A") })
	assert.equal(isTaskHistoryIntentPending(), true, "提交期间应标记为「有待落盘意图」，监视回调才能让位")
	await pending

	assert.equal(isTaskHistoryIntentPending(), false)
	const lockPath = `${await getTaskHistoryStateFilePath()}.lock`
	assert.equal(fsSync.existsSync(lockPath), false, "锁文件必须删掉，否则下次写入会等到超时")
})

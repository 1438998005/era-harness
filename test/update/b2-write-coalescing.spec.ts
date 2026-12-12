/**
 * 08 #308 / 外部报告 B2：流式预览逐块整份落盘。
 *
 * 会话 24KB、刷 100 块 ⇒ 8MB 级写放大。修法是把「只改正在流式输出的那条消息正文」
 * 的保存压进 800ms 合并窗口，同时在所有「必须立刻见到盘上内容」的边界强制提交。
 *
 * 这类行为难在单测里跑真定时器（依赖磁盘任务目录），因此锁结构 + 判据方向。
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

const repoRoot = process.cwd()
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), "utf8")

function stripComments(src: string): string {
	return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
}

const src = stripComments(read("src/core/task/message-state.ts"))

test("B2：只有 partial 消息且只改 text 才进合并窗口", () => {
	const start = src.indexOf("private isPreviewOnlyUpdate(")
	assert.ok(start > 0, "缺 isPreviewOnlyUpdate 判据")
	const body = src.slice(start, src.indexOf("private scheduleSave", start))
	assert.match(body, /message\.partial !== true/, "非 partial 消息必须立即落盘")
	assert.match(body, /keys\.length === 1 && keys\[0\] === "text"/, "只有单键 text 变化才可合并")
})

test("B2：updateClineMessage 预览路径走排期而非直接写盘", () => {
	const start = src.indexOf("async updateClineMessage(")
	assert.ok(start > 0)
	const body = src.slice(start, src.indexOf("async deleteClineMessage", start))
	assert.match(body, /if \(this\.isPreviewOnlyUpdate\(this\.clineMessages\[index\], updates\)\) \{/, "预览判定没接上")
	assert.match(body, /this\.scheduleSave\(\)/, "预览路径应排队")
	const scheduleAt = body.indexOf("this.scheduleSave()")
	const immediateAt = body.indexOf("await this.saveClineMessagesAndUpdateHistoryInternal()")
	assert.ok(immediateAt > scheduleAt, "非预览路径仍应立刻落盘")
})

test("B2：合并窗口有上限，且定时器只挂一个", () => {
	assert.match(src, /PREVIEW_SAVE_INTERVAL_MS = 800/, "合并窗口应为 800ms")
	const start = src.indexOf("private scheduleSave(")
	const body = src.slice(start, start + 600)
	assert.match(body, /if \(this\.disposed \|\| this\.pendingSaveTimer\) \{\s*return/, "重复排期必须直接返回（只留一个定时器）")
})

test("B2：显式保存会先补提交挂起的预览写", () => {
	const start = src.indexOf("async saveClineMessagesAndUpdateHistory()")
	const body = src.slice(start, src.indexOf("async addToApiConversationHistory", start))
	assert.match(body, /if \(this\.pendingSaveTimer\) \{\s*clearTimeout\(this\.pendingSaveTimer\)/, "显式保存未清理挂起的定时器")
	assert.ok(
		body.indexOf("clearTimeout") < body.indexOf("saveClineMessagesAndUpdateHistoryInternal"),
		"必须先清定时器再落盘，避免同一次状态写两遍",
	)
})

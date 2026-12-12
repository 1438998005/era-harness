/**
 * 08 #308 / 外部报告 A3：`scanLabels` 原先「只要有脚本要改就整树扫」，
 * 大工程几千个文件全量读一遍，绝大多数改动其实只是加内容、不可能删掉定义。
 *
 * 这里锁的是**判据方向**：宁可多扫，不许漏扫。
 */
import assert from "node:assert/strict"
import test from "node:test"
import { shouldScanLabels } from "../../src/core/update/plan"
import type { PlanEntry } from "../../src/core/update/types"

const entry = (path: string, action: PlanEntry["action"]): PlanEntry => ({
	path,
	action,
	reason: "upstream-add",
})

const texts = (local: string | null, theirs: string | null) => ({ local, theirs })

test("A3：只有新增文件（无删除、无变短）不建索引", () => {
	const contents = new Map([["ERB/a.ERB", texts(null, "PRINTFORM 新函数\n")]])
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "write")], contents), false)
})

test("A3：上游新版更长（只加内容）不建索引", () => {
	const contents = new Map([["ERB/a.ERB", texts("PRINTFORM A\n", "PRINTFORM A\nPRINTFORM B\n")]])
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "write")], contents), false)
})

test("A3：上游新版更短（可能少了定义）必须建索引", () => {
	const contents = new Map([["ERB/a.ERB", texts("PRINTFORM A\nPRINTFORM B\n", "PRINTFORM A\n")]])
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "write")], contents), true)
})

test("A3：删脚本文件必须建索引", () => {
	const contents = new Map<string, { local: string | null; theirs: string | null }>()
	assert.equal(shouldScanLabels([entry("ERB/old.ERB", "delete")], contents), true)
})

test("A3：非脚本扩展名不触发索引", () => {
	const contents = new Map([["README.md", texts("很长的说明\n", "短\n")]])
	assert.equal(shouldScanLabels([entry("README.md", "write")], contents), false)
})

test("A3：CSV 变短不触发索引（标签只活在 ERB/ERH）", () => {
	const contents = new Map([["CSV/Talk.csv", texts("很长的一行数据\n", "短\n")]])
	assert.equal(shouldScanLabels([entry("CSV/Talk.csv", "write")], contents), false)
})

test("A3：冲突项一律建索引（合并结果可能比两边都短）", () => {
	const contents = new Map([["ERB/a.ERB", texts("PRINTFORM A\n", "PRINTFORM A\nPRINTFORM B\n")]])
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "conflict")], contents), true)
})

test("A3：保留（不写盘）不触发索引", () => {
	const contents = new Map([["ERB/a.ERB", texts("PRINTFORM A\nPRINTFORM B\n", "PRINTFORM A\n")]])
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "keep")], contents), false)
})

test("A3：拿不到正文时保守建索引（宁可多扫）", () => {
	const contents = new Map<string, { local: string | null; theirs: string | null }>()
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "write")], contents), true)
})

test("A3：没有内容闸门输入时如实不扫（与既有行为一致）", () => {
	assert.equal(shouldScanLabels([entry("ERB/a.ERB", "delete")], undefined), false)
})

test("A3：service 接线——只有判据为真才 scanLabels", async () => {
	const fs = await import("node:fs")
	const path = await import("node:path")
	const src = fs.readFileSync(path.join(process.cwd(), "src/core/update/service.ts"), "utf8")
	const call = src.indexOf("await scanLabels(")
	assert.ok(call > 0, "service 里应当仍然调用 scanLabels")
	const guard = src.lastIndexOf("shouldScanLabels(draft.entries, gateInput.contents)", call)
	assert.ok(guard > 0 && call - guard < 400, "scanLabels 必须被 shouldScanLabels 判据守住")
})

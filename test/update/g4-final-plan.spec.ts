/**
 * KB 08 #304：G4 必须按**最终计划**评估「上游删了函数，还有没有人调」。
 *
 * 旧实现逐文件比较 local vs theirs，四类场景会漏报或误报：
 * ① 整文件删除（delete 根本不进候选，`collectGateContents` 只取 write/conflict）；
 * ② 清空（`!texts.theirs` 把空串当「没有内容」直接 continue）；
 * ③ 跨文件搬迁（新文件在同批里补了同名定义，逐文件比较看不见 → 误报孤儿）；
 * ④ 合并/未决冲突（结果还没定就下结论）。
 *
 * 本文件同时钉住 ⑤：`@NAME` 的名字字符集要能吃日文（`@好感度`），
 * 且 `@EVENT_甲` / `@EVENT_乙` 不能被截成同一个 `EVENT_`。
 */

import assert from "node:assert/strict"
import test from "node:test"
import { extractDefinedLabels } from "../../src/core/update/gates"
import { buildLabelIndex, extractGlobalCallRefs } from "../../src/core/update/labels"
import { buildPlan } from "../../src/core/update/plan"
import type { LocalScan, RelPath, UpstreamSnapshot } from "../../src/core/update/types"

type Side = { local: string | null; theirs: string | null }

function makeScan(files: RelPath[]): LocalScan {
	return {
		root: "/g",
		files: new Map(files.map((rel) => [rel, { sha1: rel, size: 1, mtimeMs: 0 }])),
		batches: { batches: [], bulkPaths: new Set(), reliable: false, threshold: 0, total: files.length },
		excludedDirs: [],
		scannedAt: "",
	}
}

function makeTheirs(files: RelPath[]): UpstreamSnapshot {
	return { label: "develop@deadbeef", files: new Map(files.map((rel) => [rel, { sha1: `${rel}-t`, size: 2 }])) }
}

function makeBase(files: RelPath[]): Map<RelPath, { sha1: string }> {
	return new Map(files.map((rel) => [rel, { sha1: rel }]))
}

/** 基线指纹与本地不同的基线（用来制造「本地有改动」→ conflict） */
function makeStaleBase(files: RelPath[]): Map<RelPath, { sha1: string }> {
	return new Map(files.map((rel) => [rel, { sha1: `${rel}-old` }]))
}

const g4 = (plan: ReturnType<typeof buildPlan>) => (plan.gateFindings ?? []).filter((finding) => finding.gate === "G4")

/** 一条「本地 MOD 调了某个函数」的固定背景 */
function withCaller(label: string): Array<{ path: RelPath; text: string }> {
	return [{ path: "ERB/mod.ERB", text: `@MY_MOD\n\tCALL ${label}` }]
}

test("① 只改正文、函数还在 → 不报", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\n\tPRINT 1", theirs: "@FOO\n\tPRINT 2" }]])
	const plan = buildPlan({
		base: null,
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.deepEqual(g4(plan), [])
})

test("② 删掉函数、外部仍有调用 → 报孤儿", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\nRETURN\n@KEEP\nRETURN", theirs: "@KEEP\nRETURN" }]])
	const plan = buildPlan({
		base: makeBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	const findings = g4(plan)
	assert.equal(findings.length, 1)
	assert.equal(findings[0].path, "ERB/mod.ERB")
	assert.match(findings[0].detail, /FOO/)
})

test("③ 文件被清空（theirs 是空串，不是 null）→ 也算删光", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: "" }]])
	const plan = buildPlan({
		base: makeBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.equal(g4(plan).length, 1)
})

test("④ 整文件删除（delete 项只带 local）→ 它定义的函数同样要查调用方", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: null }]])
	const plan = buildPlan({
		base: makeBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/mod.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.equal(plan.entries.find((entry) => entry.path === "ERB/a.ERB")?.action, "delete")
	const findings = g4(plan)
	assert.equal(findings.length, 1)
	assert.equal(findings[0].path, "ERB/mod.ERB")
})

test("⑤ 同批搬迁到新文件 → 不报（新定义属于同一批改动）", () => {
	const contents = new Map<RelPath, Side>([
		["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: "" }],
		["ERB/b.ERB", { local: null, theirs: "@FOO\nRETURN" }],
	])
	const plan = buildPlan({
		base: null,
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB", "ERB/b.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.deepEqual(g4(plan), [])
})

test("⑥ 改动集之外还有定义 → 不报（用户自留副本）", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: "" }]])
	const plan = buildPlan({
		base: null,
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB", "ERB/copy.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex([...withCaller("FOO"), { path: "ERB/copy.ERB", text: "@FOO\nRETURN" }]),
	})
	assert.deepEqual(g4(plan), [])
})

test("⑦ 冲突未决 → 不下结论（合并后可能保留）", () => {
	const contents = new Map<RelPath, Side>([
		["ERB/a.ERB", { local: "@FOO\nRETURN\n@LOCAL_ONLY\nRETURN", theirs: "@OTHER\nRETURN" }],
	])
	const plan = buildPlan({
		base: makeStaleBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	const entry = plan.entries.find((candidate) => candidate.path === "ERB/a.ERB")
	assert.equal(entry?.action, "conflict", "本地有改动 + 上游也改 → 必须是未决冲突")
	assert.deepEqual(g4(plan), [])
})

test("⑧ 上游把函数搬到新文件（write 的 theirs 里有）→ 不报", () => {
	const contents = new Map<RelPath, Side>([
		["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: "" }],
		["ERB/z.ERB", { local: null, theirs: "@FOO\nRETURN" }],
	])
	const plan = buildPlan({
		base: null,
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB", "ERB/z.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.deepEqual(g4(plan), [])
})

test("⑨ 读不到改后内容（theirs 为 null）→ 如实不下结论", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@FOO\nRETURN", theirs: null }]])
	const plan = buildPlan({
		base: makeBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex(withCaller("FOO")),
	})
	assert.deepEqual(g4(plan), [])
})

test("⑩ 日文函数名：@好感度 被删 + 外部 CALL → 报孤儿", () => {
	const contents = new Map<RelPath, Side>([["ERB/a.ERB", { local: "@好感度上昇\nRETURN", theirs: "" }]])
	const plan = buildPlan({
		base: makeBase(["ERB/a.ERB", "ERB/mod.ERB"]),
		local: makeScan(["ERB/a.ERB", "ERB/mod.ERB"]),
		theirs: makeTheirs(["ERB/a.ERB"]),
		gateContents: contents,
		labelIndex: buildLabelIndex([{ path: "ERB/mod.ERB", text: "@MY_MOD\n\tCALL 好感度上昇" }]),
	})
	const findings = g4(plan)
	assert.equal(findings.length, 1)
	assert.match(findings[0].detail, /好感度上昇/)
})

test("⑪ 名字边界：@EVENT_甲 与 @EVENT_乙 是两个函数，不能被截成同一个", () => {
	const defs = extractDefinedLabels("@EVENT_甲\nRETURN\n@EVENT_乙\nRETURN\n@EVENT_丙, 1")
	assert.deepEqual([...defs.keys()], ["EVENT_甲", "EVENT_乙", "EVENT_丙"])

	const refs = extractGlobalCallRefs("ERB/x.ERB", "@X\n\tCALL EVENT_乙\n\tCALL @好感度上昇, 2")
	assert.deepEqual(
		refs.map((ref) => ref.target),
		["EVENT_乙", "好感度上昇"],
	)
})

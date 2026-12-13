/**
 * 解析验证基线（verify-baseline）的回归测试。
 *
 * 核心不变式：
 * 1. 身份归一：自身行号变化、消息内嵌的对方文件行号变化、路径大小写、绝对/相对路径
 *    都不得产生「新增」——否则常见编辑（口上文件顶部插一行）会批量误报。
 * 2. 差量按计数比较：新增/消失/未变三类，样本截断但计数完整。
 * 3. 基线键由「工程根 + 引擎文件名 + 解析目标」共同决定；原子写失败不留临时文件。
 *
 * 全程用临时目录与内存构造的诊断，不碰真实游戏目录。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import {
	applyBaseline,
	type BaselineFile,
	baselineKey,
	baselinePathFor,
	diffBaseline,
	loadBaseline,
	saveBaseline,
	tryApplyBaseline,
} from "../../src/core/era/verify-baseline"
import { aggregateParsedDiagnostics, createDiagnosticSink } from "../../src/core/era/verify-diagnostics"

const GAME_ROOT = "D:\\proj\\game"
const CONTEXT = { gameRoot: GAME_ROOT, engineFile: "Emuera_skiaV17.2_x64.exe", parseTarget: "D:\\proj\\game\\ERB" }

/** 便捷构造：一条诊断 → 聚合结果 */
function aggOf(
	root: string | undefined,
	lines: Array<{ kind: string; severity: number; file: string; line: number; message: string }>,
) {
	return aggregateParsedDiagnostics(lines, root)
}

// —— 身份归一 ——

test("身份归一：自身行号变化、消息内嵌对方行号变化都不算新增", () => {
	const before = aggOf(GAME_ROOT, [
		{
			kind: "other",
			severity: 2,
			file: "ERB\\A.ERB",
			line: 10,
			message: '函数"@FOO"已经被定义过(D:\\proj\\game\\ERB\\B.ERB的552行)',
		},
	])
	const after = aggOf(GAME_ROOT, [
		// 同一条诊断：自身行号 10→11，对方行号 552→553 —— 身份不变
		{
			kind: "other",
			severity: 2,
			file: "ERB\\A.ERB",
			line: 11,
			message: '函数"@FOO"已经被定义过(D:\\proj\\game\\ERB\\B.ERB的553行)',
		},
	])
	const baseline: BaselineFile = {
		version: 1,
		createdAt: "2026-12-12T00:00:00.000Z",
		gameRoot: GAME_ROOT,
		engineFile: CONTEXT.engineFile,
		parseTarget: CONTEXT.parseTarget,
		classCount: before.classes.length,
		diagnosticCount: before.total,
		entries: before.classes,
	}
	const cmp = diffBaseline(after, baseline)
	assert.equal(cmp.newCount, 0, "行号变化不得计为新增")
	assert.equal(cmp.removedCount, 0)
	assert.equal(cmp.unchangedCount, 1)
})

test("身份归一：绝对路径剥工程根、大小写不敏感、消息里的工程根替换为占位", () => {
	const a = aggOf(GAME_ROOT, [
		{
			kind: "percent-expr-not-string",
			severity: 2,
			file: "D:\\PROJ\\GAME\\ERB\\A.ERB",
			line: 1,
			message: "%%中的表达式结果不是字符串",
		},
	])
	const b = aggOf(GAME_ROOT, [
		{
			kind: "percent-expr-not-string",
			severity: 2,
			file: "d:/proj/game/ERB/A.ERB",
			line: 9,
			message: "%%中的表达式结果不是字符串",
		},
	])
	assert.equal(a.classes[0]?.file, b.classes[0]?.file, "大小写与斜杠方向不影响身份")
	assert.match(a.classes[0]?.file ?? "", /^erb\//, "绝对路径应剥成工程根相对")
})

// —— 聚合 ——

test("聚合计数：同类合并、非同类分开、快照按稳定顺序排序", () => {
	const sink = createDiagnosticSink(GAME_ROOT)
	sink.addLine(`警告Lv2:${GAME_ROOT}\\ERB\\A.ERB:第141行:%%中的表达式结果不是字符串`)
	sink.addLine(`警告Lv2:${GAME_ROOT}\\ERB\\A.ERB:第143行:%%中的表达式结果不是字符串`)
	sink.addLine("完全不是诊断的普通输出行")
	sink.addLine(`警告Lv1:${GAME_ROOT}\\ERB\\B.ERB:第7行:无法解析的标识符"x"`)
	const snap = sink.snapshot()
	assert.equal(snap.total, 3, "普通输出行不得计入")
	assert.equal(snap.classes.length, 2)
	const percent = snap.classes.find((c) => c.kind === "percent-expr-not-string")
	assert.ok(percent)
	assert.equal(percent.count, 2, "同类两条合并计数")
	assert.equal(percent.line, 141, "样本行号取首见")
	assert.equal(percent.file, "erb/a.erb")
	// 排序稳定：按 file 升序
	assert.deepEqual(
		snap.classes.map((c) => c.file),
		[...snap.classes.map((c) => c.file)].sort(),
	)
})

// —— 差量 ——

test("差量：新增/消失/未变三类计数正确，样本截断但计数完整", () => {
	const baselineEntries = Array.from({ length: 30 }, (_, i) => ({
		kind: "percent-expr-not-string" as const,
		severity: 2,
		file: `erb/old${i}.erb`,
		line: 1,
		message: "%%中的表达式结果不是字符串",
		count: 1,
	}))
	const baseline: BaselineFile = {
		version: 1,
		createdAt: "2026-12-12T00:00:00.000Z",
		gameRoot: GAME_ROOT,
		engineFile: CONTEXT.engineFile,
		parseTarget: CONTEXT.parseTarget,
		classCount: 30,
		diagnosticCount: 30,
		entries: baselineEntries,
	}
	const current = aggOf(GAME_ROOT, [
		...Array.from({ length: 25 }, (_, i) => ({
			kind: "percent-expr-not-string" as const,
			severity: 2,
			file: `erb/old${i}.erb`,
			line: 1,
			message: "%%中的表达式结果不是字符串",
		})),
		...Array.from({ length: 30 }, (_, i) => ({
			kind: "case-outside-selectcase" as const,
			severity: 2,
			file: `erb/new${i}.erb`,
			line: 2,
			message: "case的议论型selectcase一致吗",
		})),
	])
	const cmp = diffBaseline(current, baseline)
	assert.equal(cmp.newCount, 30, "新增 30 类")
	assert.equal(cmp.removedCount, 5, "消失 5 类")
	assert.equal(cmp.unchangedCount, 25)
	assert.equal(cmp.newSamples.length < 30, true, "新增样本应截断")
	assert.ok(cmp.newSamples.every((s) => s.file.startsWith("erb/new")))
})

// —— 键 ——

test("基线键：工程根、引擎文件名、解析目标任一变化都换键；相同则同键", () => {
	const base = baselineKey(CONTEXT)
	assert.equal(base, baselineKey({ ...CONTEXT }), "相同上下文同键")
	assert.notEqual(base, baselineKey({ ...CONTEXT, gameRoot: "D:\\proj\\game2" }))
	assert.notEqual(base, baselineKey({ ...CONTEXT, engineFile: "Emuera_skiaV16_x64.exe" }))
	assert.notEqual(base, baselineKey({ ...CONTEXT, parseTarget: "D:\\proj\\game\\ERB\\口上" }))
	assert.match(baselinePathFor("D:\\baselines", CONTEXT), /D:\\baselines\\[0-9a-f]{16}\.json$/i)
})

// —— 读写 ——

test("读写往返：save 后 load 得到相同数据；目录不存在时按需创建", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const file = path.join(dir, "nested", "b.json")
		const data: BaselineFile = {
			version: 1,
			createdAt: "2026-12-12T00:00:00.000Z",
			gameRoot: GAME_ROOT,
			engineFile: "engine.exe",
			parseTarget: "D:\\proj\\game\\ERB",
			classCount: 1,
			diagnosticCount: 2,
			entries: [{ kind: "unparseable-line", severity: 2, file: "erb/a.erb", line: 5, message: "无法解析的行", count: 2 }],
		}
		await saveBaseline(file, data)
		const loaded = await loadBaseline(file)
		assert.ok(loaded.data)
		assert.equal(loaded.error, undefined)
		assert.deepEqual(loaded.data, data)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("缺失与损坏：缺失返回无错误无数据；坏 JSON 与错误版本返回错误", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const missing = await loadBaseline(path.join(dir, "nope.json"))
		assert.equal(missing.data, undefined)
		assert.equal(missing.error, undefined)

		const corrupt = path.join(dir, "corrupt.json")
		await fs.writeFile(corrupt, "{ 不是 JSON")
		const bad = await loadBaseline(corrupt)
		assert.equal(bad.data, undefined)
		assert.match(bad.error ?? "", /解析基线失败/)

		const wrong = path.join(dir, "wrong.json")
		await fs.writeFile(wrong, JSON.stringify({ version: 99, entries: "x" }))
		const badVersion = await loadBaseline(wrong)
		assert.equal(badVersion.data, undefined)
		assert.match(badVersion.error ?? "", /基线格式无效/)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("写失败：rename 抛错时 saveBaseline 拒绝且不留临时文件", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const file = path.join(dir, "b.json")
		const data: BaselineFile = {
			version: 1,
			createdAt: "x",
			gameRoot: "r",
			engineFile: "e",
			parseTarget: "t",
			classCount: 0,
			diagnosticCount: 0,
			entries: [],
		}
		await assert.rejects(
			saveBaseline(file, data, {
				rename: async () => {
					throw new Error("EPERM 模拟")
				},
			}),
			/EPERM 模拟/,
		)
		const leftover = (await fs.readdir(dir)).filter((name) => name.includes(".tmp"))
		assert.deepEqual(leftover, [], "失败后不得残留临时文件")
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

// —— auto 模式与漂移 ——

test("auto 模式：无基线时记录（created），损坏时重建（recreated）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const context = CONTEXT
		const file = baselinePathFor(dir, context)
		const current = aggOf(GAME_ROOT, [
			{ kind: "unparseable-line", severity: 2, file: "erb/a.erb", line: 1, message: "无法解析的行" },
		])
		const first = await applyBaseline({ mode: "auto", path: file, current, context })
		assert.equal(first.mode, "record")
		assert.equal(first.created, true)
		assert.equal(first.recreated, undefined)

		// 基线损坏 → auto 重建并标记 recreated
		await fs.writeFile(file, "损坏的内容")
		const second = await applyBaseline({ mode: "auto", path: file, current, context })
		assert.equal(second.mode, "record")
		assert.equal(second.recreated, true)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("漂移提示：基线 100 类以上且半数以上消失时判定漂移；一致时不判定", () => {
	const make = (prefix: string) =>
		aggOf(
			GAME_ROOT,
			Array.from({ length: 200 }, (_, i) => ({
				kind: "percent-expr-not-string" as const,
				severity: 2,
				file: `${prefix}${i}.erb`,
				line: 1,
				message: "%%中的表达式结果不是字符串",
			})),
		)
	const baseline: BaselineFile = {
		version: 1,
		createdAt: "x",
		gameRoot: GAME_ROOT,
		engineFile: "e",
		parseTarget: "t",
		classCount: 200,
		diagnosticCount: 200,
		entries: make("erb/old").classes,
	}
	const drifted = diffBaseline(make("erb/other"), baseline)
	assert.equal(drifted.driftSuspected, true, "类别几乎全部更替应提示重建基线")
	const same = diffBaseline(make("erb/old"), baseline)
	assert.ok(!same.driftSuspected, "类别一致时不得提示漂移")
})

// —— 防御与失败路径（2026-12-13 晚审查批 #317–#319）——

test("loadBaseline：内容为 null/数组/数字时不抛异常，报格式无效（#319）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const file = path.join(dir, "weird.json")
		for (const body of ["null", "[1,2]", "42", '"str"']) {
			await fs.writeFile(file, body)
			const loaded = await loadBaseline(file)
			assert.equal(loaded.data, undefined, `${body} 不得给出 data`)
			assert.match(loaded.error ?? "", /基线格式无效/, `${body} 要报格式无效`)
			assert.equal(loaded.unreadable, undefined, "内容损坏不是「读不出」，要走重建")
		}
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("loadBaseline：文件读不出来（路径是目录）→ error + unreadable，与损坏区分（#317 口径）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const asDir = path.join(dir, "occupied.json")
		await fs.mkdir(asDir)
		const loaded = await loadBaseline(asDir)
		assert.equal(loaded.data, undefined)
		assert.match(loaded.error ?? "", /读取基线失败/)
		assert.equal(loaded.unreadable, true)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("auto：基线读不出来时跳过比对且不覆盖（读不出 ≠ 损坏，#317 口径）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const asDir = path.join(dir, "occupied.json")
		await fs.mkdir(asDir)
		const current = aggOf(GAME_ROOT, [
			{ kind: "unparseable-line", severity: 2, file: "erb/a.erb", line: 1, message: "无法解析的行" },
		])
		const cmp = await applyBaseline({ mode: "auto", path: asDir, current, context: CONTEXT })
		assert.equal(cmp.mode, "skipped")
		assert.equal(cmp.skipReason, "unreadable")
		assert.match(cmp.error ?? "", /读取基线失败/)
		// 没有把目录覆盖成文件——用户积累的基线原地不动
		assert.ok((await fs.stat(asDir)).isDirectory())
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("tryApplyBaseline：基线写盘失败返回 failed 不抛，主结果的计数完整带回（#318）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-"))
	try {
		const blocker = path.join(dir, "not-a-dir")
		await fs.writeFile(blocker, "x")
		const current = aggOf(GAME_ROOT, [
			{ kind: "unparseable-line", severity: 2, file: "erb/a.erb", line: 1, message: "无法解析的行" },
		])
		const cmp = await tryApplyBaseline({ mode: "record", path: path.join(blocker, "b.json"), current, context: CONTEXT })
		assert.equal(cmp.mode, "failed")
		assert.match(cmp.error ?? "", /基线写入失败/)
		assert.equal(cmp.currentTotal, current.total)
		assert.equal(cmp.currentClassCount, current.classes.length)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

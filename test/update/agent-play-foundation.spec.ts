/**
 * agent-play-plugin 借鉴落地的纯函数底座（报告 43 §5.1）：
 * reading-stamp（读数三件套）/ output-budget（预算与如实省略）/
 * log-incremental（文件 offset 增量与 log 差量）/ clidebug-proto（协议解析与动作选择）。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import {
	type CliButton,
	type CliState,
	chooseSmokeAction,
	describeAction,
	formatButtonsSummary,
	formatStateSummary,
	parseButtonsResult,
	parseLogResult,
	parseScreenResult,
	parseStateResult,
	pickFuzzAction,
	screenChanged,
	stateHasFields,
	stateMoved,
	stateSignature,
} from "../../src/core/era/clidebug-proto"
import { diffConsoleLog, readLogIncrement } from "../../src/core/era/log-incremental"
import { clampContent, clampNote, OUTPUT_BUDGETS } from "../../src/core/era/output-budget"
import { formatAge, formatClock, STALE_READING_MS, stampReading } from "../../src/core/era/reading-stamp"
import { mulberry32 } from "../../src/core/era/selftest"

// —— reading-stamp：读数三件套（来源 / 产生时刻 / 是否旧读数）——

test("读数三件套：新鲜读数写出处与相对时间，不标旧", () => {
	const now = Date.UTC(2027, 0, 2, 4, 5, 6)
	const result = stampReading({ source: "state 命令（本次调用）", atMs: now - 12_000 }, now)
	assert.equal(result.stale, false)
	assert.equal(result.ageMs, 12_000)
	assert.match(result.label, /^来源：state 命令（本次调用）；产生时刻：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}（12 秒前）$/)
	assert.ok(!result.label.includes("旧读数"))
})

test("读数三件套：超过 15 秒自动判旧并显式警告", () => {
	const now = 1_000_000_000
	const result = stampReading({ source: "Analysis.log", atMs: now - STALE_READING_MS - 1 }, now)
	assert.equal(result.stale, true)
	assert.ok(result.label.includes("旧读数"), "过期读数必须带 ⚠️ 旧读数")
})

test("读数三件套：显式 stale=true 优先于年龄；缺产生时刻如实写未知", () => {
	const fresh = stampReading({ source: "共享屏幕", atMs: Date.now(), stale: true })
	assert.equal(fresh.stale, true)
	assert.ok(fresh.label.includes("旧读数"))

	const unknown = stampReading({ source: "上一次 log 命令" })
	assert.equal(unknown.stale, false)
	assert.equal(unknown.ageMs, undefined)
	assert.ok(unknown.label.includes("产生时刻未知"))
})

test("formatAge / formatClock：说人话的时间换算", () => {
	assert.equal(formatAge(0), "刚刚")
	assert.equal(formatAge(1_400), "刚刚")
	assert.equal(formatAge(45_000), "45 秒前")
	assert.equal(formatAge(180_000), "3 分钟前")
	assert.equal(formatAge(7_200_000), "2 小时前")
	assert.equal(formatAge(2 * 86_400_000), "2 天前")
	assert.match(formatClock(Date.UTC(2027, 0, 2, 0, 0, 0)), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
})

// —— output-budget：预算常量化与如实省略 ——

test("预算常量集中在 OUTPUT_BUDGETS 一处", () => {
	assert.equal(OUTPUT_BUDGETS.screenChars, 6000)
	assert.equal(OUTPUT_BUDGETS.noteChars, 500)
	assert.equal(OUTPUT_BUDGETS.logTailChars, 2500)
	assert.equal(OUTPUT_BUDGETS.profileChars, 4000)
	assert.equal(OUTPUT_BUDGETS.outTailChars, 1200)
	assert.equal(OUTPUT_BUDGETS.consoleTailChars, 1600)
	assert.equal(OUTPUT_BUDGETS.stderrBytes, 65536)
	assert.equal(OUTPUT_BUDGETS.lineBufferBytes, 1048576)
	assert.equal(OUTPUT_BUDGETS.incrementalLogBytes, 8388608)
})

test("clampContent tail：保留尾部并写明省略的字符数与行数", () => {
	const result = clampContent("line1\nline2\nline3", 5)
	assert.equal(result.truncated, true)
	assert.equal(result.omittedChars, 12)
	assert.equal(result.omittedLines, 2)
	assert.equal(result.text, "……（已省略前面的 12 字符 / 2 行）\nline3")
})

test("clampContent head：保留开头并写明省略的字符数与行数", () => {
	const result = clampContent("line1\nline2\nline3", 5, { mode: "head" })
	assert.equal(result.truncated, true)
	assert.equal(result.omittedChars, 12)
	assert.equal(result.omittedLines, 3)
	assert.ok(result.text.startsWith("line1\n……（已省略后面的 12 字符 / 3 行）"))
})

test("clampContent：预算内原样返回，不产生省略标注", () => {
	const result = clampContent("短文本", 100)
	assert.deepEqual(result, { text: "短文本", truncated: false, omittedChars: 0, omittedLines: 0 })
})

test("clampNote：超长 note 截断并如实标注省略字符数", () => {
	const long = "x".repeat(30)
	const result = clampNote(long, 10)
	assert.equal(result, `${"x".repeat(10)}…（本条 note 已省略 20 字符）`)
	assert.equal(clampNote("  trimmed  ", 100), "trimmed")
})

// —— log-incremental：文件字节 offset 增量读 + ConsoleLog 差量 ——

test("readLogIncrement：从头读剥 BOM，按 offset 增量读新增，重写时 restarted", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-log-inc-"))
	const file = path.join(dir, "Analysis.log")
	await fs.writeFile(file, "\uFEFF第一行\n", "utf8")

	const first = await readLogIncrement({ filePath: file })
	assert.equal(first.exists, true)
	assert.equal(first.restarted, true)
	assert.equal(first.grew, true)
	assert.equal(first.text, "第一行\n")
	assert.equal(first.truncated, false)
	assert.equal(first.nextOffset, Buffer.byteLength("\uFEFF第一行\n", "utf8"))

	await fs.appendFile(file, "第二行\n", "utf8")
	const second = await readLogIncrement({ filePath: file, offset: first.nextOffset })
	assert.equal(second.restarted, false)
	assert.equal(second.grew, true)
	assert.equal(second.text, "第二行\n")
	assert.equal(second.nextOffset, Buffer.byteLength("\uFEFF第一行\n第二行\n", "utf8"))

	const none = await readLogIncrement({ filePath: file, offset: second.nextOffset })
	assert.equal(none.grew, false)
	assert.equal(none.text, "")
	assert.equal(none.nextOffset, second.nextOffset)

	// 文件被重写/缩短：原 offset 超出文件大小 → 从头读并标 restarted
	await fs.writeFile(file, "新内容\n", "utf8")
	const restarted = await readLogIncrement({ filePath: file, offset: second.nextOffset })
	assert.equal(restarted.restarted, true)
	assert.equal(restarted.text, "新内容\n")
})

test("readLogIncrement：文件不存在不抛错；超过 maxBytes 截断并给出可续读的 nextOffset", async () => {
	const missing = await readLogIncrement({ filePath: path.join(os.tmpdir(), "era-definitely-missing-xyz.log") })
	assert.equal(missing.exists, false)
	assert.equal(missing.text, "")
	assert.equal(missing.nextOffset, 0)

	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-log-inc-"))
	const file = path.join(dir, "big.log")
	await fs.writeFile(file, "a".repeat(2048), "utf8")
	const part1 = await readLogIncrement({ filePath: file, maxBytes: 1024 })
	assert.equal(part1.truncated, true)
	assert.equal(part1.nextOffset, 1024)
	assert.equal(part1.sizeBytes, 2048)

	const part2 = await readLogIncrement({ filePath: file, offset: part1.nextOffset, maxBytes: 1024 })
	assert.equal(part2.restarted, false)
	assert.equal(part2.truncated, false)
	assert.equal(part2.nextOffset, 2048)
	assert.equal(part2.text.length, 1024)
})

test("readLogIncrement：maxBytes 截断切在 UTF-8 多字节字符中间时回退到字符边界，拼接后无替换符", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-log-inc-"))
	const file = path.join(dir, "utf8.log")
	// 1023 个 ASCII + 3 字节汉字「中」（首字节落在 1024 边界内） + "z"
	const content = `${"a".repeat(1023)}中z`
	await fs.writeFile(file, content, "utf8")
	const totalBytes = Buffer.byteLength(content, "utf8")
	assert.equal(totalBytes, 1027)

	const part1 = await readLogIncrement({ filePath: file, maxBytes: 1024 })
	assert.equal(part1.truncated, true)
	assert.equal(part1.nextOffset, 1023, "不得把不完整的「中」切开：nextOffset 回到字符起点")
	assert.equal(part1.text, "a".repeat(1023))
	assert.ok(!part1.text.includes("\uFFFD"))

	const part2 = await readLogIncrement({ filePath: file, offset: part1.nextOffset, maxBytes: 1024 })
	assert.equal(part2.restarted, false)
	assert.equal(part2.truncated, false)
	assert.equal(part2.text, "中z")
	assert.equal(part2.nextOffset, totalBytes)
	assert.equal(part1.text + part2.text, content)

	// 调用方传入落在多字节字符中间的 offset（如 1024）：跳过续字节，从下一个字符起点解码
	const mid = await readLogIncrement({ filePath: file, offset: 1024 })
	assert.equal(mid.text, "z")
	assert.ok(!mid.text.includes("\uFFFD"))
	assert.equal(mid.nextOffset, totalBytes)
})

test("diffConsoleLog：首次全量 / 追加只回差量 / 缓冲重置标 reset / 尾部截断如实标注", () => {
	const first = diffConsoleLog(undefined, "abc")
	assert.equal(first.delta, false)
	assert.equal(first.reset, false)
	assert.equal(first.text, "abc")

	const appended = diffConsoleLog("abc", "abcdef")
	assert.equal(appended.delta, true)
	assert.equal(appended.reset, false)
	assert.equal(appended.text, "def")
	assert.equal(appended.totalChars, 6)

	const reset = diffConsoleLog("abcdef", "xyz")
	assert.equal(reset.delta, false)
	assert.equal(reset.reset, true)
	assert.equal(reset.text, "xyz")

	const clamped = diffConsoleLog(undefined, "x".repeat(30), 10)
	assert.equal(clamped.truncated, true)
	assert.equal(clamped.omittedChars, 20)
	assert.ok(clamped.text.includes("已省略前面的 20 字符"))
})

// —— clidebug-proto：解析 / 比较 / 动作选择 ——

test("协议解析：state / screen / buttons / log 的字段归一", () => {
	const state = parseStateResult({ state: "Main", isInProcess: false, isWaitInput: true, inputType: "Integer" })
	assert.deepEqual(state, { state: "Main", isInProcess: false, isWaitInput: true, inputType: "Integer" })
	assert.deepEqual(parseStateResult({}), {
		state: undefined,
		isInProcess: undefined,
		isWaitInput: undefined,
		inputType: undefined,
	})

	const screen = parseScreenResult({ lines: ["a", 3, "b"], divs: [{ top: 1, lines: ["x", null] }, "bad"] })
	assert.deepEqual(screen.lines, ["a", "b"])
	assert.equal(screen.text, "a\nb")
	assert.deepEqual(screen.divs, [{ top: 1, lines: ["x"] }])

	const buttons = parseButtonsResult({
		buttons: [{ index: 2, text: "确定", value: "1", isInteger: true }, { text: "缺 index 的按钮" }],
	})
	assert.deepEqual(buttons, [
		{ index: 2, text: "确定", value: "1", isInteger: true },
		{ index: 1, text: "缺 index 的按钮", value: undefined, isInteger: undefined },
	])
	assert.deepEqual(parseButtonsResult({ buttons: "nope" }), [])
	assert.equal(parseLogResult({ log: "hello" }), "hello")
	assert.equal(parseLogResult({}), undefined)
})

test("状态/画面比较：moved 与 screenChanged 缺一侧时必须是 undefined 而不是 false", () => {
	const before: CliState = { state: "Main", isWaitInput: true, inputType: "AnyKey" }
	assert.equal(stateSignature(before), "Main|wait|AnyKey")
	assert.equal(stateMoved(before, { ...before }), false)
	assert.equal(stateMoved(before, { ...before, inputType: "Integer" }), true)
	assert.equal(stateMoved(before, { state: "Main", isWaitInput: false, inputType: "AnyKey" }), true)
	assert.equal(stateMoved(before, undefined), undefined)
	assert.equal(stateMoved({}, {}), undefined)
	assert.equal(stateHasFields({}), false)
	assert.equal(stateHasFields({ isWaitInput: false }), true)

	const screenA = parseScreenResult({ lines: ["a"] })
	const screenB = parseScreenResult({ lines: ["b"] })
	assert.equal(screenChanged(screenA, screenB), true)
	assert.equal(screenChanged(screenA, parseScreenResult({ lines: ["a"] })), false)
	assert.equal(screenChanged(undefined, screenB), undefined)
})

test("摘要与动作描述：状态、按钮、三种动作的展示文本", () => {
	assert.equal(
		formatStateSummary({ state: "Main", isInProcess: false, isWaitInput: true, inputType: "Integer" }),
		"state=Main · isInProcess=false · isWaitInput=true · inputType=Integer",
	)
	assert.equal(formatStateSummary(undefined), "未知（没有 state 读数）")
	assert.equal(formatButtonsSummary([]), "（没有按钮）")
	assert.equal(
		formatButtonsSummary([
			{ index: 0, text: "是" },
			{ index: 1, text: "否" },
		]),
		"[0] 是；[1] 否",
	)
	assert.equal(describeAction({ kind: "click", index: 2 }), "click 2")
	assert.equal(describeAction({ kind: "input", text: "1" }), 'input "1"')
	assert.equal(describeAction({ kind: "key", key: "Enter" }), "key Enter")
})

test("chooseSmokeAction：有按钮点 index 最小者；否则按 inputType 输入或按 Enter", () => {
	const buttons: CliButton[] = [
		{ index: 3, text: "后" },
		{ index: 1, text: "先" },
	]
	const click = chooseSmokeAction(buttons, { inputType: "Integer" })
	assert.equal(click.kind, "click")
	assert.equal(click.index, 1)
	assert.equal(click.detail, "click 1")

	assert.deepEqual(chooseSmokeAction([], { inputType: "Integer" }), {
		kind: "input",
		text: "1",
		detail: 'input "1"',
		reason: "inputType=Integer，输入整数 1",
	})
	assert.equal(chooseSmokeAction([], { inputType: "String" }).text, "a")
	const key = chooseSmokeAction([], {})
	assert.equal(key.kind, "key")
	assert.equal(key.key, "Enter")
})

test("pickFuzzAction：同 seed 序列可复现；无按钮时按 inputType 输入或随机键", () => {
	const buttons: CliButton[] = [
		{ index: 0, text: "A" },
		{ index: 1, text: "B" },
	]
	const sequence = (seed: number) => {
		const rand = mulberry32(seed)
		return Array.from({ length: 6 }, () => pickFuzzAction(rand, buttons, { inputType: "Integer" }).detail)
	}
	assert.deepEqual(sequence(7), sequence(7), "同 seed 的动作序列必须一致")
	assert.ok(sequence(7).every((detail) => /^(click \d|input "[1-3]")$/.test(detail)))

	const keyOnly = pickFuzzAction(mulberry32(3), [], {})
	assert.equal(keyOnly.kind, "key")
	assert.ok(["Enter", "Space", "Z", "X"].includes(keyOnly.key ?? ""))
	const stringInput = pickFuzzAction(mulberry32(11), [], { inputType: "String" })
	assert.equal(stringInput.kind, "input")
	assert.equal(stringInput.text, "a")

	// 同 seed 的随机源本身可复现，不同 seed 有差异
	const a1 = mulberry32(1)
	const a2 = mulberry32(1)
	const b1 = mulberry32(2)
	const seqA = Array.from({ length: 4 }, () => a1())
	const seqA2 = Array.from({ length: 4 }, () => a2())
	const seqB = Array.from({ length: 4 }, () => b1())
	assert.deepEqual(seqA, seqA2)
	assert.notDeepEqual(seqA, seqB)
})

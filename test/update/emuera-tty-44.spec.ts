/**
 * 报告 44（emuera-tty 借鉴）落地批测试：
 * - B1 状态尾巴：act/sync 结果固定附「waiting for + buttons」，formatWaitingDescription 各态（含缺字段）；
 * - B3 WAIT 连过：autoPassWaits 只连「纯 WAIT」（isWaitInput + 无 inputType + 无按钮），
 *   计数 waitsPassed，到真实输入/按钮/上限即停；默认 0 不连过；
 * - A1 答案序列：smoke/fuzz 的 SelfTestResult.answers（重放语义）与报告段；
 * - B7 MCP instructions 常量接线（核心库另有单测）；
 * - 接线元测试：pass_waits 进 toolParamNames 与 era_drive spec。
 */

import assert from "node:assert/strict"
import test from "node:test"
import { toolParamNames } from "../../src/core/assistant-message"
import { formatWaitingDescription } from "../../src/core/era/clidebug-proto"
import { type DriverEngine, type DriverMemory } from "../../src/core/era/driver-engine"
import { actOnEngine, MAX_AUTO_PASS_WAITS, syncEngine } from "../../src/core/era/driver-session"
import { runCliDebugSelfTest } from "../../src/core/era/selftest"
import { formatSelfTestReport } from "../../src/core/era/verify-report"
import { era_drive_variants } from "../../src/core/prompts/system-prompt/tools/era_drive"
import { FAKE_ENGINE_DRIVER, fakeSpawn, makeFakeExe } from "./clidebug-fake-engine"

interface MutableWorld {
	state: { state?: string; isInProcess?: boolean; isWaitInput?: boolean; inputType?: string }
	screen: string[]
	events: Array<Record<string, unknown>>
}

type WorldState = MutableWorld["state"]

/** 连过测试专用内存引擎：taps < plainRounds 时动作后仍是纯 WAIT，之后变 int 输入 */
function makePlainWaitEngine(plainRounds: number, buttons: Array<{ index: number; text: string }> = []) {
	const world: MutableWorld = {
		state: { state: "Main", isInProcess: false, isWaitInput: true, inputType: "" },
		screen: ["提示"],
		events: [],
	}
	let taps = 0
	const requests: Array<Record<string, unknown>> = []
	const engine: DriverEngine = {
		request: async (cmd) => {
			requests.push(cmd)
			const name = String(cmd.cmd)
			if (name === "state") {
				return { ...world.state }
			}
			if (name === "screen") {
				return { lines: [...world.screen] }
			}
			if (name === "buttons") {
				return { buttons: taps < plainRounds ? [] : buttons }
			}
			if (name === "key" || name === "input" || name === "click") {
				taps += 1
				world.state = { ...world.state, inputType: taps < plainRounds ? "" : "int" }
				world.screen = [`第 ${taps} 次提示`]
				world.events.push({ type: "wait", inputType: taps < plainRounds ? "" : "int" })
				return { ok: true }
			}
			throw new Error(`unknown cmd: ${name}`)
		},
		events: () => world.events,
		isExited: () => false,
	}
	return { engine, requests }
}

test("B3 连过：纯 WAIT 按 Enter 连过并计数，到真实输入即停", async () => {
	// plainRounds 含主动作在内：主动作吃掉第 1 个 tap，之后还剩 2 个纯 WAIT 可连过
	const { engine, requests } = makePlainWaitEngine(3)
	const result = await actOnEngine(
		engine,
		{} as DriverMemory,
		{ kind: "key", key: "Enter" },
		{
			settleTimeoutMs: 1500,
			autoPassWaits: 5,
		},
	)
	assert.equal(result.waitsPassed, 2, "两个纯 WAIT 都应连过")
	assert.equal(result.state?.inputType, "int", "停在 int 输入")
	assert.ok(
		result.notes.some((note) => note.includes("连过了 2 个纯 WAIT")),
		"notes 必须报告连过数",
	)
	const keyCount = requests.filter((cmd) => cmd.cmd === "key").length
	assert.equal(keyCount, 3, "主动作 1 次 + 连过 2 次")
})

test("B3 连过：上限截断——不超过 MAX_AUTO_PASS_WAITS", async () => {
	const { engine } = makePlainWaitEngine(Number.POSITIVE_INFINITY)
	const result = await actOnEngine(
		engine,
		{} as DriverMemory,
		{ kind: "key", key: "Enter" },
		{
			settleTimeoutMs: 1500,
			autoPassWaits: MAX_AUTO_PASS_WAITS,
		},
	)
	assert.equal(result.waitsPassed, MAX_AUTO_PASS_WAITS)
})

test("B3 连过：Enter 没换来新 wait 事件就停，不盲按烧满上限", async () => {
	// 卡住的引擎：第一次 Enter 还发 wait 事件，之后状态停在纯 WAIT 但不再发任何 wait 事件。
	// settled 的 state.isWaitInput 兜底会把这种回合判成 settled=true——连过必须认 wait 事件，不能认兜底。
	const world: MutableWorld = {
		state: { state: "Main", isInProcess: false, isWaitInput: true, inputType: "" },
		screen: ["提示"],
		events: [],
	}
	let taps = 0
	const requests: Array<Record<string, unknown>> = []
	const engine: DriverEngine = {
		request: async (cmd) => {
			requests.push(cmd)
			const name = String(cmd.cmd)
			if (name === "state") return { ...world.state }
			if (name === "screen") return { lines: [...world.screen] }
			if (name === "buttons") return { buttons: [] }
			if (name === "key" || name === "input" || name === "click") {
				taps += 1
				world.screen = [`第 ${taps} 次提示`]
				if (taps === 1) {
					world.events.push({ type: "wait", inputType: "" })
				}
				return { ok: true }
			}
			throw new Error(`unknown cmd: ${name}`)
		},
		events: () => world.events,
		isExited: () => false,
	}
	const result = await actOnEngine(
		engine,
		{} as DriverMemory,
		{ kind: "key", key: "Enter" },
		{
			settleTimeoutMs: 1500,
			autoPassWaits: 5,
		},
	)
	assert.equal(result.waitsPassed, 0, "没被引擎确认过（无新 wait 事件）的 Enter 不计入连过数")
	assert.ok(
		result.notes.some((note) => note.includes("不再自动连过")),
		"停止原因要写进 notes",
	)
	const keyCount = requests.filter((cmd) => cmd.cmd === "key").length
	assert.equal(keyCount, 2, "主动作 1 次 + 尝试 1 次即停（不是 1+5 次）")
})

test("B3 连过：默认不连过（waitsPassed=0，不追加 Enter）", async () => {
	const { engine, requests } = makePlainWaitEngine(2)
	const result = await actOnEngine(engine, {} as DriverMemory, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1500 })
	assert.equal(result.waitsPassed, 0)
	const keyCount = requests.filter((cmd) => cmd.cmd === "key").length
	assert.equal(keyCount, 1)
})

test("B3 连过：有按钮的等待不算纯 WAIT，不连过", async () => {
	const { engine } = makePlainWaitEngine(0, [{ index: 0, text: "开始" }])
	const result = await actOnEngine(
		engine,
		{} as DriverMemory,
		{ kind: "key", key: "Enter" },
		{
			settleTimeoutMs: 1500,
			autoPassWaits: 5,
		},
	)
	assert.equal(result.waitsPassed, 0, "有按钮时应停住让 agent 决定点哪个")
	assert.equal(result.buttons.length, 1, "状态尾巴带按钮清单")
})

test("B1 状态尾巴：act 结果固定附 waiting 与 buttons", async () => {
	const { engine } = makePlainWaitEngine(0, [{ index: 3, text: "下一页" }])
	const result = await actOnEngine(engine, {} as DriverMemory, { kind: "click", index: 3 }, { settleTimeoutMs: 1500 })
	assert.ok(result.waiting?.length, "waiting 描述必须存在")
	// 协议解析恒含 value/isInteger 键（本例未给值，为 undefined；deepStrictEqual 把 own property 算进去）
	assert.deepEqual(result.buttons, [{ index: 3, text: "下一页", value: undefined, isInteger: undefined }])
	assert.equal(typeof result.buttonsAtMs, "number", "尾巴 buttons 必须带读数时刻")
})

test("B1 状态尾巴：syncEngine 结果带 waiting 一句话", async () => {
	const { engine } = makePlainWaitEngine(1)
	const result = await syncEngine(engine, {} as DriverMemory)
	assert.ok(result.waiting?.includes("WAIT") || result.waiting?.includes("输入"), "sync 也要报告等什么")
})

test("B1 formatWaitingDescription：各态描述（含缺字段）", () => {
	assert.ok(formatWaitingDescription(undefined).includes("未知"))
	assert.ok(formatWaitingDescription({ state: "Main", isWaitInput: false }).includes("处理中"))
	assert.ok(formatWaitingDescription({ state: "Main", isWaitInput: true, inputType: "int" }).includes("数字"))
	assert.ok(formatWaitingDescription({ state: "Main", isWaitInput: true, inputType: "str" }).includes("文本"))
	assert.ok(
		formatWaitingDescription({ state: "Main" }).includes("缺 isWaitInput"),
		"缺 isWaitInput 字段的读数不许当成已等待（WAIT）",
	)
	const wait = formatWaitingDescription({ state: "Main", isWaitInput: true, inputType: "" })
	assert.ok(wait.includes("WAIT"), `纯 WAIT 描述提到 WAIT：${wait}`)
})

test("A1 答案序列：smoke 端到端——answers 记录每步动作，报告含答案序列段", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugSelfTest({
		exePath,
		scenario: "smoke",
		allowProgress: true,
		bootTimeoutMs: 8000,
		spawnFn: fakeSpawn(FAKE_ENGINE_DRIVER),
	})
	assert.ok(result.answers.length >= 1, "smoke 至少一条答案")
	assert.match(result.answers[0] ?? "", /click|input|key/, "答案是 describeAction 形态")
	assert.equal(typeof result.waitsPassed, "number")
	const report = formatSelfTestReport({ fileName: "Emuera_fake.exe", filePath: exePath, sizeBytes: 1 }, result)
	assert.ok(report.includes("## 答案序列"), "报告必须带答案序列段（重放语义）")
})

test("接线元测试：pass_waits 进 toolParamNames 与 era_drive spec", () => {
	assert.ok((toolParamNames as readonly string[]).includes("pass_waits"), "XML 模式参数白名单缺 pass_waits")
	const spec = era_drive_variants[0]
	assert.ok(
		spec?.parameters.some((parameter) => parameter.name === "pass_waits"),
		"era_drive spec 缺 pass_waits 参数",
	)
})

/**
 * era_verify 的 smoke / fuzz 自测语义（报告 43 §5.1 P1-1 / KB 33 §33.3）：
 * 到达输入等待、按按钮/inputType 选动作、fuzz 同 seed 可复现、
 * allow_progress 硬要求、settled=false 判 FAIL、丢键双判据重试、致命错误判定。
 */

import assert from "node:assert/strict"
import test from "node:test"
import type { CliButton, CliDebugJson, CliState } from "../../src/core/era/clidebug-proto"
import { MAX_AUTO_PASS_WAITS } from "../../src/core/era/driver-session"
import { runCliDebugSelfTest, runSelfTest, type SelfTestSession } from "../../src/core/era/selftest"
import { formatSelfTestReport } from "../../src/core/era/verify-report"
import { FAKE_ENGINE_DRIVER, fakeSpawn, makeFakeExe } from "./clidebug-fake-engine"

interface FakeSessionOptions {
	inputType?: string
	buttons?: CliButton[]
	waitInput?: boolean
	exited?: boolean
	out?: string
	logText?: () => string
	/** 每个动作的耗时（毫秒），用于验证整次自测的总时长预算 */
	stepDelayMs?: number
	onAction?: (ctx: {
		step: number
		actions: string[]
		events: CliDebugJson[]
		mutable: { state: CliState; screen: string[] }
	}) => void
}

function makeSession(options: FakeSessionOptions = {}) {
	const events: CliDebugJson[] = [{ type: "wait", inputType: options.inputType ?? "AnyKey" }]
	const actions: string[] = []
	const mutable = {
		state: {
			state: "Main",
			isInProcess: false,
			isWaitInput: options.waitInput ?? true,
			inputType: options.inputType ?? "AnyKey",
		} as CliState,
		screen: ["初始画面"],
	}
	let step = 0
	const afterAction = async () => {
		if ((options.stepDelayMs ?? 0) > 0) {
			await new Promise((resolve) => setTimeout(resolve, options.stepDelayMs))
		}
		step += 1
		options.onAction?.({ step, actions, events, mutable })
	}
	const session: SelfTestSession = {
		pid: 4242,
		hello: () => ({ protocol: 1, version: "19.0.1" }),
		waitForInput: async () => (options.waitInput === false ? undefined : { inputType: options.inputType ?? "AnyKey" }),
		state: async () => ({ ...mutable.state }),
		screen: async () => ({ lines: [...mutable.screen], divs: [], text: mutable.screen.join("\n") }),
		buttons: async () => options.buttons ?? [],
		key: async (key) => {
			actions.push(`key ${key}`)
			await afterAction()
		},
		input: async (text) => {
			actions.push(`input ${text}`)
			await afterAction()
		},
		click: async (index) => {
			actions.push(`click ${index}`)
			await afterAction()
		},
		log: async () => options.logText?.() ?? "log ok",
		outText: () => options.out ?? "",
		events: () => events,
		isExited: () => options.exited ?? false,
		getExitCode: () => undefined,
		wasKilled: () => false,
	}
	return { session, actions, events, mutable }
}

test("smoke：到达输入等待后点 index 最小的按钮，动作后实时复核 moved/settled", async () => {
	const hooked = makeSession({
		buttons: [
			{ index: 2, text: "取消" },
			{ index: 0, text: "开始游戏" },
		],
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "Integer" })
		},
	})
	const result = await runSelfTest(hooked.session, { scenario: "smoke", settleTimeoutMs: 1500 })
	assert.deepEqual(hooked.actions, ["click 0"])
	assert.equal(result.scenario, "smoke")
	assert.equal(result.ok, true)
	assert.equal(result.reachedInputWait, true)
	assert.equal(result.actions.length, 1)
	assert.equal(result.actions[0]?.kind, "click")
	assert.ok(result.actions[0]?.detail.includes("click 0"))
	assert.equal(result.actions[0]?.settled, true)
	assert.equal(result.actions[0]?.moved, true)
	assert.equal(result.state?.state, "S1")
	assert.equal(result.buttonsSummary, "[2] 取消；[0] 开始游戏")
	assert.equal(result.checks.find((check) => check.name === "input-wait")?.ok, true)
	assert.equal(result.checks.find((check) => check.name === "step-1")?.ok, true)
	assert.equal(result.checks.find((check) => check.name === "no-fatal")?.ok, true)
	assert.equal(result.checks.find((check) => check.name === "process")?.ok, true)
	assert.equal(result.logTail, "log ok")
})

test("smoke：没有按钮时按 inputType 输入 1 / a，否则按 Enter", async () => {
	const number = makeSession({
		inputType: "Integer",
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "Integer" })
		},
	})
	const numberResult = await runSelfTest(number.session, { scenario: "smoke", settleTimeoutMs: 1500 })
	assert.deepEqual(number.actions, ["input 1"])
	assert.equal(numberResult.ok, true)

	const str = makeSession({
		inputType: "String",
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "String" })
		},
	})
	const strResult = await runSelfTest(str.session, { scenario: "smoke", settleTimeoutMs: 1500 })
	assert.deepEqual(str.actions, ["input a"])
	assert.equal(strResult.ok, true)

	const anyKey = makeSession({
		inputType: "",
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const keyResult = await runSelfTest(anyKey.session, { scenario: "smoke", settleTimeoutMs: 1500 })
	// B3 连过：inputType 为空即纯 WAIT，smoke 默认连过——主动作 1 次 + 连过至多 MAX_AUTO_PASS_WAITS 次 Enter
	assert.equal(anyKey.actions.length, 1 + MAX_AUTO_PASS_WAITS)
	assert.ok(
		anyKey.actions.every((action) => action === "key Enter"),
		"连过步骤与主动作一样都按 Enter",
	)
	assert.equal(keyResult.ok, true)
})

test("fuzz：同 seed 跑两次动作序列完全一致，steps 步都记录检查项", async () => {
	const build = () =>
		makeSession({
			inputType: "Integer",
			buttons: [
				{ index: 0, text: "A" },
				{ index: 1, text: "B" },
			],
			onAction: ({ step, mutable, events }) => {
				mutable.state = { ...mutable.state, state: `S${step}` }
				mutable.screen = [`画面 ${step}`]
				events.push({ type: "wait", inputType: "Integer" })
			},
		})
	const first = build()
	const second = build()
	const options = { scenario: "fuzz" as const, steps: 5, seed: 3, settleTimeoutMs: 1500 }
	const firstResult = await runSelfTest(first.session, options)
	const secondResult = await runSelfTest(second.session, options)
	assert.equal(first.actions.length, 5)
	assert.deepEqual(first.actions, second.actions, "同 seed 的 fuzz 动作序列必须可复现")
	assert.deepEqual(
		firstResult.actions.map((action) => action.detail),
		secondResult.actions.map((action) => action.detail),
	)
	assert.equal(firstResult.ok, true)
	assert.equal(firstResult.actions.length, 5)
	assert.equal(firstResult.checks.find((check) => check.name === "step-5")?.ok, true)
	assert.ok(
		firstResult.notes.some((note) => note.includes("steps=5，seed=3")),
		"notes 应记下 seed 与步数",
	)
})

test("runCliDebugSelfTest：allow_progress 不是 true 时拒绝执行，绝不 spawn", async () => {
	const result = await runCliDebugSelfTest({
		exePath: "D:/definitely-not-here/Emuera_nope.exe",
		scenario: "smoke",
		allowProgress: false,
		spawnFn: () => {
			throw new Error("allow_progress 未通过时不应 spawn")
		},
	})
	assert.equal(result.ok, false)
	assert.equal(result.checks.length, 1)
	assert.equal(result.checks[0]?.name, "allow-progress")
	assert.equal(result.checks[0]?.ok, false)
	assert.ok(result.notes.join("\n").includes("未执行：allow_progress 不是 true"))
	assert.equal(result.actions.length, 0)
	assert.equal(result.buttonsSummary, "（未启动）")
})

test("未稳定：没有新的 wait 事件且 state.isWaitInput=false → 该步 FAIL 且结论不通过", async () => {
	const { session } = makeSession({
		inputType: "AnyKey",
		waitInput: false,
		onAction: () => {
			// 什么都不变：不推 wait 事件，state 保持 isWaitInput=false
		},
	})
	const result = await runSelfTest(session, { scenario: "smoke", settleTimeoutMs: 1000 })
	assert.equal(result.ok, false)
	const waitCheck = result.checks.find((check) => check.name === "input-wait")
	assert.equal(waitCheck?.ok, false)
	assert.ok(waitCheck?.detail.includes("超时"))
	const stepCheck = result.checks.find((check) => check.name === "step-1")
	assert.equal(stepCheck?.ok, false)
	assert.ok(stepCheck?.detail.includes("未稳定"))
	assert.ok(stepCheck?.detail.includes("settled=false"))
	assert.equal(result.actions[0]?.settled, false)
	assert.ok(result.notes.join("\n").includes("未稳定（settled=false）"))
})

test("丢键重试：状态与画面都未变才重试一次，notes 写明重试与结果", async () => {
	let actionCount = 0
	const { session } = makeSession({
		inputType: "AnyKey",
		onAction: ({ events }) => {
			actionCount += 1
			events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await runSelfTest(session, { scenario: "smoke", settleTimeoutMs: 1500 })
	assert.equal(actionCount, 2)
	assert.equal(result.actions[0]?.retried, true)
	assert.equal(result.actions[0]?.moved, false)
	assert.equal(result.actions[0]?.screenChanged, false)
	const notes = result.notes.join("\n")
	assert.ok(notes.includes("疑似丢键"))
	assert.ok(notes.includes("重试后状态与画面仍未变化"))
})

test("致命错误：日志里的 fatal 段落让 no-fatal 检查 FAIL，结论为未通过", async () => {
	const { session } = makeSession({
		inputType: "AnyKey",
		logText: () => "发生了预期以外的错误:Emuera\nNullReferenceException:Object reference not set",
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await runSelfTest(session, { scenario: "smoke", settleTimeoutMs: 1500 })
	assert.equal(result.ok, false)
	assert.ok(result.fatal?.includes("NullReferenceException"))
	const fatalCheck = result.checks.find((check) => check.name === "no-fatal")
	assert.equal(fatalCheck?.ok, false)
})

test("端到端：runCliDebugSelfTest 用可驱动假引擎跑通 smoke 并干净退出", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugSelfTest({
		exePath,
		scenario: "smoke",
		allowProgress: true,
		spawnFn: fakeSpawn(FAKE_ENGINE_DRIVER),
		bootTimeoutMs: 5000,
		settleTimeoutMs: 1500,
		requestTimeoutMs: 5000,
	})
	const report = formatSelfTestReport({ fileName: "Emuera_fake_engine.exe", filePath: exePath, sizeBytes: 123 }, result)
	assert.equal(result.ok, true, result.checks.map((check) => `${check.name}:${check.ok}:${check.detail}`).join("\n"))
	assert.equal(result.reachedInputWait, true)
	assert.equal(result.actions.length, 1)
	assert.equal(result.actions[0]?.kind, "click")
	assert.equal(result.actions[0]?.detail.startsWith("click 0"), true)
	assert.equal(result.exited, true)
	assert.equal(result.killed, false)
	assert.equal(result.logTail.includes("boot log"), true)
	assert.ok(report.includes("## 引擎"))
	assert.ok(report.includes("smoke 自测"))
	assert.ok(report.includes("会推进剧情并可能写 sav"))
	assert.ok(report.includes("## 结果"))
	assert.ok(report.includes("## 检查项"))
	assert.ok(report.includes("[ok] input-wait"))
})

test("总时长预算：fuzz 的 totalTimeoutMs 到点后不再开新步骤，记 time-budget FAIL 且结论不通过", async () => {
	const { session, actions } = makeSession({
		inputType: "AnyKey",
		stepDelayMs: 350,
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await runSelfTest(session, {
		scenario: "fuzz",
		steps: 10,
		seed: 1,
		settleTimeoutMs: 1500,
		totalTimeoutMs: 1000,
	})
	assert.ok(actions.length > 0 && actions.length < 10, `应执行部分步骤：实际 ${actions.length}`)
	assert.equal(result.ok, false)
	const budgetCheck = result.checks.find((check) => check.name === "time-budget")
	assert.equal(budgetCheck?.ok, false)
	assert.ok(budgetCheck?.detail.includes("1000ms"))
	assert.ok(result.notes.join("\n").includes("已到总时长上限"))
	const executed = result.checks.filter((check) => /^step-\d+$/.test(check.name))
	assert.equal(executed.length, actions.length)
})

test("总时长预算：smoke 在预算耗尽时不再发送动作，step-1 记 FAIL", async () => {
	const { session, actions } = makeSession({ inputType: "AnyKey" })
	const slowSession: SelfTestSession = {
		...session,
		waitForInput: async () => {
			await new Promise((resolve) => setTimeout(resolve, 1100))
			return { inputType: "AnyKey" }
		},
	}
	const result = await runSelfTest(slowSession, { scenario: "smoke", settleTimeoutMs: 1500, totalTimeoutMs: 1000 })
	assert.deepEqual(actions, [], "总时长上限已到：smoke 动作不得发送")
	assert.equal(result.ok, false)
	const stepCheck = result.checks.find((check) => check.name === "step-1")
	assert.equal(stepCheck?.ok, false)
	assert.ok(stepCheck?.detail.includes("总时长上限已到"))
})

test("总时长预算：不传 totalTimeoutMs 时行为不变（fuzz 跑满 steps 步）", async () => {
	const { session, actions } = makeSession({
		inputType: "AnyKey",
		stepDelayMs: 5,
		onAction: ({ step, mutable, events }) => {
			mutable.state = { ...mutable.state, state: `S${step}` }
			mutable.screen = [`画面 ${step}`]
			events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await runSelfTest(session, { scenario: "fuzz", steps: 4, seed: 1, settleTimeoutMs: 1500 })
	assert.equal(actions.length, 4)
	assert.equal(result.ok, true)
	assert.equal(
		result.checks.some((check) => check.name === "time-budget"),
		false,
	)
})

test("formatSelfTestReport：未通过时的结论措辞点明 settled=false 不能当成功", () => {
	const now = Date.now()
	const report = formatSelfTestReport(
		{ fileName: "Emuera.exe", filePath: "D:/game/Emuera.exe", sizeBytes: 2048 },
		{
			scenario: "fuzz",
			ok: false,
			durationMs: 1200,
			pid: 1,
			protocol: 1,
			version: "19.0.1",
			checks: [{ name: "step-1", ok: false, detail: "未稳定", atMs: now }],
			actions: [
				{
					step: 1,
					kind: "key",
					detail: "key Enter（fuzz 随机按键）",
					settled: false,
					moved: false,
					screenChanged: false,
					retried: true,
					state: "state=Main",
					notes: ["疑似丢键"],
				},
			],
			notes: ["至少一项检查未通过"],
			state: { state: "Main", isWaitInput: false },
			stateAtMs: now,
			diagnosticsTotal: 0,
			diagnostics: [],
			logTail: "",
			outTail: "",
			buttonsSummary: "（没有按钮）",
			reachedInputWait: false,
			exited: false,
			killed: false,
		},
	)
	assert.ok(report.includes("fuzz 自测"))
	assert.ok(report.includes("⚠️ 未通过"))
	assert.ok(report.includes("settled=false 是实时读而不是稳定回合，不能当成功"))
	assert.ok(report.includes("[FAIL] step-1"))
	assert.ok(report.includes("retried"))
	assert.ok(report.includes("此后状态：state=Main"))
	assert.ok(report.includes("收尾实时状态（state 命令）"))
})

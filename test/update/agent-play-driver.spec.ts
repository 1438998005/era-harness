/**
 * 跨调用驱动会话（报告 43 §5.1 P2）：动作语义（settled / moved / 丢键双判据重试 /
 * 未领取事件回放 / log 差量）与会话注册表（属主隔离 / 上限 / 放弃 / 清理）。
 */

import assert from "node:assert/strict"
import test from "node:test"
import type { CliButton, CliDebugJson, CliState } from "../../src/core/era/clidebug-proto"
import { type DriverEngine, type DriverMemory } from "../../src/core/era/driver-engine"
import {
	abandonDriverSession,
	findDriverSessionByCliSession,
	getDriverSession,
	listDriverSessions,
	releaseDriverSessionsForOwner,
	startDriverSession,
	stopAllDriverSessions,
	stopDriverSession,
} from "../../src/core/era/driver-registry"
import {
	actOnEngine,
	MAX_DRIVER_SESSIONS_PER_OWNER,
	MAX_DRIVER_SESSIONS_TOTAL,
	readEngineLog,
	syncEngine,
} from "../../src/core/era/driver-session"
import { FAKE_ENGINE_DRIVER, FAKE_ENGINE_DRIVER_STUBBORN, fakeSpawn, makeFakeExe } from "./clidebug-fake-engine"

interface MutableWorld {
	state: CliState
	screen: string[]
	events: CliDebugJson[]
}

function makeMemoryEngine(init: {
	state: CliState
	screen: string[]
	buttons?: CliButton[]
	onAction?: (world: MutableWorld) => void
	log?: () => string
	exited?: boolean
}) {
	const world: MutableWorld = { state: { ...init.state }, screen: [...init.screen], events: [] }
	const requests: Array<Record<string, unknown>> = []
	const engine: DriverEngine = {
		request: async (cmd) => {
			requests.push(cmd)
			const name = String(cmd.cmd)
			if (name === "state") return { ...world.state }
			if (name === "screen") return { lines: [...world.screen] }
			if (name === "buttons") return { buttons: init.buttons ?? [] }
			if (name === "log") return { log: init.log ? init.log() : "base" }
			if (name === "key" || name === "input" || name === "click") {
				init.onAction?.(world)
				return { ok: true }
			}
			throw new Error(`unknown cmd: ${name}`)
		},
		events: () => world.events,
		isExited: () => init.exited ?? false,
	}
	return { engine, requests, world }
}

test("actOnEngine：动作后实时 state 复核，报告 settled / moved / screenChanged", async () => {
	const { engine, requests } = makeMemoryEngine({
		state: { state: "Main", isInProcess: false, isWaitInput: true, inputType: "AnyKey" },
		screen: ["A"],
		onAction: (world) => {
			world.state = { ...world.state, inputType: "Enter" }
			world.screen = ["B"]
			world.events.push({ type: "wait", inputType: "Enter" })
		},
	})
	const result = await actOnEngine(engine, {}, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1500 })
	assert.equal(result.settled, true)
	assert.equal(result.moved, true)
	assert.equal(result.screenChanged, true)
	assert.equal(result.retried, false)
	assert.equal(result.stateBefore?.inputType, "AnyKey")
	assert.equal(result.state?.inputType, "Enter")
	assert.equal(result.waitEvent?.inputType, "Enter")
	assert.equal(result.screen.text, "B")
	assert.equal(result.detail, "key Enter")
	assert.equal(typeof result.screenAtMs, "number", "画面读数必须带自己的读数时刻（不复用 stateAtMs）")
	assert.deepEqual(
		requests.map((cmd) => cmd.cmd),
		// B1 状态尾巴：act 末尾固定拉一次 buttons
		["state", "screen", "key", "state", "screen", "buttons"],
	)
})

test("actOnEngine：click 前先刷新 buttons 缓存（否则引擎报 button cache stale or empty）", async () => {
	const { engine, requests } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true },
		screen: ["A"],
		buttons: [{ index: 2, text: "确定" }],
		onAction: (world) => {
			world.screen = ["B"]
			world.events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await actOnEngine(engine, {}, { kind: "click", index: 2 }, { settleTimeoutMs: 1500 })
	assert.equal(result.settled, true)
	assert.equal(result.detail, "click 2")
	const order = requests.map((cmd) => String(cmd.cmd))
	assert.ok(order.indexOf("buttons") > 0, "click 前应发 buttons")
	assert.ok(order.indexOf("buttons") < order.indexOf("click"), "buttons 必须在 click 之前")
	const clickCmd = requests.find((cmd) => cmd.cmd === "click")
	assert.equal(clickCmd?.index, 2)
})

test("actOnEngine：没有 wait 事件且 state.isWaitInput=false → settled=false 并给出实时读提示", async () => {
	const { engine } = makeMemoryEngine({
		state: { state: "Main", isInProcess: true, isWaitInput: false },
		screen: ["加载中"],
	})
	const result = await actOnEngine(engine, {}, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1000 })
	assert.equal(result.settled, false)
	assert.equal(result.actionError, undefined)
	assert.equal(result.moved, false)
	assert.equal(result.screenChanged, false)
	const notes = result.notes.join("\n")
	assert.ok(notes.includes("settled=false"), "notes 必须提醒 settled=false")
	assert.ok(notes.includes("先 sync 再读一次"), "notes 必须提示先再读一次")
	assert.ok(notes.includes("不要连续按键"))
})

test("actOnEngine：状态与画面都未变 → 自动重试一次，重试仍无变化再记 notes", async () => {
	let actionCount = 0
	const { engine, requests } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true, inputType: "AnyKey" },
		screen: ["静止"],
		onAction: (world) => {
			actionCount += 1
			world.events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await actOnEngine(engine, {}, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1500 })
	assert.equal(actionCount, 2, "双未变应触发一次重试（共发送两次动作）")
	assert.equal(result.retried, true)
	assert.equal(result.moved, false)
	assert.equal(result.screenChanged, false)
	assert.equal(result.settled, true)
	assert.equal(requests.filter((cmd) => cmd.cmd === "key").length, 2)
	const notes = result.notes.join("\n")
	assert.ok(notes.includes("疑似丢键"), "notes 必须说明已自动重试一次")
	assert.ok(notes.includes("重试后状态与画面仍未变化"))
})

test("actOnEngine：仅画面变了（状态未变）不触发重试", async () => {
	let actionCount = 0
	const { engine } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true, inputType: "AnyKey" },
		screen: ["A"],
		onAction: (world) => {
			actionCount += 1
			world.screen = ["B"]
			world.events.push({ type: "wait", inputType: "AnyKey" })
		},
	})
	const result = await actOnEngine(engine, {}, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1500 })
	assert.equal(actionCount, 1)
	assert.equal(result.retried, false)
	assert.equal(result.moved, false)
	assert.equal(result.screenChanged, true)
})

test("actOnEngine：未领取的 wait / dialog 事件先回放，动作期间新到的 dialog 进 notes", async () => {
	const { engine, world } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true },
		screen: ["A"],
		onAction: (w) => {
			w.events.push({ type: "wait", inputType: "Integer" })
			w.events.push({ type: "dialog", title: "弹出框", text: "运行中弹窗" })
		},
	})
	world.events.push({ type: "wait", inputType: "AnyKey" })
	world.events.push({ type: "dialog", title: "错误", text: "ERB 解析失败" })
	const memory: DriverMemory = {}
	const result = await actOnEngine(engine, memory, { kind: "key", key: "Enter" }, { settleTimeoutMs: 1500 })
	assert.equal(result.replayed.length, 2, "上次未领取的 wait + dialog 都应回放")
	const notes = result.notes.join("\n")
	assert.ok(notes.includes("回放上次未领取事件 2 个"))
	assert.ok(notes.includes("dialog[错误] ERB 解析失败"))
	assert.ok(notes.includes("驱动期间引擎弹出对话框"), "动作期间新到的 dialog 必须进 notes")
	assert.ok(notes.includes("运行中弹窗"))
	assert.deepEqual(
		result.notices.map((notice) => notice.kind),
		["wait", "dialog"],
	)
})

test("syncEngine：只读 state/screen/buttons（不按键），未领取事件回放后不重复", async () => {
	const { engine, world, requests } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true, inputType: "AnyKey" },
		screen: ["第一行", "第二行"],
		buttons: [{ index: 0, text: "是" }],
	})
	world.events.push({ type: "wait", inputType: "AnyKey" })
	const memory: DriverMemory = {}
	const first = await syncEngine(engine, memory, { maxScreenChars: 4 })
	assert.equal(first.state?.state, "Main")
	assert.equal(first.screen.lineCount, 2)
	assert.equal(first.screen.truncated, true)
	assert.ok(first.screen.text.includes("已省略前面的"))
	assert.deepEqual(first.buttons, [{ index: 0, text: "是", value: undefined, isInteger: undefined }])
	assert.equal(first.replayed.length, 1)
	assert.deepEqual(
		requests.slice(0, 3).map((cmd) => cmd.cmd),
		["state", "screen", "buttons"],
	)

	const second = await syncEngine(engine, memory)
	assert.equal(second.replayed.length, 0, "已回放的事件不得重复报告")
	assert.equal(requests.length, 6, "两次 sync 各发三条只读命令，从未发过动作命令")
})

test("readEngineLog：首次全量、之后只返回增量，缓冲重置标 reset", async () => {
	let log = "第一行"
	const { engine } = makeMemoryEngine({
		state: { state: "Main", isWaitInput: true },
		screen: [],
		log: () => log,
	})
	const memory: DriverMemory = {}
	const first = await readEngineLog(engine, memory)
	assert.equal(first.delta, false)
	assert.equal(first.reset, false)
	assert.equal(first.text, "第一行")

	log = "第一行\n第二行"
	const second = await readEngineLog(engine, memory)
	assert.equal(second.delta, true)
	assert.equal(second.reset, false)
	assert.equal(second.text, "\n第二行")

	log = "重置后的日志"
	const third = await readEngineLog(engine, memory)
	assert.equal(third.delta, false)
	assert.equal(third.reset, true)
	assert.equal(third.text, "重置后的日志")
})

test("readEngineLog：引擎已退出时返回错误，不抛异常", async () => {
	const { engine } = makeMemoryEngine({ state: { state: "Main" }, screen: [], exited: true })
	const result = await readEngineLog(engine, {})
	assert.equal(result.error, "引擎已退出")
	assert.equal(result.text, "")
})

test("驱动会话注册表：启动 / 属主隔离 / stop 后注销", async () => {
	const exePath = await makeFakeExe()
	try {
		const entry = await startDriverSession("task-a", exePath, fakeSpawn(FAKE_ENGINE_DRIVER))
		assert.match(entry.id, /^d\d+$/)
		assert.equal(entry.owner, "task-a")
		assert.equal(entry.engineFile, "Emuera_fake_engine.exe")
		assert.equal(listDriverSessions("task-a").length, 1)
		assert.equal(listDriverSessions("task-a")[0]?.alive, true)
		assert.equal(getDriverSession("task-a")?.id, entry.id)
		assert.equal(getDriverSession("task-a", entry.id)?.id, entry.id)
		assert.equal(getDriverSession("task-b"), undefined, "属主隔离：别的任务看不到")
		assert.equal(getDriverSession("task-b", entry.id), undefined, "给了别人的 session 也算看不到")
		assert.equal(findDriverSessionByCliSession(entry.session)?.id, entry.id, "按底层会话反查驱动会话（互斥文案区分用）")
		assert.equal(findDriverSessionByCliSession({} as typeof entry.session), undefined)

		const stop = await stopDriverSession(entry)
		assert.equal(stop.exited, true)
		assert.equal(stop.killed, false)
		assert.equal(listDriverSessions("task-a").length, 0)
	} finally {
		stopAllDriverSessions()
	}
})

test("驱动会话注册表：每属主上限 2、全局上限 4；release 只清指定属主", async () => {
	try {
		const a1 = await startDriverSession("task-a", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
		const a2 = await startDriverSession("task-a", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
		await assert.rejects(
			startDriverSession("task-a", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER)),
			new RegExp(`上限 ${MAX_DRIVER_SESSIONS_PER_OWNER}`),
		)

		const b1 = await startDriverSession("task-b", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
		const b2 = await startDriverSession("task-b", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
		assert.equal(listDriverSessions().length, MAX_DRIVER_SESSIONS_TOTAL)
		await assert.rejects(
			startDriverSession("task-c", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER)),
			new RegExp(`全局驱动会话已达上限 ${MAX_DRIVER_SESSIONS_TOTAL}`),
		)

		// release 只结束 task-a，task-b 的两个会话保留
		const released = await releaseDriverSessionsForOwner("task-a", 2000)
		assert.equal(released, 2)
		assert.equal(listDriverSessions("task-a").length, 0)
		assert.equal(listDriverSessions("task-b").length, 2)
		assert.ok(a1.id !== a2.id && b1.id !== b2.id)
	} finally {
		stopAllDriverSessions()
	}
	assert.equal(listDriverSessions().length, 0)
})

test("驱动会话注册表：abandon 强杀并注销半登记条目；未知 id 返回 false", async () => {
	try {
		const entry = await startDriverSession("task-x", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER_STUBBORN))
		assert.equal(abandonDriverSession(entry.id), true)
		assert.equal(listDriverSessions("task-x").length, 0)
		assert.equal(abandonDriverSession(entry.id), false)
		assert.equal(abandonDriverSession("d-does-not-exist"), false)
	} finally {
		stopAllDriverSessions()
	}
})

test("驱动会话注册表：stopAllDriverSessions 清空全部并返回数量", async () => {
	const first = await startDriverSession("task-y", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
	const second = await startDriverSession("task-z", await makeFakeExe(), fakeSpawn(FAKE_ENGINE_DRIVER))
	assert.equal(listDriverSessions().length, 2)
	const stopped = stopAllDriverSessions()
	assert.equal(stopped, 2)
	assert.equal(listDriverSessions().length, 0)
	assert.ok(first.id !== second.id)
})

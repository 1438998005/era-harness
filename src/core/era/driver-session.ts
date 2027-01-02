/**
 * 跨调用驱动会话（报告 43 §5.1 P2 / A3、A5、A8、A10、B1、B2、B4）与动作语义（A1、A2、A6、A9）。
 *
 * 分两层，各自可单测：
 * - 纯操作层（actOnEngine / syncEngine / readEngineLog）：只依赖 `DriverEngine`
 *   接口（`state`/`screen`/`buttons`/`input`/`click`/`key`/`log`），不碰注册表。
 *   动作后必附实时 state 复核 + `moved`；超时返回实时读并标 `settled=false`
 *   （不报错）；丢键重试只在「状态 + 画面文本」双未变时触发且必进 notes。
 * - 会话注册层：在 `driver-registry.ts`（按任务属主登记、每属主/全局上限、失败放弃、卸载/中止清理）。
 *
 * 审批与互斥不在这里：handler 负责 plan → approve → act；同一 exe 的互斥
 * 由 `CliDebugSession.start` 的内部登记（`findBlockingRun`）保证。
 */

import type { CliDebugSession } from "./clidebug"
import {
	type CliButton,
	type CliDebugJson,
	type CliScreen,
	type CliState,
	describeAction,
	parseButtonsResult,
	parseLogResult,
	parseScreenResult,
	parseStateResult,
	screenChanged,
	stateMoved,
} from "./clidebug-proto"
import { sleep } from "./game-runner"
import { type ConsoleLogDelta, diffConsoleLog } from "./log-incremental"
import { type ClampResult, clampContent, clampNote, OUTPUT_BUDGETS } from "./output-budget"

export const DRIVER_REQUEST_TIMEOUT_MS = 15_000
export const DRIVER_SETTLE_TIMEOUT_MS = 15_000
/** 每任务最多保留的驱动会话数（同 exe 仍受引擎互斥约束，这里防多引擎堆积） */
export const MAX_DRIVER_SESSIONS_PER_OWNER = 2
/** 全扩展最多保留的驱动会话数 */
export const MAX_DRIVER_SESSIONS_TOTAL = 4
/** 单次动作结果最多保留的 notes 条数（notes 不是垃圾桶：只放影响判断的降级/重试/截断） */
const MAX_NOTES = 20
const MAX_REPLAYED_NOTICES = 10

/** 操作层依赖的最小引擎接口（`CliDebugSession` 经 sessionEngine() 适配） */
export interface DriverEngine {
	request(cmd: Record<string, unknown>, timeoutMs: number): Promise<CliDebugJson>
	events(): readonly CliDebugJson[]
	isExited(): boolean
	readonly pid?: number
}

export function sessionEngine(session: CliDebugSession): DriverEngine {
	return {
		request: (cmd, timeoutMs) => session.request(cmd, timeoutMs),
		events: () => session.getEvents(),
		isExited: () => session.isExited(),
		pid: session.pid,
	}
}

export interface DriverMemory {
	/** 已领取的最后一个 wait/dialog 事件（对象身份；events 淘汰最旧 out 时索引会漂移，不能用下标） */
	lastNoticeEvent?: CliDebugJson
	/** 上一次 `log` 命令取回的控制台缓冲全文（增量差量用） */
	lastLogText?: string
}

export interface EngineNotice {
	kind: "wait" | "dialog"
	inputType?: string
	title?: string
	text?: string
}

function summarizeNotices(notices: readonly EngineNotice[]): string {
	return notices
		.slice(0, MAX_REPLAYED_NOTICES)
		.map((notice) =>
			notice.kind === "wait"
				? `wait(${notice.inputType ?? "?"})`
				: `dialog[${notice.title ?? "对话框"}] ${(notice.text ?? "").slice(0, 80)}`,
		)
		.join("；")
}

/** 领取上次读取之后新到的 wait/dialog 事件（A3：未领取结果先回放） */
function takeNotices(engine: DriverEngine, memory: DriverMemory): EngineNotice[] {
	const events = engine.events()
	let start = 0
	if (memory.lastNoticeEvent) {
		const index = events.indexOf(memory.lastNoticeEvent)
		start = index >= 0 ? index + 1 : 0
	}
	const notices: EngineNotice[] = []
	for (let index = start; index < events.length; index++) {
		const event = events[index]
		if (!event) continue
		memory.lastNoticeEvent = event
		if (event.type === "wait") {
			notices.push({ kind: "wait", inputType: typeof event.inputType === "string" ? event.inputType : undefined })
		} else if (event.type === "dialog") {
			notices.push({
				kind: "dialog",
				title: typeof event.title === "string" ? event.title : undefined,
				text: typeof event.text === "string" ? event.text : undefined,
			})
		}
	}
	return notices
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

// —— 只读请求 ——

export interface StateRead {
	state?: CliState
	atMs: number
	error?: string
}

async function requestState(engine: DriverEngine, timeoutMs: number): Promise<StateRead> {
	const atMs = Date.now()
	if (engine.isExited()) {
		return { atMs, error: "引擎已退出" }
	}
	try {
		const result = await engine.request({ cmd: "state" }, timeoutMs)
		const state = parseStateResult(result)
		if (state.state === undefined && state.isWaitInput === undefined && state.isInProcess === undefined) {
			return { atMs, error: "state 应答缺少协议字段" }
		}
		return { state, atMs }
	} catch (error) {
		return { atMs, error: errorText(error) }
	}
}

interface ScreenRead {
	screen?: CliScreen
	atMs: number
	error?: string
}

async function requestScreen(engine: DriverEngine, lines: number, timeoutMs: number): Promise<ScreenRead> {
	const atMs = Date.now()
	if (engine.isExited()) {
		return { atMs, error: "引擎已退出" }
	}
	try {
		const result = await engine.request({ cmd: "screen", lines }, timeoutMs)
		if (!Array.isArray(result.lines)) {
			return { atMs, error: "screen 应答缺少 lines 字段" }
		}
		return { screen: parseScreenResult(result), atMs }
	} catch (error) {
		return { atMs, error: errorText(error) }
	}
}

interface ButtonsRead {
	buttons: CliButton[]
	atMs: number
	error?: string
}

async function requestButtons(engine: DriverEngine, timeoutMs: number): Promise<ButtonsRead> {
	const atMs = Date.now()
	if (engine.isExited()) {
		return { buttons: [], atMs, error: "引擎已退出" }
	}
	try {
		const result = await engine.request({ cmd: "buttons" }, timeoutMs)
		return { buttons: parseButtonsResult(result), atMs }
	} catch (error) {
		return { buttons: [], atMs, error: errorText(error) }
	}
}

// —— sync：只读当前状态（不按键、不消耗回合） ——

export interface DriverSyncOptions {
	requestTimeoutMs?: number
	screenLines?: number
	maxScreenChars?: number
}

export interface DriverSyncResult {
	state?: CliState
	stateAtMs: number
	stateError?: string
	screen: ClampResult & { lineCount: number }
	screenAtMs: number
	screenError?: string
	buttons: CliButton[]
	buttonsError?: string
	/** 上次读取后新到的 wait/dialog 事件（未领取结果先回放） */
	replayed: EngineNotice[]
	atMs: number
}

export async function syncEngine(
	engine: DriverEngine,
	memory: DriverMemory,
	options: DriverSyncOptions = {},
): Promise<DriverSyncResult> {
	const requestTimeoutMs = Math.max(1000, options.requestTimeoutMs ?? DRIVER_REQUEST_TIMEOUT_MS)
	const stateRead = await requestState(engine, requestTimeoutMs)
	const screenRead = await requestScreen(engine, options.screenLines ?? 30, requestTimeoutMs)
	const buttonsRead = await requestButtons(engine, requestTimeoutMs)
	const clamped = clampContent(screenRead.screen?.text ?? "", options.maxScreenChars ?? OUTPUT_BUDGETS.screenChars, {
		mode: "tail",
	})
	const replayed = takeNotices(engine, memory)
	return {
		state: stateRead.state,
		stateAtMs: stateRead.atMs,
		stateError: stateRead.error,
		screen: { ...clamped, lineCount: screenRead.screen?.lines.length ?? 0 },
		screenAtMs: screenRead.atMs,
		screenError: screenRead.error,
		buttons: buttonsRead.buttons,
		buttonsError: buttonsRead.error,
		replayed,
		atMs: Date.now(),
	}
}

// —— act：发动作 → 实时态复核 → moved/settled → 双未变重试 ——

export type DriverInputAction = { kind: "key"; key: string } | { kind: "input"; text: string } | { kind: "click"; index: number }

export interface DriverActOptions {
	settleTimeoutMs?: number
	requestTimeoutMs?: number
	screenLines?: number
	maxScreenChars?: number
}

export interface DriverActResult {
	op: DriverInputAction["kind"]
	detail: string
	settled: boolean
	moved?: boolean
	screenChanged?: boolean
	retried: boolean
	stateBefore?: CliState
	state?: CliState
	stateAtMs: number
	screenAtMs: number
	stateError?: string
	screen: ClampResult & { lineCount: number }
	waitEvent?: { inputType?: string }
	replayed: EngineNotice[]
	notices: EngineNotice[]
	actionError?: string
	notes: string[]
	atMs: number
}

interface AttemptContext {
	memory: DriverMemory
	stateBefore?: CliState
	screenBefore?: CliScreen
	settleTimeoutMs: number
	requestTimeoutMs: number
	screenLines: number
	maxScreenChars: number
}

interface AttemptOutcome {
	settled: boolean
	moved?: boolean
	screenChanged?: boolean
	state?: CliState
	stateAtMs: number
	screenAtMs: number
	stateError?: string
	screen: ClampResult & { lineCount: number }
	waitEvent?: { inputType?: string }
	notices: EngineNotice[]
	actionError?: string
	notes: string[]
}

async function sendAction(engine: DriverEngine, action: DriverInputAction, timeoutMs: number): Promise<void> {
	if (action.kind === "key") {
		await engine.request({ cmd: "key", key: action.key }, timeoutMs)
		return
	}
	if (action.kind === "input") {
		await engine.request({ cmd: "input", text: action.text }, timeoutMs)
		return
	}
	// 引擎的 click 依赖 buttons 命令刷新过的缓存，不先刷会报 "button cache stale or empty"
	await engine.request({ cmd: "buttons" }, timeoutMs)
	await engine.request({ cmd: "click", index: action.index }, timeoutMs)
}

async function runAttempt(engine: DriverEngine, action: DriverInputAction, context: AttemptContext): Promise<AttemptOutcome> {
	const notes: string[] = []
	if (engine.isExited()) {
		const now = Date.now()
		return {
			settled: false,
			stateAtMs: now,
			screenAtMs: now,
			screen: { text: "", truncated: false, omittedChars: 0, omittedLines: 0, lineCount: 0 },
			notices: [],
			actionError: "引擎已退出",
			notes: [clampNote("引擎已退出，未发送动作")],
		}
	}
	const baselineCount = engine.events().length
	let actionError: string | undefined
	try {
		await sendAction(engine, action, context.requestTimeoutMs)
	} catch (error) {
		actionError = errorText(error)
		notes.push(clampNote(`动作请求失败：${actionError}`))
	}

	let waitSeen = false
	let waitEvent: { inputType?: string } | undefined
	if (actionError === undefined) {
		const deadline = Date.now() + context.settleTimeoutMs
		while (Date.now() < deadline && !engine.isExited()) {
			const events = engine.events()
			for (let index = baselineCount; index < events.length; index++) {
				const event = events[index]
				if (event?.type === "wait") {
					waitSeen = true
					waitEvent = { inputType: typeof event.inputType === "string" ? event.inputType : undefined }
					break
				}
			}
			if (waitSeen) break
			await sleep(100)
		}
	}

	const stateRead = await requestState(engine, context.requestTimeoutMs)
	const screenRead = await requestScreen(engine, context.screenLines, context.requestTimeoutMs)
	const settled = actionError === undefined && (waitSeen || stateRead.state?.isWaitInput === true)
	if (!settled && actionError === undefined && !waitSeen) {
		notes.push(
			clampNote(
				`动作后 ${context.settleTimeoutMs}ms 内没有新的 wait 事件（settled=false）：下面是实时读到的状态，引擎可能还在处理——先 sync 再读一次，不要连续按键`,
			),
		)
	}
	if (settled && !waitSeen && stateRead.state?.isWaitInput === true) {
		notes.push(clampNote("没有等到新的 wait 事件，但实时 state 显示 isWaitInput=true（按已等待处理）"))
	}
	if (stateRead.error) {
		notes.push(clampNote(`state 读数失败：${stateRead.error}`))
	}
	if (screenRead.error) {
		notes.push(clampNote(`screen 读数失败：${screenRead.error}`))
	}
	const moved = stateMoved(context.stateBefore, stateRead.state)
	const changed = screenChanged(context.screenBefore, screenRead.screen)
	const notices = takeNotices(engine, context.memory)
	for (const notice of notices) {
		if (notice.kind === "dialog") {
			notes.push(clampNote(`驱动期间引擎弹出对话框：[${notice.title ?? "对话框"}] ${notice.text ?? ""}`))
		}
	}
	if (moved === undefined && context.stateBefore !== undefined) {
		notes.push(clampNote("缺少可比较的状态基线，无法判断状态是否已变（moved=未知）"))
	}
	const clamped = clampContent(screenRead.screen?.text ?? "", context.maxScreenChars, { mode: "tail" })
	return {
		settled,
		moved,
		screenChanged: changed,
		state: stateRead.state,
		stateAtMs: stateRead.atMs,
		screenAtMs: screenRead.atMs,
		stateError: stateRead.error,
		screen: { ...clamped, lineCount: screenRead.screen?.lines.length ?? 0 },
		waitEvent,
		notices,
		actionError,
		notes,
	}
}

export async function actOnEngine(
	engine: DriverEngine,
	memory: DriverMemory,
	action: DriverInputAction,
	options: DriverActOptions = {},
): Promise<DriverActResult> {
	const settleTimeoutMs = Math.max(1000, options.settleTimeoutMs ?? DRIVER_SETTLE_TIMEOUT_MS)
	const requestTimeoutMs = Math.max(1000, options.requestTimeoutMs ?? DRIVER_REQUEST_TIMEOUT_MS)
	const screenLines = options.screenLines ?? 30
	const maxScreenChars = options.maxScreenChars ?? OUTPUT_BUDGETS.screenChars
	const startedAt = Date.now()
	const detail = describeAction(action)
	const notes: string[] = []
	const pushNotes = (items: readonly string[]) => {
		for (const item of items) {
			if (notes.length < MAX_NOTES) notes.push(clampNote(item))
		}
	}

	const replayed = takeNotices(engine, memory)
	if (replayed.length > 0) {
		pushNotes([`回放上次未领取事件 ${replayed.length} 个：${summarizeNotices(replayed)}`])
	}

	const stateBeforeRead = await requestState(engine, requestTimeoutMs)
	const screenBeforeRead = await requestScreen(engine, screenLines, requestTimeoutMs)
	let stateBefore = stateBeforeRead.state
	let screenBefore = screenBeforeRead.screen
	if (stateBeforeRead.error) {
		pushNotes([`动作前 state 读数失败：${stateBeforeRead.error}`])
	}

	let retried = false
	let last: AttemptOutcome | undefined
	for (let attempt = 0; attempt < 2; attempt++) {
		const outcome = await runAttempt(engine, action, {
			memory,
			stateBefore,
			screenBefore,
			settleTimeoutMs,
			requestTimeoutMs,
			screenLines,
			maxScreenChars,
		})
		last = outcome
		pushNotes(outcome.notes)
		const unchanged = outcome.moved === false && outcome.screenChanged === false
		if (attempt === 0 && outcome.actionError === undefined && outcome.settled && unchanged && !engine.isExited()) {
			retried = true
			pushNotes([`动作 ${detail} 后状态与画面都未变（疑似丢键），已自动重试一次`])
			stateBefore = outcome.state
			screenBefore = (await requestScreen(engine, screenLines, requestTimeoutMs)).screen
			continue
		}
		break
	}

	if (last === undefined) {
		const now = Date.now()
		return {
			op: action.kind,
			detail,
			settled: false,
			retried: false,
			stateAtMs: now,
			screenAtMs: now,
			screen: { text: "", truncated: false, omittedChars: 0, omittedLines: 0, lineCount: 0 },
			replayed,
			notices: [],
			actionError: "内部错误：没有执行任何动作尝试",
			notes,
			atMs: startedAt,
		}
	}
	if (retried && last.actionError === undefined && last.moved === false && last.screenChanged === false) {
		pushNotes(["重试后状态与画面仍未变化：引擎可能忽略了这次输入，或该输入不推进当前画面"])
	}
	return {
		op: action.kind,
		detail,
		settled: last.settled,
		moved: last.moved,
		screenChanged: last.screenChanged,
		retried,
		stateBefore,
		state: last.state,
		stateAtMs: last.stateAtMs,
		screenAtMs: last.screenAtMs,
		stateError: last.stateError,
		screen: last.screen,
		waitEvent: last.waitEvent,
		replayed,
		notices: last.notices,
		actionError: last.actionError,
		notes,
		atMs: startedAt,
	}
}

// —— log：CliDebug log 全文 → 只有追加部分才返回差量 ——

export interface DriverLogOptions {
	lines?: number
	timeoutMs?: number
	maxChars?: number
}

export interface DriverLogRead extends ConsoleLogDelta {
	atMs: number
	error?: string
}

export async function readEngineLog(
	engine: DriverEngine,
	memory: DriverMemory,
	options: DriverLogOptions = {},
): Promise<DriverLogRead> {
	const atMs = Date.now()
	const empty = { text: "", delta: false, reset: false, truncated: false, omittedChars: 0, omittedLines: 0, totalChars: 0 }
	if (engine.isExited()) {
		return { ...empty, atMs, error: "引擎已退出" }
	}
	try {
		const result = await engine.request(
			{ cmd: "log", lines: options.lines ?? 500 },
			Math.max(1000, options.timeoutMs ?? DRIVER_REQUEST_TIMEOUT_MS),
		)
		const log = parseLogResult(result)
		if (log === undefined) {
			return { ...empty, atMs, error: "log 应答缺少 log 字段" }
		}
		const delta = diffConsoleLog(memory.lastLogText, log, options.maxChars ?? OUTPUT_BUDGETS.logTailChars)
		memory.lastLogText = log
		return { ...delta, atMs }
	} catch (error) {
		return { ...empty, atMs, error: errorText(error) }
	}
}

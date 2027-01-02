/**
 * 跨调用驱动会话（报告 43 §5.1 P2 / A3、A5、A8、A10、B1、B2、B4）与动作语义（A1、A2、A6、A9）。
 *
 * 分两层，各自可单测：
 * - 纯操作层（actOnEngine / syncEngine / readEngineLog）：只依赖 `DriverEngine`
 *   接口（`state`/`screen`/`buttons`/`input`/`click`/`key`/`log`），不碰注册表。
 *   动作后必附实时 state 复核 + `moved`；超时返回实时读并标 `settled=false`
 *   （不报错）；丢键重试只在「状态 + 画面文本」双未变时触发且必进 notes。
 *   引擎适配与事件领取在 `driver-engine.ts`（2027-01-02 审查批拆出，守 20KB 闸）。
 * - 会话注册层：在 `driver-registry.ts`（按任务属主登记、每属主/全局上限、失败放弃、卸载/中止清理）。
 *
 * 审批与互斥不在这里：handler 负责 plan → approve → act；同一 exe 的互斥
 * 由 `CliDebugSession.start` 的内部登记（`findBlockingRun`）保证。
 */

import {
	type CliButton,
	type CliScreen,
	type CliState,
	describeAction,
	formatWaitingDescription,
	parseButtonsResult,
	parseLogResult,
	parseScreenResult,
	parseStateResult,
	screenChanged,
	stateMoved,
} from "./clidebug-proto"
import {
	type DriverEngine,
	type DriverMemory,
	type EngineNotice,
	errorText,
	summarizeNotices,
	takeNotices,
} from "./driver-engine"
import { sleep } from "./game-runner"
import { type ConsoleLogDelta, diffConsoleLog } from "./log-incremental"
import { type ClampResult, clampContent, clampNote, OUTPUT_BUDGETS } from "./output-budget"

export const DRIVER_REQUEST_TIMEOUT_MS = 15_000
export const DRIVER_SETTLE_TIMEOUT_MS = 15_000
/**
 * 一次 act 内自动连过「纯 WAIT」的上限（报告 44 §2.1 B3，emuera-tty 的 MAX_AUTO_WAITS 同款语义）：
 * WAIT 会自己吃掉一个回合，fuzz/smoke 长跑大量步数耗在收尾提示上；开启 `autoPassWaits` 后
 * 每个纯 WAIT 自动按 Enter 推进并计数，到上限或遇到需要真实输入的画面就停。
 * 上限取保守值：宁可多返回一次让 agent 再发，也不在引擎菜单里盲跑。
 */
export const MAX_AUTO_PASS_WAITS = 20
/** 每任务最多保留的驱动会话数（同 exe 仍受引擎互斥约束，这里防多引擎堆积） */
export const MAX_DRIVER_SESSIONS_PER_OWNER = 2
/** 全扩展最多保留的驱动会话数 */
export const MAX_DRIVER_SESSIONS_TOTAL = 4
/** 单次动作结果最多保留的 notes 条数（notes 不是垃圾桶：只放影响判断的降级/重试/截断） */
const MAX_NOTES = 20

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
	/** 「此刻在等什么」的一句话（formatWaitingDescription；缺 state 读数时也如实说） */
	waiting?: string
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
		waiting: formatWaitingDescription(stateRead.state),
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
	/**
	 * 动作后若停在「纯 WAIT」（isWaitInput=true、无 inputType、无按钮），自动按 Enter 连过至多
	 * N 个再返回（0 = 不连过，默认；每个连过的 WAIT 都计入 waitsPassed）。上限取
	 * `MAX_AUTO_PASS_WAITS`。
	 */
	autoPassWaits?: number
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
	/** 本次 act 内自动连过的纯 WAIT 数（0 = 没有连过） */
	waitsPassed: number
	/** 动作后的按钮清单（状态尾巴用；读取失败时为空数组并给 buttonsError） */
	buttons: CliButton[]
	buttonsError?: string
	/** 尾巴 buttons 的读数时刻（requestButtons.atMs；未拉到时缺省） */
	buttonsAtMs?: number
	/** 「下一步在等什么」的一句话（formatWaitingDescription） */
	waiting?: string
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
			waitsPassed: 0,
			buttons: [],
			waiting: undefined,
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

	// —— 连过纯 WAIT（报告 44 §2.1 B3）：isWaitInput + 无 inputType + 无按钮才连过；每个自动按 Enter ——
	// 前提：主动作确实换来过一次 wait 事件（引擎确认了新回合）；每一轮也要 Enter 换来新 wait 事件
	// 才计入 waitsPassed 并继续——没换来就是引擎没响应或已离开纯 WAIT，继续盲按只会把上限烧满
	//（2027-01-02 审查批：settled 的 state.isWaitInput 兜底不能当连过依据）。
	const autoPassWaits = Math.max(0, Math.min(MAX_AUTO_PASS_WAITS, Math.floor(options.autoPassWaits ?? 0)))
	let waitsPassed = 0
	if (autoPassWaits > 0 && last.actionError === undefined && last.waitEvent !== undefined && !engine.isExited()) {
		let passState = last.state
		while (waitsPassed < autoPassWaits && !engine.isExited()) {
			const plainWait = passState?.isWaitInput === true && !(passState?.inputType ?? "").trim()
			if (!plainWait) {
				break
			}
			const gate = await requestButtons(engine, requestTimeoutMs)
			if (gate.buttons.length > 0) {
				break
			}
			const passOutcome = await runAttempt(
				engine,
				{ kind: "key", key: "Enter" },
				{
					memory,
					stateBefore: passState,
					screenBefore: undefined,
					settleTimeoutMs,
					requestTimeoutMs,
					screenLines,
					maxScreenChars,
				},
			)
			// 连过步骤只上抛影响判断的 note（对话框 / 动作失败）——常规步骤的提示由 waitsPassed 汇总
			for (const note of passOutcome.notes) {
				if (note.includes("对话框") || note.includes("动作请求失败")) {
					pushNotes([note])
				}
			}
			if (passOutcome.waitEvent === undefined) {
				pushNotes(["连过停止：最后一次 Enter 没有等到新的 wait 事件（引擎可能没响应或已离开纯 WAIT），不再自动连过"])
				break
			}
			waitsPassed++
			passState = passOutcome.state ?? passState
			last = passOutcome
		}
		if (waitsPassed > 0) {
			pushNotes([`本次 act 自动连过了 ${waitsPassed} 个纯 WAIT（每个按 Enter 推进，上限 ${autoPassWaits}）`])
		}
	}

	// —— 状态尾巴（报告 44 §2.1 B1）：动作后的按钮与「下一步在等什么」一次给足 ——
	const tailButtons = await requestButtons(engine, requestTimeoutMs)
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
		waitsPassed,
		buttons: tailButtons.buttons,
		buttonsError: tailButtons.error,
		buttonsAtMs: tailButtons.atMs,
		waiting: formatWaitingDescription(last.state),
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

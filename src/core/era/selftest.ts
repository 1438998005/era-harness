/**
 * era_verify 的 smoke / fuzz 自测场景（KB 33 §33.3 P1 + 报告 43 §5.1 P1）。
 *
 * 场景只依赖 `SelfTestSession` 接口，`CliDebugSession` 经 `cliDebugSelfTestSession`
 * 适配；动作语义（实时 state 复核、`moved`、`settled=false`、未领取事件回放、
 * 丢键双判据重试、notes 通道）复用 `driver-session.ts` 的纯操作层，不重复实现。
 *
 * 两个场景都**会推进游戏剧情并可能写 sav**：调用方必须显式 `allow_progress`
 * （handler 的审批文案与 `runCliDebugSelfTest` 的双重检查都要求它）。
 */

import { parseLog } from "@eraharness/log/parser"
import { CliDebugSession } from "./clidebug"
import {
	type CliButton,
	type CliDebugJson,
	type CliScreen,
	type CliState,
	chooseSmokeAction,
	describeAction,
	formatButtonsSummary,
	formatStateSummary,
	type PrimitiveAction,
	parseButtonsResult,
	parseLogResult,
	parseScreenResult,
	parseStateResult,
	pickFuzzAction,
} from "./clidebug-proto"
import { type DriverEngine, type DriverMemory } from "./driver-engine"
import {
	actOnEngine,
	DRIVER_REQUEST_TIMEOUT_MS,
	DRIVER_SETTLE_TIMEOUT_MS,
	type DriverInputAction,
	MAX_AUTO_PASS_WAITS,
	syncEngine,
} from "./driver-session"
import { clampContent, clampNote, OUTPUT_BUDGETS } from "./output-budget"
import { type HideWindowFn, runHideWindow, type WindowHideResult } from "./window"

export const SELFTEST_DEFAULT_STEPS = 12
export const SELFTEST_MIN_STEPS = 1
export const SELFTEST_MAX_STEPS = 200
export const SELFTEST_DEFAULT_SEED = 1
export const SELFTEST_BOOT_TIMEOUT_MS = 90_000
export const SELFTEST_MAX_TIMEOUT_MS = 600_000
const SELFTEST_LOG_LINES = 500
const MAX_DIAGNOSTIC_SAMPLES = 50
const MAX_ACTION_RECORDS = 20
const MAX_NOTES = 24

export type SelfTestScenario = "smoke" | "fuzz"

export interface SelfTestSession {
	readonly pid?: number
	hello(): { protocol?: number; version?: string } | undefined
	waitForInput(timeoutMs: number): Promise<{ inputType?: string } | undefined>
	state(timeoutMs: number): Promise<CliState>
	screen(lines: number, timeoutMs: number): Promise<CliScreen>
	buttons(timeoutMs: number): Promise<CliButton[]>
	key(key: string, timeoutMs: number): Promise<void>
	input(text: string, timeoutMs: number): Promise<void>
	click(index: number, timeoutMs: number): Promise<void>
	log(lines: number, timeoutMs: number): Promise<string | undefined>
	outText(): string
	events(): readonly CliDebugJson[]
	isExited(): boolean
	getExitCode(): number | null | undefined
	wasKilled(): boolean
}

export interface SelfTestCheck {
	name: string
	ok: boolean
	detail: string
	atMs: number
}

export interface SelfTestActionRecord {
	step: number
	kind: PrimitiveAction["kind"]
	detail: string
	settled: boolean
	moved?: boolean
	screenChanged?: boolean
	retried: boolean
	/** 本步 act 内自动连过的纯 WAIT 数（0 = 没有连过） */
	waitsPassed: number
	stateBefore?: string
	state?: string
	inputType?: string
	notes: string[]
}

export interface SelfTestOptions {
	scenario: SelfTestScenario
	steps?: number
	seed?: number
	bootTimeoutMs?: number
	/**
	 * 整次自测的总时长预算（毫秒）：含 boot 等待与全部步骤（era_verify 的 timeout_seconds
	 * 传到这里）。到点后不再开新步骤、未执行完的 fuzz 记 time-budget FAIL。
	 */
	totalTimeoutMs?: number
	settleTimeoutMs?: number
	requestTimeoutMs?: number
	screenLines?: number
}

export interface SelfTestResult {
	scenario: SelfTestScenario
	ok: boolean
	durationMs: number
	pid?: number
	protocol?: number
	version?: string
	checks: SelfTestCheck[]
	actions: SelfTestActionRecord[]
	/**
	 * 答案序列（报告 44 §2.2 A1，emuera-tty 的 ANSWERS=FILE 重放语义）：每步按顺序一条
	 * `describeAction` 纯动作文本（不含 reason）。BUG 报告把 seed（fuzz）与它一起附上，
	 * 引擎/游戏版本一致时按序重发即可复现同一条路径。
	 */
	answers: string[]
	/** 全部步骤自动连过的纯 WAIT 总数（smoke/fuzz 默认开启连过） */
	waitsPassed: number
	notes: string[]
	state?: CliState
	stateAtMs: number
	diagnosticsTotal: number
	fatal?: string
	diagnostics: string[]
	logTail: string
	outTail: string
	buttonsSummary: string
	reachedInputWait: boolean
	exited: boolean
	exitCode?: number | null
	killed: boolean
	/** 隐藏引擎 GUI 窗口的结果（未请求隐藏时 undefined） */
	windowHide?: WindowHideResult
}

/** 确定性随机源（fuzz 用）：同 seed 同序列 */
export function mulberry32(seed: number): () => number {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let value = state
		value = Math.imul(value ^ (value >>> 15), value | 1)
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296
	}
}

/** 把 CliDebugSession 适配成 SelfTestSession（请求失败抛错，由调用方记 notes） */
export function cliDebugSelfTestSession(session: CliDebugSession): SelfTestSession {
	return {
		pid: session.pid,
		hello: () => session.getHello() as { protocol?: number; version?: string } | undefined,
		waitForInput: async (timeoutMs) => {
			const event = await session.waitForEvent((candidate) => candidate.type === "wait", timeoutMs)
			if (!event) {
				return undefined
			}
			return { inputType: typeof event.inputType === "string" ? event.inputType : undefined }
		},
		state: async (timeoutMs) => parseStateResult(await session.request({ cmd: "state" }, timeoutMs)),
		screen: async (lines, timeoutMs) => parseScreenResult(await session.request({ cmd: "screen", lines }, timeoutMs)),
		buttons: async (timeoutMs) => parseButtonsResult(await session.request({ cmd: "buttons" }, timeoutMs)),
		key: async (key, timeoutMs) => {
			await session.request({ cmd: "key", key }, timeoutMs)
		},
		input: async (text, timeoutMs) => {
			await session.request({ cmd: "input", text }, timeoutMs)
		},
		click: async (index, timeoutMs) => {
			await session.request({ cmd: "click", index }, timeoutMs)
		},
		log: async (lines, timeoutMs) => parseLogResult(await session.request({ cmd: "log", lines }, timeoutMs)),
		outText: () => session.getOutText(),
		events: () => session.getEvents(),
		isExited: () => session.isExited(),
		getExitCode: () => session.getExitCode(),
		wasKilled: () => session.wasKilled(),
	}
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

/** 把 SelfTestSession 适配成 DriverEngine（供 actOnEngine / syncEngine 复用动作语义） */
function sessionAsEngine(session: SelfTestSession): DriverEngine {
	return {
		request: async (cmd, timeoutMs) => {
			const name = String(cmd.cmd ?? "")
			if (name === "state") {
				return { ...(await session.state(timeoutMs)) } as unknown as CliDebugJson
			}
			if (name === "screen") {
				const screen = await session.screen(typeof cmd.lines === "number" ? cmd.lines : 30, timeoutMs)
				return { lines: screen.lines, divs: screen.divs } as unknown as CliDebugJson
			}
			if (name === "buttons") {
				return { buttons: await session.buttons(timeoutMs) } as unknown as CliDebugJson
			}
			if (name === "key") {
				await session.key(String(cmd.key ?? "Enter"), timeoutMs)
				return { ok: true }
			}
			if (name === "input") {
				await session.input(String(cmd.text ?? ""), timeoutMs)
				return { ok: true }
			}
			if (name === "click") {
				await session.click(typeof cmd.index === "number" ? cmd.index : 0, timeoutMs)
				return { ok: true }
			}
			if (name === "log") {
				return { log: await session.log(typeof cmd.lines === "number" ? cmd.lines : SELFTEST_LOG_LINES, timeoutMs) }
			}
			throw new Error(`未知命令：${name}`)
		},
		events: () => session.events(),
		isExited: () => session.isExited(),
		pid: session.pid,
	}
}

function toDriverAction(action: PrimitiveAction): DriverInputAction {
	if (action.kind === "click") {
		return { kind: "click", index: action.index ?? 0 }
	}
	if (action.kind === "input") {
		return { kind: "input", text: action.text ?? "" }
	}
	return { kind: "key", key: action.key ?? "Enter" }
}

function clampStepCount(raw: number | undefined): number {
	if (raw === undefined || !Number.isFinite(raw)) {
		return SELFTEST_DEFAULT_STEPS
	}
	return Math.min(SELFTEST_MAX_STEPS, Math.max(SELFTEST_MIN_STEPS, Math.floor(raw)))
}

/**
 * 跑 smoke 或 fuzz 场景。调用方负责会话生命周期（启动/退出）与 allow_progress 审批。
 * `ok` 的判据：到达输入等待、无致命错误、每一步 `settled=true` 且动作成功、进程未异常退出。
 */
export async function runSelfTest(session: SelfTestSession, options: SelfTestOptions): Promise<SelfTestResult> {
	const startedAt = Date.now()
	const checks: SelfTestCheck[] = []
	const allActions: SelfTestActionRecord[] = []
	const answers: string[] = []
	let totalWaitsPassed = 0
	const notes: string[] = []
	const pushNote = (text: string) => {
		if (notes.length < MAX_NOTES) {
			notes.push(clampNote(text))
		}
	}
	const pushCheck = (name: string, ok: boolean, detail: string) => {
		checks.push({ name, ok, detail: clampNote(detail), atMs: Date.now() })
	}

	const bootTimeoutMs = Math.max(1000, options.bootTimeoutMs ?? SELFTEST_BOOT_TIMEOUT_MS)
	const settleTimeoutMs = Math.max(1000, options.settleTimeoutMs ?? DRIVER_SETTLE_TIMEOUT_MS)
	const requestTimeoutMs = Math.max(1000, options.requestTimeoutMs ?? DRIVER_REQUEST_TIMEOUT_MS)
	const screenLines = options.screenLines ?? 30
	const totalTimeoutMs =
		options.totalTimeoutMs !== undefined && Number.isFinite(options.totalTimeoutMs)
			? Math.max(1000, Math.floor(options.totalTimeoutMs))
			: undefined
	const deadlineAt = totalTimeoutMs !== undefined ? startedAt + totalTimeoutMs : undefined
	const remainingBudgetMs = () => (deadlineAt === undefined ? undefined : Math.max(0, deadlineAt - Date.now()))
	const budgetExhausted = () => deadlineAt !== undefined && Date.now() >= deadlineAt
	const engine = sessionAsEngine(session)
	const memory: DriverMemory = {}
	const syncOptions = { requestTimeoutMs, screenLines }

	// 1) boot 到输入等待：ready ≠ 就绪，必须等 wait 事件或 state.isWaitInput=true（KB 33 §33.2）
	const bootBudgetMs = Math.min(bootTimeoutMs, remainingBudgetMs() ?? bootTimeoutMs)
	let waitEvent: { inputType?: string } | undefined
	try {
		waitEvent = await session.waitForInput(bootBudgetMs)
	} catch (error) {
		pushNote(`等待输入等待事件出错：${errorText(error)}`)
	}
	const initial = await syncEngine(engine, memory, syncOptions)
	if (initial.stateError) {
		pushNote(`初始 state 读取失败：${initial.stateError}`)
	}
	if (initial.buttonsError) {
		pushNote(`初始 buttons 读取失败：${initial.buttonsError}`)
	}
	const reachedInputWait = waitEvent !== undefined || initial.state?.isWaitInput === true
	pushCheck(
		"input-wait",
		reachedInputWait,
		reachedInputWait
			? `到达输入等待（${waitEvent?.inputType ?? initial.state?.inputType ?? "inputType 未知"}）`
			: `超时 ${bootBudgetMs}ms 未到达输入等待（没收到 wait 事件且 state.isWaitInput 不是 true）`,
	)
	if (!reachedInputWait) {
		pushNote("未到达输入等待：后续动作可能被引擎拒绝，或引擎停在加载/报错画面")
	}

	let currentState = initial.state
	const executeStep = async (step: number, action: PrimitiveAction): Promise<void> => {
		const remaining = remainingBudgetMs()
		const stepSettleTimeoutMs =
			remaining === undefined ? settleTimeoutMs : Math.max(1000, Math.min(settleTimeoutMs, remaining))
		const outcome = await actOnEngine(engine, memory, toDriverAction(action), {
			settleTimeoutMs: stepSettleTimeoutMs,
			requestTimeoutMs,
			screenLines,
			// smoke/fuzz 的每步连过纯 WAIT（上限 MAX_AUTO_PASS_WAITS）：不把步数浪费在收尾提示上（报告 44 §2.1 B3）
			autoPassWaits: MAX_AUTO_PASS_WAITS,
		})
		currentState = outcome.state ?? currentState
		answers.push(describeAction(action))
		totalWaitsPassed += outcome.waitsPassed
		const record: SelfTestActionRecord = {
			step,
			kind: action.kind,
			detail: `${describeAction(action)}${action.reason ? `（${action.reason}）` : ""}`,
			settled: outcome.settled,
			moved: outcome.moved,
			screenChanged: outcome.screenChanged,
			retried: outcome.retried,
			waitsPassed: outcome.waitsPassed,
			stateBefore: outcome.stateBefore ? formatStateSummary(outcome.stateBefore) : undefined,
			state: outcome.state ? formatStateSummary(outcome.state) : undefined,
			inputType: outcome.waitEvent?.inputType ?? outcome.state?.inputType,
			notes: outcome.notes,
		}
		allActions.push(record)
		for (const note of outcome.notes) {
			pushNote(note)
		}
		const movedText = String(outcome.moved ?? "未知")
		const detail = outcome.actionError
			? `动作失败：${outcome.actionError}`
			: outcome.settled
				? `已稳定（moved=${movedText}${outcome.retried ? "，重试过一次" : ""}）`
				: `未稳定（settled=false，moved=${movedText}）：这是实时读，不是稳定回合，不要当成功`
		pushCheck(`step-${step}`, outcome.actionError === undefined && outcome.settled, `${describeAction(action)} → ${detail}`)
		if (!outcome.settled) {
			pushNote(`第 ${step} 步未稳定（settled=false）：引擎可能仍在处理或卡住，先再读一次状态`)
		}
	}

	let buttons: CliButton[] = initial.buttons
	if (options.scenario === "smoke") {
		const action = chooseSmokeAction(buttons, currentState ?? {})
		if (budgetExhausted()) {
			pushNote(`已到总时长上限（${totalTimeoutMs}ms）：smoke 动作未执行`)
			pushCheck("step-1", false, `${describeAction(action)} → 未执行：总时长上限已到`)
		} else {
			await executeStep(1, action)
		}
	} else {
		const steps = clampStepCount(options.steps)
		const seed = Number.isFinite(options.seed) ? Math.floor(options.seed as number) : SELFTEST_DEFAULT_SEED
		const rand = mulberry32(seed)
		pushNote(`fuzz：steps=${steps}，seed=${seed}（同 seed 动作序列可复现）`)
		for (let step = 1; step <= steps; step++) {
			if (session.isExited()) {
				pushNote(`引擎在第 ${step} 步前已退出，剩余步骤不再执行`)
				pushCheck(`step-${step}`, false, "引擎已退出，未能执行")
				break
			}
			if (budgetExhausted()) {
				pushNote(`已到总时长上限（${totalTimeoutMs}ms）：第 ${step} 步起剩余 ${steps - step + 1} 步未执行`)
				pushCheck("time-budget", false, `总时长上限 ${totalTimeoutMs}ms 已到，第 ${step}/${steps} 步起未执行`)
				break
			}
			try {
				buttons = await session.buttons(requestTimeoutMs)
			} catch (error) {
				buttons = []
				pushNote(`第 ${step} 步 buttons 读取失败：${errorText(error)}`)
			}
			const action = pickFuzzAction(rand, buttons, currentState ?? {})
			await executeStep(step, action)
		}
	}

	// 2) 收尾实时态与日志
	const final = await syncEngine(engine, memory, syncOptions)
	if (final.stateError) {
		pushNote(`收尾 state 读取失败：${final.stateError}`)
	}
	if (final.state) {
		currentState = final.state
	}
	let logText: string | undefined
	try {
		logText = await session.log(SELFTEST_LOG_LINES, requestTimeoutMs)
	} catch (error) {
		pushNote(`log 读取失败：${errorText(error)}`)
	}
	const outText = session.outText()
	const parsed = parseLog([logText ?? "", outText].join("\n"))
	const diagnosticsTotal = parsed.diagnostics.length
	const fatalError = parsed.fatalError
	const fatal = fatalError
		? `${fatalError.engine || "发生了预期以外的错误"}${fatalError.exceptionClass ? `：${fatalError.exceptionClass}: ${fatalError.exceptionMessage}` : ""}`
		: undefined
	pushCheck("no-fatal", fatal === undefined, fatal ?? "日志/输出里没有致命错误")
	const diagnostics = parsed.diagnostics
		.slice(-MAX_DIAGNOSTIC_SAMPLES)
		.map((item) => `[Lv${item.severity}] ${item.file}:${item.line} ${item.kind} — ${item.message}`)
	if (diagnosticsTotal > 0) {
		pushNote(
			`本次日志/输出聚合到 ${diagnosticsTotal} 条诊断（末 ${Math.min(diagnosticsTotal, MAX_DIAGNOSTIC_SAMPLES)} 条见报告）`,
		)
	}
	const exited = session.isExited()
	const exitCode = session.getExitCode()
	const exitOk = !exited || exitCode === 0 || exitCode === undefined || exitCode === null
	pushCheck(
		"process",
		exitOk,
		exited ? `引擎已退出（退出码 ${exitCode ?? "无"}，killed=${session.wasKilled()}）` : "引擎仍在运行",
	)

	const ok = checks.every((check) => check.ok)
	if (!ok) {
		pushNote("至少一项检查未通过：先看 checks 里 ok=false 的条目，不要把未稳定读数当成功")
	}
	const outTailClamped = clampContent(outText, OUTPUT_BUDGETS.profileChars, { mode: "tail" })
	const logTailClamped = clampContent(logText ?? "", OUTPUT_BUDGETS.logTailChars, { mode: "tail" })
	const hello = session.hello()

	return {
		scenario: options.scenario,
		ok,
		durationMs: Date.now() - startedAt,
		pid: session.pid,
		protocol: hello?.protocol,
		version: hello?.version,
		checks,
		actions: allActions.slice(-MAX_ACTION_RECORDS),
		answers,
		waitsPassed: totalWaitsPassed,
		notes,
		state: currentState,
		stateAtMs: final.atMs,
		diagnosticsTotal,
		fatal,
		diagnostics,
		logTail: logTailClamped.text,
		outTail: outTailClamped.text,
		buttonsSummary: formatButtonsSummary(buttons),
		reachedInputWait,
		exited,
		exitCode: exited ? exitCode : undefined,
		killed: session.wasKilled(),
	}
}

export interface CliDebugSelfTestOptions extends SelfTestOptions {
	exePath: string
	/** 必须显式 true：smoke/fuzz 会点击/输入，可能推进剧情并写 sav */
	allowProgress: boolean
	/** 测试注入点：默认真 spawn */
	spawnFn?: Parameters<typeof CliDebugSession.start>[2]
	quitGraceMs?: number
	/** 是否启动后隐藏引擎 GUI 窗口（KB 33 §33.3 P0；默认 false，handler 显式传 true） */
	hideWindow?: boolean
	/** 测试注入点：默认 hideMainWindow */
	hideWindowFn?: HideWindowFn
}

/** 高层入口：起引擎 → 跑场景 → 干净 quit。`allowProgress` 不是 true 时拒绝执行。 */
export async function runCliDebugSelfTest(options: CliDebugSelfTestOptions): Promise<SelfTestResult> {
	if (options.allowProgress !== true) {
		const now = Date.now()
		return {
			scenario: options.scenario,
			ok: false,
			durationMs: 0,
			checks: [
				{
					name: "allow-progress",
					ok: false,
					detail: "smoke/fuzz 会推进剧情并可能写存档，必须显式 allow_progress=true",
					atMs: now,
				},
			],
			actions: [],
			answers: [],
			waitsPassed: 0,
			notes: ["未执行：allow_progress 不是 true"],
			stateAtMs: now,
			diagnosticsTotal: 0,
			diagnostics: [],
			logTail: "",
			outTail: "",
			buttonsSummary: "（未启动）",
			reachedInputWait: false,
			exited: false,
			killed: false,
		}
	}
	const session = await CliDebugSession.start(options.exePath, [], options.spawnFn)
	let windowHide: WindowHideResult | undefined
	if (options.hideWindow) {
		windowHide = await runHideWindow(options.hideWindowFn, session.pid)
	}
	try {
		const result = await runSelfTest(cliDebugSelfTestSession(session), options)
		if (!session.isExited()) {
			await session.quit(options.quitGraceMs)
		}
		result.exited = session.isExited()
		result.exitCode = session.isExited() ? session.getExitCode() : undefined
		result.killed = session.wasKilled()
		result.windowHide = windowHide
		return result
	} finally {
		session.dispose()
	}
}

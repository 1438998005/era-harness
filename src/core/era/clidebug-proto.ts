/**
 * `--CliDebug` 协议结果的解析与比较（纯函数，报告 43 §5.1 P1 / A1、A2、A6）。
 *
 * 引擎侧协议定义在 `Emuera/UI/CliDebug/CliDebugHost.cs`：
 * - `state` → `{ state, isInProcess, isWaitInput, inputType? }`
 * - `screen`（lines 默认 30）→ `{ lines: string[], divs?: [{ top, lines }] }`
 * - `buttons` → `{ buttons: [{ index, text, value?, isInteger? }] }`
 * - `log` → `{ log: string }`
 *
 * 语义借鉴 agent-play-plugin：动作后必须实时 `state` 复核并判 `moved`；
 * 未稳定时按实时读展示并标 `settled=false`，不能当成成功回合；
 * 丢键重试需要「状态 + 画面文本」双未变才触发。
 */

export type CliDebugJson = Record<string, unknown>

export interface CliState {
	state?: string
	isInProcess?: boolean
	isWaitInput?: boolean
	inputType?: string
}

export interface CliButton {
	index: number
	text: string
	value?: string
	isInteger?: boolean
}

export interface CliScreen {
	lines: string[]
	divs: Array<{ top: number; lines: string[] }>
	/** 画面文本（物理行以换行拼接） */
	text: string
}

export interface PrimitiveAction {
	kind: "click" | "input" | "key"
	/** 给报告看的一句话（如 `key Enter`、`click 0`、`input "1"`） */
	detail: string
	index?: number
	text?: string
	key?: string
	/** 为什么选这个动作（smoke 报告用） */
	reason?: string
}

export function parseStateResult(event: CliDebugJson): CliState {
	return {
		state: typeof event.state === "string" ? event.state : undefined,
		isInProcess: typeof event.isInProcess === "boolean" ? event.isInProcess : undefined,
		isWaitInput: typeof event.isWaitInput === "boolean" ? event.isWaitInput : undefined,
		inputType: typeof event.inputType === "string" ? event.inputType : undefined,
	}
}

export function parseScreenResult(event: CliDebugJson): CliScreen {
	const lines = Array.isArray(event.lines) ? event.lines.filter((line): line is string => typeof line === "string") : []
	const divs: Array<{ top: number; lines: string[] }> = []
	if (Array.isArray(event.divs)) {
		for (const raw of event.divs) {
			if (!raw || typeof raw !== "object") continue
			const entry = raw as CliDebugJson
			const divLines = Array.isArray(entry.lines)
				? entry.lines.filter((line): line is string => typeof line === "string")
				: []
			divs.push({ top: typeof entry.top === "number" ? entry.top : 0, lines: divLines })
		}
	}
	return { lines, divs, text: lines.join("\n") }
}

export function parseButtonsResult(event: CliDebugJson): CliButton[] {
	if (!Array.isArray(event.buttons)) {
		return []
	}
	const buttons: CliButton[] = []
	for (const raw of event.buttons) {
		if (!raw || typeof raw !== "object") continue
		const entry = raw as CliDebugJson
		const index = typeof entry.index === "number" ? entry.index : buttons.length
		const text = typeof entry.text === "string" ? entry.text : ""
		const value = typeof entry.value === "string" ? entry.value : undefined
		const isInteger = typeof entry.isInteger === "boolean" ? entry.isInteger : undefined
		buttons.push({ index, text, value, isInteger })
	}
	return buttons
}

export function parseLogResult(event: CliDebugJson): string | undefined {
	return typeof event.log === "string" ? event.log : undefined
}

/** 状态签名（state + 是否等待 + 输入类型）；用于 `moved` 比较 */
export function stateSignature(state: CliState | undefined): string {
	if (!state) {
		return "unknown"
	}
	const waitFlag = state.isWaitInput === undefined ? "?" : state.isWaitInput ? "wait" : "busy"
	return `${state.state ?? "?"}|${waitFlag}|${state.inputType ?? "-"}`
}

export function stateHasFields(state: CliState | undefined): boolean {
	return Boolean(state && (state.state !== undefined || state.isWaitInput !== undefined || state.isInProcess !== undefined))
}

/**
 * 动作前后状态是否已变。
 * `undefined` = 缺少可比较的一侧（或两侧都没有协议字段）——不能当「没变」，
 * 也不能当「变了」；丢键重试只在两个判据都明确为 false 时才触发。
 */
export function stateMoved(before: CliState | undefined, after: CliState | undefined): boolean | undefined {
	if (!stateHasFields(before) || !stateHasFields(after)) {
		return undefined
	}
	return stateSignature(before) !== stateSignature(after)
}

/** 画面文本是否改变（undefined = 缺少一侧画面） */
export function screenChanged(before: CliScreen | undefined, after: CliScreen | undefined): boolean | undefined {
	if (!before || !after) {
		return undefined
	}
	return before.text !== after.text
}

/** 一行状态摘要（报告「此刻状态」用） */
export function formatStateSummary(state: CliState | undefined): string {
	if (!state) {
		return "未知（没有 state 读数）"
	}
	const parts = [`state=${state.state ?? "未知"}`]
	if (state.isInProcess !== undefined) {
		parts.push(`isInProcess=${state.isInProcess}`)
	}
	if (state.isWaitInput !== undefined) {
		parts.push(`isWaitInput=${state.isWaitInput}`)
	}
	if (state.inputType) {
		parts.push(`inputType=${state.inputType}`)
	}
	return parts.join(" · ")
}

export function formatButtonsSummary(buttons: readonly CliButton[]): string {
	if (buttons.length === 0) {
		return "（没有按钮）"
	}
	return buttons.map((button) => `[${button.index}] ${button.text}`).join("；")
}

/**
 * 「此刻在等什么」的一句话描述（报告 44 §2.1 B1，emuera-tty 状态尾巴同款语义）：
 * 附在 era_drive act/sync 结果末尾，让 agent 不必再调一次 state 才知道下一步怎么给。
 * `isWaitInput=false` 与缺读数都如实说，不猜测。
 */
export function formatWaitingDescription(state: CliState | undefined): string {
	if (!state) {
		return "未知（没有 state 读数）"
	}
	// 缺 isWaitInput 字段时如实说读数不完整——不能像 isWaitInput=true 那样当成「在等输入」
	//（与 moved/screenChanged「缺一侧必须是 undefined 而不是 false」同款纪律，2027-01-02 审查批）
	if (state.isWaitInput !== true) {
		return state.isWaitInput === false
			? "引擎处理中（不在输入等待；动作后可能仍在跑，先 sync 再看）"
			: "未知（state 读数缺 isWaitInput 字段，不要当成已等待）"
	}
	const inputType = (state.inputType ?? "").trim()
	if (/int/i.test(inputType)) {
		return `一个数字（INPUT，inputType=${inputType}）`
	}
	if (/str/i.test(inputType)) {
		return `文本（INPUTS，inputType=${inputType}）`
	}
	if (inputType) {
		return `一次输入（inputType=${inputType}）`
	}
	return "任意输入继续（WAIT：按键 / 输入 / 点按钮都可以）"
}

export function describeAction(action: { kind: "click" | "input" | "key"; index?: number; text?: string; key?: string }): string {
	switch (action.kind) {
		case "click":
			return `click ${action.index ?? 0}`
		case "input":
			return `input ${JSON.stringify(action.text ?? "")}`
		case "key":
			return `key ${action.key ?? "Enter"}`
	}
}

/**
 * smoke 场景的单步动作（KB 33 §33.3）：
 * 有按钮点 0；否则按 inputType 发 `input 1`（整数）/ `input a`（字符串）/ `key Enter`。
 */
export function chooseSmokeAction(buttons: readonly CliButton[], state: CliState): PrimitiveAction {
	if (buttons.length > 0) {
		const first = [...buttons].sort((a, b) => a.index - b.index)[0] as CliButton
		return {
			kind: "click",
			index: first.index,
			detail: `click ${first.index}`,
			reason: `有 ${buttons.length} 个按钮，点第一个（[${first.index}] ${first.text}）`,
		}
	}
	const inputType = state.inputType ?? ""
	if (/int/i.test(inputType)) {
		return { kind: "input", text: "1", detail: 'input "1"', reason: `inputType=${inputType}，输入整数 1` }
	}
	if (/str/i.test(inputType)) {
		return { kind: "input", text: "a", detail: 'input "a"', reason: `inputType=${inputType}，输入字符串 "a"` }
	}
	return {
		kind: "key",
		key: "Enter",
		detail: "key Enter",
		reason: inputType ? `inputType=${inputType} 没有按钮，按 Enter` : "没有按钮也没有 inputType，按 Enter",
	}
}

const FUZZ_KEYS = ["Enter", "Space", "Z", "X"] as const

/**
 * fuzz 场景按 seed 选动作：`rand()` 是 [0,1) 的确定性随机源（mulberry32）。
 * 有按钮时优先点随机按钮；inputType 是整数/字符串时输入随机值；否则按随机键。
 */
export function pickFuzzAction(rand: () => number, buttons: readonly CliButton[], state: CliState): PrimitiveAction {
	const inputType = state.inputType ?? ""
	const canClick = buttons.length > 0
	const canInput = /int|str/i.test(inputType)
	const roll = rand()
	if (canClick && (roll < 0.5 || !canInput)) {
		const picked = buttons[Math.min(buttons.length - 1, Math.floor(rand() * buttons.length))] as CliButton
		return {
			kind: "click",
			index: picked.index,
			detail: `click ${picked.index}`,
			reason: `fuzz 随机点击按钮 [${picked.index}] ${picked.text}`,
		}
	}
	if (canInput) {
		const text = /int/i.test(inputType) ? String(1 + Math.floor(rand() * 3)) : "a"
		return { kind: "input", text, detail: `input ${JSON.stringify(text)}`, reason: `fuzz 随机输入（inputType=${inputType}）` }
	}
	const key = FUZZ_KEYS[Math.min(FUZZ_KEYS.length - 1, Math.floor(rand() * FUZZ_KEYS.length))] ?? "Enter"
	return { kind: "key", key, detail: `key ${key}`, reason: "fuzz 随机按键" }
}

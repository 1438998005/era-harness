/**
 * 驱动操作层的引擎适配（2027-01-02 审查批自 driver-session.ts 拆出，守 20KB 闸）：
 * `DriverEngine` 是 act/sync/log 共用的最小引擎接口（`CliDebugSession` 经 sessionEngine() 适配）；
 * 未领取事件（wait/dialog）的领取与回放、跨调用记忆（上次领取位置、上次日志全文）也在这里。
 */

import type { CliDebugSession } from "./clidebug"
import type { CliDebugJson } from "./clidebug-proto"

/** 单次回放最多列出的通知条数（超出截断，见 summarizeNotices） */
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

export function summarizeNotices(notices: readonly EngineNotice[]): string {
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
export function takeNotices(engine: DriverEngine, memory: DriverMemory): EngineNotice[] {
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

export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

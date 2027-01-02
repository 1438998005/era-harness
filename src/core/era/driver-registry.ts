/**
 * 驱动会话注册表（报告 43 §5.1 P2 / A8）。
 *
 * 按任务属主登记、每属主上限 2 / 全局上限 4、启动失败即放弃（不留半登记）、
 * 中止清理（releaseDriverSessionsForOwner）与卸载清理（stopAllDriverSessions）。
 * 纯操作层（actOnEngine / syncEngine / readEngineLog）在 driver-session.ts。
 */

import path from "node:path"
import { CliDebugSession, QUIT_GRACE_MS } from "./clidebug"
import { type DriverEngine, type DriverMemory, sessionEngine } from "./driver-engine"
import { MAX_DRIVER_SESSIONS_PER_OWNER, MAX_DRIVER_SESSIONS_TOTAL } from "./driver-session"

export interface DriverSession {
	id: string
	owner: string
	exePath: string
	engineFile: string
	startedAt: number
	session: CliDebugSession
	engine: DriverEngine
	memory: DriverMemory
}

const driverSessions = new Map<string, DriverSession>()
let driverCounter = 0

export interface DriverSessionSummary {
	id: string
	owner: string
	exePath: string
	engineFile: string
	pid?: number
	startedAt: number
	alive: boolean
}

export function summarizeDriverSession(entry: DriverSession): DriverSessionSummary {
	return {
		id: entry.id,
		owner: entry.owner,
		exePath: entry.exePath,
		engineFile: entry.engineFile,
		pid: entry.session.pid,
		startedAt: entry.startedAt,
		alive: !entry.session.isExited(),
	}
}

export function listDriverSessions(owner?: string): DriverSessionSummary[] {
	return [...driverSessions.values()]
		.filter((entry) => owner === undefined || entry.owner === owner)
		.map(summarizeDriverSession)
}

/** 启动驱动会话。撞上限/握手失败时立刻放弃（dispose + 不留登记），不泄漏孤儿进程。 */
export async function startDriverSession(
	owner: string,
	exePath: string,
	spawnFn?: Parameters<typeof CliDebugSession.start>[2],
): Promise<DriverSession> {
	for (const [id, entry] of driverSessions) {
		if (entry.session.isExited()) {
			driverSessions.delete(id)
		}
	}
	const ownedAlive = [...driverSessions.values()].filter((entry) => entry.owner === owner)
	if (ownedAlive.length >= MAX_DRIVER_SESSIONS_PER_OWNER) {
		throw new Error(
			`当前任务已有 ${ownedAlive.length} 个驱动会话（上限 ${MAX_DRIVER_SESSIONS_PER_OWNER}）；先用 action=stop 结束旧会话（ID：${ownedAlive.map((entry) => entry.id).join("、")}）`,
		)
	}
	if (driverSessions.size >= MAX_DRIVER_SESSIONS_TOTAL) {
		throw new Error(`全局驱动会话已达上限 ${MAX_DRIVER_SESSIONS_TOTAL}；先结束不用的会话再启动新的`)
	}
	const session = await CliDebugSession.start(exePath, [], spawnFn)
	let entry: DriverSession | undefined
	try {
		const id = `d${++driverCounter}`
		entry = {
			id,
			owner,
			exePath,
			engineFile: path.basename(exePath),
			startedAt: Date.now(),
			session,
			engine: sessionEngine(session),
			memory: {},
		}
		driverSessions.set(id, entry)
		return entry
	} catch (error) {
		if (entry) {
			abandonDriverSession(entry.id)
		} else {
			session.dispose()
		}
		throw error
	}
}

/** 按属主取会话：给了 sessionId 必须属于该属主；没给时取该属主最新的一个 */
export function getDriverSession(owner: string, sessionId?: string): DriverSession | undefined {
	const trimmed = sessionId?.trim()
	if (trimmed) {
		const entry = driverSessions.get(trimmed)
		return entry && entry.owner === owner ? entry : undefined
	}
	return [...driverSessions.values()]
		.filter((entry) => entry.owner === owner && !entry.session.isExited())
		.sort((a, b) => b.startedAt - a.startedAt)[0]
}

/**
 * 按底层 CliDebug 会话对象反查驱动会话（互斥文案据此区分 era_verify 与 era_drive：
 * 前者跑完自动关闭，后者会一直运行到 action=stop/中止/卸载）。
 */
export function findDriverSessionByCliSession(session: CliDebugSession): DriverSession | undefined {
	for (const entry of driverSessions.values()) {
		if (entry.session === session) {
			return entry
		}
	}
	return undefined
}

export interface DriverStopResult {
	exited: boolean
	killed: boolean
	exitCode: number | null | undefined
}

export async function stopDriverSession(entry: DriverSession, graceMs = QUIT_GRACE_MS): Promise<DriverStopResult> {
	if (!entry.session.isExited()) {
		await entry.session.quit(graceMs)
	}
	const result: DriverStopResult = {
		exited: entry.session.isExited(),
		killed: entry.session.wasKilled(),
		exitCode: entry.session.getExitCode(),
	}
	entry.session.dispose()
	driverSessions.delete(entry.id)
	return result
}

/** 中止清理：某个任务的驱动会话全部结束（handler 捕获 abort 时调用） */
export async function releaseDriverSessionsForOwner(owner: string, graceMs = 2000): Promise<number> {
	const entries = [...driverSessions.values()].filter((entry) => entry.owner === owner)
	for (const entry of entries) {
		await stopDriverSession(entry, graceMs)
	}
	return entries.length
}

/** 扩展卸载清理：同步强杀并注销全部驱动会话（deactivate/tearDown 不能久等） */
export function stopAllDriverSessions(): number {
	const entries = [...driverSessions.values()]
	for (const entry of entries) {
		try {
			entry.session.kill()
			entry.session.dispose()
		} catch {
			// 卸载路径尽量不抛
		}
		driverSessions.delete(entry.id)
	}
	return entries.length
}

/** 放弃一个会话（启动后续步骤失败时）：强杀 + 注销，不留半登记条目 */
export function abandonDriverSession(sessionId: string): boolean {
	const entry = driverSessions.get(sessionId)
	if (!entry) {
		return false
	}
	try {
		entry.session.kill()
		entry.session.dispose()
	} catch {
		// 放弃路径尽量不抛
	}
	driverSessions.delete(sessionId)
	return true
}

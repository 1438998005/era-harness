/**
 * 共享读数措辞纪律（报告 43 §5.1 P0-2 / A4，借鉴 agent-play-plugin）。
 *
 * 一个读数如果**不是本次调用刚产生的**（日志文件、上一次运行留下的转储、
 * 上一次 `log` 命令取回的文本、共享的屏幕快照），就必须同时说清三件套：
 *
 * - age：多旧（产生时刻 + 距今多久）
 * - provenance：从哪来（哪个文件 / 哪条命令 / 哪次运行）
 * - stale：是否已判为旧读数（显式判过期，或年龄超过阈值）
 *
 * 只写「来源：xxx」不够——模型会把 `Analysis.log` 的内容当成此刻状态；
 * 只写「⚠️ 旧文件」也不够——用户不知道它是什么时候的。纯 Node，无依赖。
 */

/** 超过这个年龄（毫秒）且未显式标注时按旧读数处理（沿用 agent-play 的 15 秒阈值） */
export const STALE_READING_MS = 15_000

export interface ReadingStamp {
	/** 读数产生时刻（epoch ms）；undefined = 不知道产生时刻 */
	atMs?: number
	/** 来源，如「log 命令（本次会话）」「Analysis.log」 */
	source: string
	/** 显式判旧/判新；不传时按 atMs 距今是否超过阈值判定 */
	stale?: boolean
}

export interface ReadingStampResult {
	ageMs?: number
	stale: boolean
	/** 一行可贴到报告里的注记 */
	label: string
}

/** 把毫秒时长说成人话（「刚刚」「12 秒前」「3 分钟前」） */
export function formatAge(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / 1000))
	if (seconds < 2) {
		return "刚刚"
	}
	if (seconds < 60) {
		return `${seconds} 秒前`
	}
	const minutes = Math.round(seconds / 60)
	if (minutes < 60) {
		return `${minutes} 分钟前`
	}
	const hours = Math.round(minutes / 60)
	if (hours < 24) {
		return `${hours} 小时前`
	}
	return `${Math.round(hours / 24)} 天前`
}

/** 本地时钟文本（YYYY-MM-DD HH:MM:SS） */
export function formatClock(atMs: number): string {
	const date = new Date(atMs)
	const pad = (value: number) => String(value).padStart(2, "0")
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function stampReading(stamp: ReadingStamp, nowMs = Date.now(), staleAfterMs = STALE_READING_MS): ReadingStampResult {
	const ageMs = stamp.atMs === undefined ? undefined : Math.max(0, nowMs - stamp.atMs)
	const stale = stamp.stale ?? (ageMs !== undefined && ageMs > staleAfterMs)
	const parts = [`来源：${stamp.source}`]
	if (stamp.atMs === undefined) {
		parts.push("产生时刻未知")
	} else if (ageMs !== undefined) {
		parts.push(`产生时刻：${formatClock(stamp.atMs)}（${formatAge(ageMs)}）`)
	}
	if (stale) {
		parts.push("⚠️ 旧读数，不是本次/此刻刚产生的，不要当此刻状态")
	}
	return { ageMs, stale, label: parts.join("；") }
}

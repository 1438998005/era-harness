/**
 * 输出预算常量与如实省略（报告 43 §5.1 P1-2 / A9）。
 *
 * 所有会被模型看到的大文本（screen / log / notes / 画像 / 输出尾）都走这里，
 * 不允许各 handler 自己散写魔法数字：预算集中一处，截断时必须**明确写出省略了多少**，
 * 不许静默截断（模型会把截断后的文本当全文，进而判断错「画面没变」）。
 *
 * 与 `src/shared/content-limits.ts` 的分工：那边是通用的 400KB / 8KB 文本护栏；
 * 这是 era 引擎驱动的专项预算（远小于通用上限，防止一次驱动把上下文吃满）。
 */

export const OUTPUT_BUDGETS = {
	/** `screen` 返回的画面文本上限（字符） */
	screenChars: 6000,
	/** 单条 note 上限（字符） */
	noteChars: 500,
	/** driver / selftest 的 log 文本上限（字符，尾部） */
	logTailChars: 2500,
	/** selftest 输出尾 / 画像段落上限（字符，尾部） */
	profileChars: 4000,
	/** era_verify 引擎输出尾上限（字符，尾部） */
	outTailChars: 1200,
	/** era_verify boot 的控制台缓冲尾部上限（字符，尾部） */
	consoleTailChars: 1600,
	/** 引擎 stderr 读取上限（字节）：引擎会往 stderr 写运行时噪音 */
	stderrBytes: 64 * 1024,
	/** stdout 行缓冲上限（字节）：没有换行的超长行不无限累积 */
	lineBufferBytes: 1024 * 1024,
	/** 增量读日志的单次字节上限 */
	incrementalLogBytes: 8 * 1024 * 1024,
} as const

export interface ClampResult {
	text: string
	truncated: boolean
	omittedChars: number
	omittedLines: number
}

function countNewlines(text: string): number {
	let count = 0
	for (let index = 0; index < text.length; index++) {
		if (text.charCodeAt(index) === 10) {
			count++
		}
	}
	return count
}

/**
 * 按字符预算截断并在结果里如实标注省略量。
 * - mode="tail"（默认）：保留尾部（看日志、看控制台都关心结尾发生了什么）
 * - mode="head"：保留开头（看画像/结构化摘要）
 * `omittedLines` 是「被省略的那一段」的换行数；被省略段非空且末尾没换行时算 1 行。
 */
export function clampContent(text: string, maxChars: number, options: { mode?: "head" | "tail" } = {}): ClampResult {
	const mode = options.mode ?? "tail"
	const limit = Math.max(0, Math.floor(maxChars))
	if (text.length <= limit) {
		return { text, truncated: false, omittedChars: 0, omittedLines: 0 }
	}
	const omittedChars = text.length - limit
	if (mode === "head") {
		const kept = text.slice(0, limit)
		const omitted = text.slice(limit)
		const omittedLines = countNewlines(omitted) + (omitted.endsWith("\n") ? 0 : 1)
		return {
			text: `${kept}\n……（已省略后面的 ${omittedChars} 字符 / ${omittedLines} 行）`,
			truncated: true,
			omittedChars,
			omittedLines,
		}
	}
	const omitted = text.slice(0, omittedChars)
	const kept = text.slice(omittedChars)
	const omittedLines = countNewlines(omitted) + (omitted.endsWith("\n") || omitted.length === 0 ? 0 : 1)
	return {
		text: `……（已省略前面的 ${omittedChars} 字符 / ${omittedLines} 行）\n${kept}`,
		truncated: true,
		omittedChars,
		omittedLines,
	}
}

/** 单条 note 的预算（只保留开头，附省略量） */
export function clampNote(text: string, maxChars: number = OUTPUT_BUDGETS.noteChars): string {
	const trimmed = text.trim()
	if (trimmed.length <= maxChars) {
		return trimmed
	}
	const omitted = trimmed.length - maxChars
	return `${trimmed.slice(0, maxChars)}…（本条 note 已省略 ${omitted} 字符）`
}

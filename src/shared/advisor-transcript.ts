/**
 * 顾问（Advisor）对话记录压缩模块：把 clineMessages 压成顾问可读的文本记录。
 *
 * 从 `src/shared/advisor.ts` 拆出（20KB 文件闸门）。设计移植自 MiniMax Code（MIT，
 * https://github.com/MiniMax-AI/minimax-code）的 advisor 记录构造协议，原创 TypeScript 实现。
 *
 * 安全纪律：
 * - 送审前脱敏密钥形态字符串（跨厂商顾问会看到全文）；
 * - 引文里的 `<system-reminder>` / `<advisor-review>` / `<advice>` / `<transcript>` 标签转义，
 *   防止对话记录伪造运行时结构（提示注入）。
 */

import { EXPLAIN_TOOL_LABELS } from "./explainApproval"

export const ADVISOR_MAX_TRANSCRIPT_CHARS = 28000
export const ADVISOR_MAX_USER_TEXT_CHARS = 3000
export const ADVISOR_MAX_TOOL_TEXT_CHARS = 1200

/**
 * 转义引文中的敏感标签：闭合标签不能提前结束它所在的块，
 * 引用的 `<system-reminder>` 也不能冒充运行时提醒。
 */
export function escapeAdvisorQuotedTags(text: string): string {
	return text.replace(/<(\/?)(system-reminder|advisor-review|advice|transcript)(?=[\s>/]|$)/gi, "&lt;$1$2")
}

/** 跨厂商送审前脱敏密钥形态字符串（只做保守模式替换，不误伤普通代码标识符）。 */
export function redactAdvisorSecrets(text: string): string {
	return text
		.replace(/\b(sk-[A-Za-z0-9_-]{12,}|tp-[A-Za-z0-9_-]{12,})\b/g, "[REDACTED_KEY]")
		.replace(/(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi, "$1[REDACTED]")
		.replace(/((?:api[_-]?key|access[_-]?token|secret|password)\s*[:=]\s*["']?)[A-Za-z0-9._~+/-]{8,}/gi, "$1[REDACTED]")
}

export interface AdvisorTranscriptMessage {
	type?: string
	say?: string
	ask?: string
	text?: string
	partial?: boolean
}

function clampText(value: string, max: number): string {
	const trimmed = value.trim()
	return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed
}

function describeAdvisorToolCard(raw: string, isAsk: boolean): string | undefined {
	let parsed: Record<string, unknown>
	try {
		parsed = JSON.parse(raw) as Record<string, unknown>
	} catch {
		return raw.trim() ? `[工具] ${clampText(raw, 200)}` : undefined
	}
	const toolKey = typeof parsed.tool === "string" ? parsed.tool : ""
	const label =
		toolKey === "advisor"
			? "顾问审阅"
			: (EXPLAIN_TOOL_LABELS[toolKey as keyof typeof EXPLAIN_TOOL_LABELS] ?? (toolKey || "工具"))
	if (toolKey === "advisor") {
		const content = typeof parsed.content === "string" ? clampText(parsed.content, ADVISOR_MAX_TOOL_TEXT_CHARS) : ""
		const modelLabel = typeof parsed.modelLabel === "string" && parsed.modelLabel ? `·${parsed.modelLabel}` : ""
		return content ? `[${label}${modelLabel}] ${content}` : undefined
	}
	const target = [parsed.path, parsed.regex, parsed.filePattern, parsed.command].find(
		(value): value is string => typeof value === "string" && value.trim().length > 0,
	)
	const pieces: string[] = []
	if (target) {
		pieces.push(clampText(target, 240))
	}
	if (isAsk) {
		pieces.push("（等待用户确认）")
	} else {
		if (typeof parsed.note === "string" && parsed.note.trim()) {
			pieces.push(clampText(parsed.note, 200))
		}
		if (typeof parsed.content === "string" && parsed.content.trim() && toolKey !== "readFile") {
			pieces.push(`内容：${clampText(parsed.content, 600)}`)
		}
		if (typeof parsed.diff === "string" && parsed.diff.trim()) {
			pieces.push(`diff：${clampText(parsed.diff, 800)}`)
		}
	}
	return `[${label}] ${pieces.join(" | ") || "（无附加信息）"}`
}

/**
 * 把 clineMessages 压成顾问可读的对话记录（尾部优先、有字符预算）。
 * 若首条用户任务被预算挤出，会单独补在最前面（与上游「超窗时仍保留首条用户消息」一致）。
 */
export function buildAdvisorTranscript(
	messages: readonly AdvisorTranscriptMessage[],
	opts?: { maxChars?: number; finalReply?: string },
): string {
	const maxChars = opts?.maxChars ?? ADVISOR_MAX_TRANSCRIPT_CHARS
	const entries: { index: number; text: string }[] = []
	let firstTask: { index: number; text: string } | undefined

	for (let index = 0; index < messages.length; index++) {
		const message = messages[index]
		if (!message || message.partial) {
			continue
		}
		const text = typeof message.text === "string" ? message.text : ""
		let line: string | undefined
		if (message.say === "task") {
			line = `[用户] ${clampText(text, ADVISOR_MAX_USER_TEXT_CHARS)}`
			if (!firstTask && text.trim()) {
				firstTask = { index, text: `[用户·首条任务] ${clampText(text, 1500)}` }
			}
		} else if (message.say === "user_feedback") {
			line = `[用户] ${clampText(text, ADVISOR_MAX_USER_TEXT_CHARS)}`
		} else if (message.say === "text") {
			line = `[助手] ${clampText(text, 2000)}`
		} else if (message.say === "completion_result") {
			line = `[助手·最终回复] ${clampText(text, 2000)}`
		} else if (message.say === "tool") {
			line = describeAdvisorToolCard(text, false)
		} else if (message.ask === "tool") {
			line = describeAdvisorToolCard(text, true)
		} else if (message.say === "command") {
			line = `[命令] ${clampText(text, 400)}`
		} else if (message.say === "command_output") {
			line = `[命令输出] ${clampText(text, 800)}`
		} else if (message.say === "error") {
			line = `[错误] ${clampText(text, 600)}`
		}
		if (line && line.trim()) {
			entries.push({ index, text: line })
		}
	}

	const picked: { index: number; text: string }[] = []
	let total = 0
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i]
		if (total + entry.text.length > maxChars) {
			break
		}
		picked.push(entry)
		total += entry.text.length + 2
	}
	picked.reverse()
	if (firstTask && !picked.some((entry) => entry.index === firstTask!.index)) {
		picked.unshift({ index: -1, text: firstTask.text })
	}
	const finalReply = opts?.finalReply?.trim()
	if (finalReply) {
		picked.push({ index: -2, text: `[助手·最终回复] ${clampText(finalReply, 2000)}` })
	}
	const raw = picked.map((entry) => entry.text).join("\n\n")
	return escapeAdvisorQuotedTags(redactAdvisorSecrets(raw))
}

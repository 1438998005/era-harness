/**
 * 发送前的上下文预算复核（KB 08 #308 / B3 的预算半段；#311 R3/R4 二次修正）。
 *
 * 旧口径只在「上一轮已经接近窗口」时才截断（`ContextManager.shouldCompactContextWindow`
 * 读的是上一轮 `api_req_started` 的 usage）。可换模型、换超级长系统提示、或刚读进几个大文件时，
 * **这一轮**的装配量已经超了，上一轮的读数却还很小 —— 于是先发出一个必然 1261 的请求，
 * 再等失败、再自动重试一轮才截断。
 *
 * 这里只做「算」：按实际要发出去的三块内容（系统提示 / 工具描述 / 截断后的对话）估算，
 * 与 `getContextBudget` 的同一个预算公式比较，回答「要不要在发送前先裁」。
 * 裁剪本身仍走 `ContextManager` 既有的区间截断，不在这里另造一套。
 *
 * ⚠️ 估算单位（#311 R3）：旧口径「2 字符 = 1 token」对中文是**低估一倍**（中文约 1 字 1 token），
 * 中文会话里该裁的时候算不出来。现在按码点分档：CJK 1 字 1 token、ASCII 4 字符 1 token、
 * 其余 2 字符 1 token。
 */

import { type ContextBudgetInput, getContextBudget } from "@shared/context-budget"

/** ASCII 每 token 的字符数（英文/代码的经验值）。 */
export const ASCII_CHARS_PER_TOKEN = 4
/** 非 CJK、非 ASCII（拉丁扩展、emoji、符号）每 token 的字符数。 */
export const OTHER_CHARS_PER_TOKEN = 2

/** CJK 统一表意文字、假名、谚文、全角区、兼容表意文字 —— 这些语言基本 1 字 1 token。 */
function isCjkCodePoint(code: number): boolean {
	return (
		(code >= 0x2e80 && code <= 0x9fff) ||
		(code >= 0x3040 && code <= 0x30ff) ||
		(code >= 0xac00 && code <= 0xd7af) ||
		(code >= 0xf900 && code <= 0xfaff) ||
		(code >= 0xff00 && code <= 0xffef) ||
		(code >= 0x20000 && code <= 0x2fa1f)
	)
}

export interface PreSendBudgetInput extends ContextBudgetInput {
	systemPrompt: string
	toolsJson: string
	messagesJson: string
}

export interface PreSendBudgetEstimate {
	contextWindow: number
	reservedOutput: number
	/** 可用输入预算（窗口 − 预留输出） */
	effectiveInputBudget: number
	estimatedTokens: number
	/** 估算是否超过可用输入预算 */
	exceeded: boolean
	/** 目录里有没有可信窗口；false = 未知模型，**不据此裁剪** */
	modelKnown: boolean
	/** 超了多少 token（未超为 0） */
	overBy: number
	/** 系统提示 + 工具描述的 token（裁对话救不回来的那部分） */
	nonMessageTokens: number
	/** 对话历史的 token */
	messagesTokens: number
}

/** 按码点分档估算 token。空串/非字符串一律 0。 */
export function estimateTokensFromText(text: string): number {
	if (typeof text !== "string" || text.length === 0) {
		return 0
	}
	let cjk = 0
	let ascii = 0
	let other = 0
	for (const char of text) {
		const code = char.codePointAt(0) ?? 0
		if (code < 0x80) {
			ascii++
		} else if (isCjkCodePoint(code)) {
			cjk++
		} else {
			other++
		}
	}
	return Math.ceil(cjk + ascii / ASCII_CHARS_PER_TOKEN + other / OTHER_CHARS_PER_TOKEN)
}

export function estimatePreSendBudget(input: PreSendBudgetInput): PreSendBudgetEstimate {
	const budget = getContextBudget(input)
	const systemTokens = estimateTokensFromText(input.systemPrompt)
	const toolsTokens = estimateTokensFromText(input.toolsJson)
	const messagesTokens = estimateTokensFromText(input.messagesJson)
	const estimatedTokens = systemTokens + toolsTokens + messagesTokens
	const modelKnown = typeof input.contextWindow === "number" && Number.isFinite(input.contextWindow) && input.contextWindow > 0
	const overBy = Math.max(0, estimatedTokens - budget.effectiveInputBudget)

	return {
		contextWindow: budget.contextWindow,
		reservedOutput: budget.reservedOutput,
		effectiveInputBudget: budget.effectiveInputBudget,
		estimatedTokens,
		exceeded: overBy > 0,
		modelKnown,
		overBy,
		nonMessageTokens: systemTokens + toolsTokens,
		messagesTokens,
	}
}

/**
 * 要不要靠截断对话来救这一轮（#311 R4）。
 *
 * 系统提示 + 工具描述已经吃掉九成预算时，把对话裁光也还是超 —— 那时截断只是
 * **白白丢掉用户历史**，请求照样失败。这种情况如实放过，让请求按原样发出去，
 * 失败后走既有的 1261 处理路径，至少历史还在。
 */
export function shouldTruncateMessages(estimate: PreSendBudgetEstimate): boolean {
	if (!estimate.exceeded || !estimate.modelKnown) {
		return false
	}
	if (estimate.messagesTokens === 0) {
		return false
	}
	return estimate.nonMessageTokens < estimate.effectiveInputBudget * 0.9
}

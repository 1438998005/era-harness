/**
 * 08 #295：AI 审批的纯核心（机制层）。
 *
 * 本模块只放不依赖 @core/api / vscode 的纯判据与机制，便于 node:test 直接覆盖
 * （test/update/ai-approval-runtime.spec.ts）——照 ask-race.ts、taskBusy.ts 先例：
 * 依赖收成原始值或结构最小对象（enabled/lockKey、消息数组、收流参数、播报回调），
 * 宿主接线（辅助模型 / buildApiHandler / 判词落盘 / Logger）在 utils/aiApproval.ts。
 *
 * 语义与硬闸见 @/shared/aiApproval 文件头；限额单源也在那边（本模块只消费）。
 */

import {
	AI_APPROVAL_MAX_INPUT_CHARS,
	AI_APPROVAL_MAX_OUTPUT_CHARS,
	AI_APPROVAL_TIMEOUT_MS,
	type AiApprovalDecision,
	type AiApprovalVerdict,
	buildAiApprovalReferralNotice,
	parseAiApprovalDecision,
} from "@/shared/aiApproval"
import { EXPLAIN_TRUNCATED_MARK, type ExplainApprovalInput } from "@/shared/explainApproval"

/** 判词元数据（写入 TaskState.lastAiApprovalMeta，供 ToolExecutor 审计消费）。 */
export interface AiApprovalMeta {
	verdict: AiApprovalVerdict
	/** 模型自述理由 / 本仓自产的中文原因——可上聊天（转人工提示行）。 */
	reason?: string
	risk?: string
	/** 请求失败 / 超时的原始报错——仅审计，不上聊天（08 #294）。 */
	error?: string
}

// —— 开关与锁 ——

/** 开关判据（纯函数）：toggled 为 true 且非子代理才开；读不到设置 = 关。 */
export function isAiApprovalEnabled(opts: { aiApprovalToggled?: unknown; isSubagentExecution?: boolean }): boolean {
	return opts.aiApprovalToggled === true && opts.isSubagentExecution !== true
}

/**
 * 每任务互斥锁：串行化「审查 → 播报 → 提问」，防并行工具调用下两条审批互相顶掉
 * （KB 12 §12.37）。enabled = false 时不加锁（开关关 = 零行为变化）。
 */
const reviewLocks = new Map<string, Promise<unknown>>()

export async function withAiApprovalLock<T>(opts: { enabled: boolean; lockKey: string }, fn: () => Promise<T>): Promise<T> {
	if (!opts.enabled) {
		return fn()
	}
	const previous = reviewLocks.get(opts.lockKey) ?? Promise.resolve()
	let release: () => void = () => {}
	const gate = new Promise<void>((resolve) => {
		release = resolve
	})
	const chained = previous.then(() => gate)
	reviewLocks.set(opts.lockKey, chained)
	try {
		await previous
		return await fn()
	} finally {
		release()
		// 锁链尾仍是自己（没有并发再入）才摘除，防长会话 Map 无界增长
		if (reviewLocks.get(opts.lockKey) === chained) {
			reviewLocks.delete(opts.lockKey)
		}
	}
}

// —— 审查输入 ——

/** 单条用户指令的字数上限。 */
export const AI_APPROVAL_MAX_INSTRUCTIONS_PER_ITEM = 2_000
/** 用户指令总字数**硬上限**：装不下的整条丢弃（半条指令可能截掉关键限定语，比缺上下文更危险）。 */
export const AI_APPROVAL_MAX_INSTRUCTIONS_TOTAL = 4_000

/**
 * 从 clineMessages 抽用户指令（say === "task" / "user_feedback"），最近优先。
 * 对杂讯形状宽容、不抛错；消息流读取失败由调用方兜底。
 */
export function collectUserInstructions(messages: readonly unknown[]): string[] {
	const collected: string[] = []
	let total = 0
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i] as { say?: string; text?: string } | undefined
		if ((message?.say === "task" || message?.say === "user_feedback") && message.text?.trim()) {
			const text = message.text.trim().slice(0, AI_APPROVAL_MAX_INSTRUCTIONS_PER_ITEM)
			if (total + text.length > AI_APPROVAL_MAX_INSTRUCTIONS_TOTAL) {
				break
			}
			collected.push(text)
			total += text.length
		}
	}
	// 尾部优先收集 → 反转回时间序，模型读起来符合对话习惯
	return collected.reverse()
}

/** 审查请求的用户内容：环境 + 用户指令 + action 三段（authority 模型：能授权的只有用户指令）。 */
export function buildAiApprovalPayload(
	environment: { cwd: string; platform: string },
	userInstructions: readonly string[],
	action: ExplainApprovalInput,
): string {
	return JSON.stringify({ environment, userInstructions, action })
}

/**
 * 超限判定（08 #291）：action 带截断标记（缺尾的 diff / 命令正文）或 payload 超输入预算，
 * 都不建审查请求——审查者看到的是没看全的内容时，「放行」等于替用户盲批。
 */
export function isAiApprovalOversized(action: ExplainApprovalInput, payload: string): boolean {
	if (action.title.includes(EXPLAIN_TRUNCATED_MARK) || action.details.includes(EXPLAIN_TRUNCATED_MARK)) {
		return true
	}
	return payload.length > AI_APPROVAL_MAX_INPUT_CHARS
}

// —— 收流与超时 ——

export interface RunAiReviewOptions {
	/** 建审查流（宿主侧闭包：api.createMessage(...)）。 */
	createStream: () => AsyncIterable<{ type: string; text?: string }>
	/** 超时时取消请求（api.abort）。 */
	abort?: () => void
	timeoutMs?: number
	/** 输出收集上限（字符）；超过即截断——审查输出只要一个 JSON 对象。 */
	outputCap?: number
}

export type AiReviewOutcome =
	| { ok: true; decision: AiApprovalDecision }
	/** invalidOutput = 解析器自产中文原因（可上聊天）；否则 message 是请求失败原文（仅审计）。 */
	| { ok: false; message: string; invalidOutput?: true }

class AiReviewTimeoutError extends Error {
	constructor() {
		super("审查请求超时")
		this.name = "AiReviewTimeoutError"
	}
}

/**
 * 收流（剥非 text 分块 + 输出封顶）→ 超时 abort → 解析判词。绝不抛错：失败一律
 * 返回 { ok:false }，原始报错在 message 里由调用方决定去向（聊天 / 仅审计）。
 */
export async function runAiReview(options: RunAiReviewOptions): Promise<AiReviewOutcome> {
	const timeoutMs = options.timeoutMs ?? AI_APPROVAL_TIMEOUT_MS
	// 输出上限 = 共享输出限额 ×2：解析器最多剥一层围栏/杂讯，2 倍余量足够
	const outputCap = options.outputCap ?? AI_APPROVAL_MAX_OUTPUT_CHARS * 2

	let buffer = ""
	let timer: ReturnType<typeof setTimeout> | undefined
	const collect = async () => {
		for await (const chunk of options.createStream()) {
			if (chunk.type !== "text" || typeof chunk.text !== "string") {
				continue
			}
			buffer += chunk.text
			if (buffer.length > outputCap) {
				break
			}
		}
	}
	const collecting = collect()
	// 防超时获胜后流错误变成 unhandled rejection；竞速内仍按原 rejection 走，吞不掉真实错误
	collecting.catch(() => {})

	try {
		await Promise.race([
			collecting,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					try {
						options.abort?.()
					} catch {
						// 取消失败不影响超时判定
					}
					reject(new AiReviewTimeoutError())
				}, timeoutMs)
			}),
		])
	} catch (error) {
		if (error instanceof AiReviewTimeoutError) {
			return { ok: false, message: "审查请求超时" }
		}
		return { ok: false, message: error instanceof Error ? error.message : String(error) }
	} finally {
		if (timer) {
			clearTimeout(timer)
		}
	}

	const parsed = parseAiApprovalDecision(buffer)
	if (!parsed.ok) {
		return { ok: false, message: parsed.message, invalidOutput: true }
	}
	return { ok: true, decision: parsed.decision }
}

// —— 转人工播报 ——

export interface AiApprovalReferralDeps {
	/** 刚写入的判词（只有 reason 可上聊天；error 仅审计）。 */
	lastMeta: AiApprovalMeta | undefined
	/** 摘掉还在转圈的半截审批卡（08 #293）。 */
	removeLastPartialAsk: (type: string) => Promise<unknown> | unknown
	/** say 一条 info。 */
	sayInfo: (text: string) => Promise<unknown> | unknown
}

/**
 * 拒绝 / 失败时在审批卡片前播报一行说明（say 先于 ask，KB 12 §12.37 安全侧）。
 * #293：先摘掉该类型的半截 ask 卡——留着它，随后的 say 插队会让 ask 无法原地更新、
 * 另起一张卡，用户会看到「半截卡 + 提示行 + 审批卡」三件套。
 */
export async function announceAiApprovalReferral(
	deps: AiApprovalReferralDeps,
	verdict: Exclude<AiApprovalVerdict, "allow">,
	askType?: string,
): Promise<void> {
	if (askType) {
		await deps.removeLastPartialAsk(askType)
	}
	await deps.sayInfo(buildAiApprovalReferralNotice(verdict, deps.lastMeta?.reason))
}

// —— 审计 ——

/**
 * 审计串（并入既有 tool 事件的 detail，不新增事件类——否则诊断包
 * summarizeModelHealth 的工具调用计数会被审查记录污染）。error 仅审计。
 */
export function aiApprovalAuditDetail(meta: AiApprovalMeta | undefined): string | undefined {
	if (!meta) {
		return undefined
	}
	let detail = `ai_approval=${meta.verdict}`
	if (meta.risk) {
		detail += `;risk=${meta.risk}`
	}
	if (meta.reason) {
		detail += `;reason=${meta.reason}`
	}
	if (meta.error) {
		detail += `;error=${meta.error}`
	}
	return detail
}

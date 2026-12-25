/**
 * 顾问（Advisor）宿主接线：读设置、解析目标模型、发请求、发聊天卡片、统计步数。
 * 纯逻辑与提示词在 @shared/advisor；这里只做依赖 @core/api / StateManager 的接线。
 *
 * 与 MiniMax Code（MIT）一致的语义：
 * - tool 模式：主模型调用 `advisor` 工具时同步咨询；同一对话无新进展的重复调用直接拦截；
 * - proactive 模式：不暴露工具；每个成功/失败的工具步累计一次助手步，达到间隔（默认 10）
 *   后自动审阅并把建议注入下一轮；`condense` 压缩后立即触发一次；
 * - 交付前审阅：主模型调用 attempt_completion 且自上次审阅后有未审阅步骤时咨询一次，
 *   有建议则要求重写最终回复；无异议/超时/失败放行；紧随其后的再次完成不会重复审阅（防循环）；
 * - 失败/超时绝不阻塞主模型：tool 模式返回可继续工作的提示，proactive/final 静默放行。
 */

import { buildApiHandler } from "@core/api"
import {
	type AdvisorCallResult,
	type AdvisorReviewKind,
	buildAdvisorProgressSignature,
	buildAdvisorSystemPrompt,
	buildAdvisorTranscript,
	buildAdvisorUserPayload,
	classifyAdvisorConsultation,
	formatAdvisorCardContent,
	formatAdvisorFinalFollowUpText,
	formatAdvisorProactiveMessageText,
	isAdvisorEnabled as isAdvisorEnabledCore,
	normalizeAdvisorMode,
	normalizeAdvisorReviewEverySteps,
	normalizeAdvisorTimeoutSeconds,
	resolveAdvisorTargetConfig,
	runAdvisorConsultation,
	shouldTriggerFinalReview,
	shouldTriggerProactiveReview,
} from "@shared/advisor"
import { Logger } from "@shared/services/Logger"
import { ClineDefaultTool } from "@shared/tools"
import type { TaskConfig } from "../types/TaskConfig"

export function isAdvisorEnabledForConfig(config: TaskConfig): boolean {
	try {
		return isAdvisorEnabledCore({
			advisorEnabled: config.services.stateManager.getGlobalSettingsKey("advisorEnabled"),
			isSubagentExecution: config.isSubagentExecution,
		})
	} catch {
		return false
	}
}

export function getAdvisorModeForConfig(config: TaskConfig): "tool" | "proactive" {
	try {
		return normalizeAdvisorMode(config.services.stateManager.getGlobalSettingsKey("advisorMode"))
	} catch {
		return "tool"
	}
}

function getAdvisorTimeoutSeconds(config: TaskConfig): number {
	try {
		return normalizeAdvisorTimeoutSeconds(config.services.stateManager.getGlobalSettingsKey("advisorTimeoutSeconds"))
	} catch {
		return 300
	}
}

function getAdvisorEverySteps(config: TaskConfig): number {
	try {
		return normalizeAdvisorReviewEverySteps(config.services.stateManager.getGlobalSettingsKey("advisorReviewEverySteps"))
	} catch {
		return 10
	}
}

// —— 每任务互斥锁（与 AI 审批同款，串行化同一任务的顾问请求） ——

const advisorLocks = new Map<string, Promise<unknown>>()

async function withAdvisorLock<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
	const previous = advisorLocks.get(lockKey) ?? Promise.resolve()
	let release: () => void = () => {}
	const gate = new Promise<void>((resolve) => {
		release = resolve
	})
	const chained = previous.then(() => gate)
	advisorLocks.set(lockKey, chained)
	try {
		await previous
		return await fn()
	} finally {
		release()
		if (advisorLocks.get(lockKey) === chained) {
			advisorLocks.delete(lockKey)
		}
	}
}

// —— 步数统计（仅内存；任务结束后自然淘汰，上限防长会话泄漏） ——

interface AdvisorStepEntry {
	steps: number
	userFeedbackCount: number
	/** 非顾问/非完成工具的执行次数（真实工作进展，供 tool 模式重复咨询拦截） */
	workEpoch: number
	lastToolConsultSignature?: string
}

const advisorStepState = new Map<string, AdvisorStepEntry>()

function ensureStepEntry(taskId: string): AdvisorStepEntry {
	let entry = advisorStepState.get(taskId)
	if (!entry) {
		if (advisorStepState.size >= 500) {
			const oldest = advisorStepState.keys().next().value
			if (oldest !== undefined) {
				advisorStepState.delete(oldest)
			}
		}
		entry = { steps: 0, userFeedbackCount: 0, workEpoch: 0 }
		advisorStepState.set(taskId, entry)
	}
	return entry
}

function countFeedbackInMessages(config: TaskConfig): number {
	try {
		const messages = config.messageState.getClineMessages()
		let count = 0
		for (const message of messages) {
			if (message.say === "user_feedback" && !message.partial) {
				count++
			}
		}
		return count
	} catch {
		return 0
	}
}

/** 用户发来新反馈（继续对话）即开启新的工作段：累计步数归零（对齐上游「只认用户自己的话」）。 */
function syncUserFeedback(config: TaskConfig, entry: AdvisorStepEntry): void {
	const current = countFeedbackInMessages(config)
	if (current !== entry.userFeedbackCount) {
		entry.userFeedbackCount = current
		entry.steps = 0
	}
}

export function getAdvisorWorkSteps(config: TaskConfig): number {
	const entry = ensureStepEntry(config.taskId)
	syncUserFeedback(config, entry)
	return entry.steps
}

export function resetAdvisorWorkSteps(config: TaskConfig): void {
	const entry = ensureStepEntry(config.taskId)
	entry.steps = 0
}

export function getLastAdvisorToolConsultSignature(taskId: string): string | undefined {
	return advisorStepState.get(taskId)?.lastToolConsultSignature
}

export function setLastAdvisorToolConsultSignature(taskId: string, signature: string): void {
	ensureStepEntry(taskId).lastToolConsultSignature = signature
}

/**
 * tool 模式重复咨询拦截用的进展签名：只看真实工作进展（工具执行次数 + 用户新反馈次数）。
 * 不看 clineMessages 长度 / 最后一条消息 ts / lastToolName：每轮 API 请求的 api_req_started、
 * 顾问卡片本身与 advisor 调用都会改它们，紧邻重复调用会被误判成「有新进展」。
 */
export function getAdvisorProgressSignature(config: TaskConfig): string {
	const entry = ensureStepEntry(config.taskId)
	syncUserFeedback(config, entry)
	return buildAdvisorProgressSignature({
		workEpoch: entry.workEpoch,
		userFeedbackCount: entry.userFeedbackCount,
	})
}

// —— 发卡片 ——

async function emitAdvisorCard(
	config: TaskConfig,
	result: AdvisorCallResult,
	timeoutSeconds: number,
	trigger: AdvisorReviewKind,
): Promise<void> {
	try {
		await config.callbacks.say(
			"tool",
			JSON.stringify({
				tool: "advisor",
				content: formatAdvisorCardContent(result, timeoutSeconds),
				modelLabel: result.modelLabel,
				advisorOutcome: result.outcome,
				advisorTrigger: trigger,
			}),
		)
	} catch {
		// 卡片播报失败不影响主流程
	}
}

// —— 核心咨询 ——

export interface RunAdvisorOptions {
	trigger: AdvisorReviewKind
	steps?: number
	/** 交付前审阅时，当前即将交付的最终回复文本（尚未写入 clineMessages，需单独补进记录） */
	finalReply?: string
	/** true = 无论结果都发卡片（tool 模式）；false/省略 = 只对建议与无异议发卡片 */
	alwaysEmitCard?: boolean
}

export async function runAdvisorConsultationForTask(config: TaskConfig, options: RunAdvisorOptions): Promise<AdvisorCallResult> {
	const startedAt = Date.now()
	if (!isAdvisorEnabledForConfig(config)) {
		return { outcome: "failed", detail: "顾问未开启", durationMs: 0 }
	}
	const timeoutSeconds = getAdvisorTimeoutSeconds(config)

	return withAdvisorLock(config.taskId, async () => {
		const stateManager = config.services.stateManager
		const baseConfiguration = stateManager.getApiConfiguration()
		const target = resolveAdvisorTargetConfig({
			globalProvider: stateManager.getGlobalSettingsKey("advisorDefaultProvider") ?? "",
			globalModelId: stateManager.getGlobalSettingsKey("advisorDefaultModelId") ?? "",
			taskProvider: stateManager.getGlobalSettingsKey("advisorTaskProvider") ?? "__default__",
			taskModelId: stateManager.getGlobalSettingsKey("advisorTaskModelId") ?? "",
			baseConfiguration,
		})

		let transcript = ""
		try {
			transcript = buildAdvisorTranscript(config.messageState.getClineMessages(), {
				finalReply: options.finalReply,
			})
		} catch {
			transcript = ""
		}
		const promptMode = options.trigger === "tool" ? "tool" : "proactive"
		const payload = buildAdvisorUserPayload(options.trigger, transcript, options.steps)

		let result: AdvisorCallResult
		try {
			const api = buildApiHandler(target.configuration, "act")
			const consultation = await runAdvisorConsultation({
				createStream: () => api.createMessage(buildAdvisorSystemPrompt(promptMode), [{ role: "user", content: payload }]),
				abort: () => api.abort?.(),
				timeoutMs: timeoutSeconds * 1000,
			})
			result = classifyAdvisorConsultation(consultation)
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			result = { outcome: "failed", detail: message.slice(0, 200) }
		}

		result.modelLabel = target.modelLabel
		result.durationMs = Date.now() - startedAt
		if (result.outcome === "timed_out" || result.outcome === "failed") {
			Logger.warn(
				`[advisor] ${options.trigger} consultation ${result.outcome} (${result.durationMs}ms): ${result.detail ?? ""}`,
			)
		}

		const shouldEmit = options.alwaysEmitCard === true || result.outcome === "advice" || result.outcome === "no_concerns"
		if (shouldEmit) {
			await emitAdvisorCard(config, result, timeoutSeconds, options.trigger)
		}
		return result
	})
}

/**
 * 工具完成后调用：累计助手步，达到间隔（proactive 模式）即自动审阅并把建议注入下一轮。
 * 开关关闭 / tool 模式 / 子代理 / advisor 自身 / attempt_completion 都是 no-op。
 */
export async function noteAdvisorToolStepAndMaybeReview(config: TaskConfig, toolName: string): Promise<void> {
	if (!isAdvisorEnabledForConfig(config) || config.isSubagentExecution) {
		return
	}
	if (toolName === ClineDefaultTool.ADVISOR || toolName === ClineDefaultTool.ATTEMPT) {
		return
	}
	const entry = ensureStepEntry(config.taskId)
	syncUserFeedback(config, entry)
	// 无论 tool 还是 proactive 模式都记一次真实工作进展（tool 模式的重复咨询拦截靠它判「有没有新进展」）
	entry.workEpoch += 1
	if (getAdvisorModeForConfig(config) !== "proactive") {
		return
	}
	entry.steps += 1
	const everySteps = getAdvisorEverySteps(config)
	// 压缩上下文后立即审阅一次（与上游「compaction summary 触发审阅」一致）
	const compacted = toolName === ClineDefaultTool.CONDENSE
	if (
		!compacted &&
		!shouldTriggerProactiveReview({
			mode: "proactive",
			advisorEnabled: true,
			isSubagentExecution: false,
			steps: entry.steps,
			everySteps,
		})
	) {
		return
	}
	const steps = entry.steps
	entry.steps = 0
	const result = await runAdvisorConsultationForTask(config, { trigger: "proactive", steps })
	const message = formatAdvisorProactiveMessageText(result)
	if (message) {
		config.taskState.userMessageContent.push({ type: "text", text: message })
	}
}

/**
 * attempt_completion 交付前审阅（proactive 模式）。
 * 返回字符串 = 需要模型重写最终回复的追问文本（调用方直接作为普通 tool result 返回）；
 * 返回 undefined = 无异议 / 超时 / 失败 / 未触发，调用方按原流程完成。
 */
export async function maybeRunFinalAdvisorReview(config: TaskConfig, finalReply: string): Promise<string | undefined> {
	if (!isAdvisorEnabledForConfig(config) || config.isSubagentExecution) {
		return undefined
	}
	const entry = ensureStepEntry(config.taskId)
	syncUserFeedback(config, entry)
	const steps = entry.steps
	if (
		!shouldTriggerFinalReview({
			mode: getAdvisorModeForConfig(config),
			advisorEnabled: true,
			isSubagentExecution: false,
			steps,
		})
	) {
		return undefined
	}
	entry.steps = 0
	const result = await runAdvisorConsultationForTask(config, { trigger: "final", steps, finalReply })
	const followUp = formatAdvisorFinalFollowUpText(result)
	if (!followUp) {
		return undefined
	}
	// 先摘掉流式阶段留下的半截完成卡片，再展示顾问卡片，再让模型按建议重写
	await config.callbacks.removeLastPartialMessageIfExistsWithType("say", "completion_result")
	await emitAdvisorCard(config, result, getAdvisorTimeoutSeconds(config), "final")
	return followUp
}

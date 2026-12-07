import { buildApiHandler } from "@core/api"
import { extractAuxiliaryOverride, resolveAuxiliaryApiConfiguration } from "@shared/aux-model"
import type { ClineAsk } from "@shared/ExtensionMessage"
import {
	AI_APPROVAL_MAX_OUTPUT_CHARS,
	AI_APPROVAL_TIMEOUT_MS,
	type AiApprovalVerdict,
	buildAiApprovalAction,
	buildAiApprovalSystemPrompt,
	shouldAiReview,
} from "@/shared/aiApproval"
import { Logger } from "@/shared/services/Logger"
import type { TaskConfig } from "../types/TaskConfig"
import {
	announceAiApprovalReferral as announceReferralCore,
	buildAiApprovalPayload,
	collectUserInstructions,
	isAiApprovalOversized,
	isAiApprovalEnabled as isEnabledCore,
	runAiReview,
	withAiApprovalLock as withLockCore,
} from "./aiApprovalCore"

/**
 * 08 #289（#295 拆分后）：AI 审批的宿主接线——审查请求的装配与判词落盘。
 *
 * 语义与硬闸见 @/shared/aiApproval 文件头；纯机制（锁 / 指令收集 / 收流与超时 /
 * 超限判定 / 转人工播报 / 审计串）在 ./aiApprovalCore，可被 node:test 直接覆盖。
 *
 * 审查输入 = 环境（cwd / platform）+ 用户指令（clineMessages 里 say==="task" /
 * "user_feedback" 的文本，最近优先、总量硬上限）+ 待审 action——⛔ 不含工具结果、
 * 助手正文、项目文件（dsh auto-review 的 authority 模型：能授权的只有用户指令）；
 * read 类卡片连结果正文也不送（08 #292 用户裁定）。
 *
 * 跟随「提示词增强」辅助模型（未配置回落主配置）；被截断 / 超预算的操作不建审查
 * 请求直接转人工（#291）。审查失败（超时 / 输出无效 / 请求抛错）一律按 failed 转人工
 * （用户裁定），绝不静默放行；请求类失败的原始报错只进 meta.error 供审计（#294）。
 */

/** 开关关 = 零行为变化：不锁、不审、不播报。 */
export function isAiApprovalEnabled(config: TaskConfig): boolean {
	try {
		return isEnabledCore({
			aiApprovalToggled: config.services.stateManager.getGlobalSettingsKey("aiApprovalToggled"),
			isSubagentExecution: config.isSubagentExecution,
		})
	} catch {
		return false
	}
}

/** 每任务互斥锁（机制在 aiApprovalCore；开关关时直接执行，不引入任何新行为）。 */
export function withAiApprovalLock<T>(config: TaskConfig, fn: () => Promise<T>): Promise<T> {
	return withLockCore({ enabled: isAiApprovalEnabled(config), lockKey: config.taskId }, fn)
}

export interface AiApprovalRequestOptions {
	/** false = 不送审（命令权限闸等硬闸强制人工的场景由调用方判定）。缺省 true。 */
	aiReview?: boolean
	/** true = AI 放行也补一条 say（卡型是 readFile 而 handler 自动路径有播报时用，08 #297 B7）。 */
	announceWhenAiApproved?: boolean
}

/**
 * 审查一条待审批操作（调用方需已进入 withAiApprovalLock）。
 *
 * 返回：
 * - `undefined`：开关关 / 子代理执行 / 调用方显式跳过 / 不在允许清单——调用方直接走原有流程；
 * - `"allow"`：审查放行，调用方走 handler 现有自动批准流程；
 * - `"deny"` / `"failed"`：转人工（判词已写入 taskState.lastAiApprovalMeta 供审计消费）。
 */
export async function requestAiApproval(
	config: TaskConfig,
	askType: string,
	message: string,
	options?: AiApprovalRequestOptions,
): Promise<AiApprovalVerdict | undefined> {
	if (options?.aiReview === false || !isAiApprovalEnabled(config) || !shouldAiReview(askType, message)) {
		return undefined
	}

	const taskState = config.taskState
	const action = buildAiApprovalAction(askType, message)
	let userInstructions: string[] = []
	try {
		userInstructions = collectUserInstructions(config.messageState.getClineMessages())
	} catch {
		// 消息读取失败不阻塞审查：输入里少一段用户指令而已
	}
	const payload = buildAiApprovalPayload({ cwd: config.cwd, platform: process.platform }, userInstructions, action)

	// #291：被截断 / 超输入预算的操作不送审——审查者看到的是缺尾内容时，「放行」
	// 等于替用户盲批一段没人看全的 diff；直接按 failed 转人工，提示行说明原因。
	if (isAiApprovalOversized(action, payload)) {
		taskState.lastAiApprovalMeta = { verdict: "failed", reason: "操作内容超出审查上限，未送审" }
		Logger.warn("[ai-approval] 操作内容超出审查上限，未送审，转人工")
		return "failed"
	}

	try {
		const stateManager = config.services.stateManager
		const apiConfiguration = stateManager.getApiConfiguration()
		// 跟随「提示词增强」辅助模型（未配置回落主配置）；判据单源在 @shared/aux-model
		const auxConfiguration = resolveAuxiliaryApiConfiguration(
			extractAuxiliaryOverride(apiConfiguration, "enhance"),
			apiConfiguration,
			"act",
		)
		const api = buildApiHandler(auxConfiguration ?? apiConfiguration, "act")
		const outcome = await runAiReview({
			createStream: () => api.createMessage(buildAiApprovalSystemPrompt(), [{ role: "user", content: payload }]),
			abort: () => api.abort?.(),
			timeoutMs: AI_APPROVAL_TIMEOUT_MS,
			outputCap: AI_APPROVAL_MAX_OUTPUT_CHARS * 2,
		})
		if (!outcome.ok) {
			if (outcome.invalidOutput) {
				// 解析器自产的中文原因可上聊天（转人工提示行）
				taskState.lastAiApprovalMeta = { verdict: "failed", reason: outcome.message.slice(0, 120) }
				Logger.warn("[ai-approval] 审查输出无效，转人工")
			} else {
				// 请求失败 / 超时：聊天只给固定句，原始报错仅进审计（#294）
				taskState.lastAiApprovalMeta = { verdict: "failed", error: outcome.message.slice(0, 120) }
				Logger.warn("[ai-approval] 审查请求失败，转人工")
			}
			return "failed"
		}
		const verdict: AiApprovalVerdict = outcome.decision.decision === "allow" ? "allow" : "deny"
		taskState.lastAiApprovalMeta = {
			verdict,
			risk: outcome.decision.risk,
			reason: outcome.decision.reason?.slice(0, 120),
		}
		return verdict
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error)
		taskState.lastAiApprovalMeta = { verdict: "failed", error: reason.slice(0, 120) }
		Logger.warn("[ai-approval] 审查请求失败，转人工")
		return "failed"
	}
}

/**
 * 拒绝 / 失败时在审批卡片前播报一行说明（say 先于 ask，KB 12 §12.37 安全侧）。
 * #293：先摘掉该类型的半截审批卡，再 say——机制在 aiApprovalCore。
 */
export async function announceAiApprovalReferral(
	config: TaskConfig,
	verdict: Exclude<AiApprovalVerdict, "allow">,
	askType?: string,
): Promise<void> {
	return announceReferralCore(
		{
			lastMeta: config.taskState.lastAiApprovalMeta,
			removeLastPartialAsk: (type) => config.callbacks.removeLastPartialMessageIfExistsWithType("ask", type as ClineAsk),
			sayInfo: (text) => config.callbacks.say("info", text),
		},
		verdict,
		askType,
	)
}

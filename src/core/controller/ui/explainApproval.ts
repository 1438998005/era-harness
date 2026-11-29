import { buildApiHandler } from "@core/api"
import { extractAuxiliaryOverride, resolveAuxiliaryApiConfiguration } from "@shared/aux-model"
import {
	buildExplainApprovalSystemPrompt,
	buildExplainApprovalUserContent,
	EXPLAIN_APPROVAL_MAX_OUTPUT_CHARS,
	EXPLAIN_APPROVAL_TIMEOUT_MS,
	type ExplainApprovalInput,
	type ExplainApprovalResult,
	parseExplainApprovalRequest,
	parseExplanationPoints,
} from "@shared/explainApproval"
import type { String as StringMessage, StringRequest } from "@shared/proto/cline/common"
import { String as StringValue } from "@shared/proto/cline/common"
import { Logger } from "@shared/services/Logger"
import type { Controller } from "../index"

/**
 * 08 #280：审批卡片「解释」按钮的一元 RPC。
 *
 * 一次独立的单次白话解释：webview 从待审批卡片取出 ask + 文本，构造三段输入发过来，
 * 这里用「提示词增强」辅助模型（未配置则主配置）跑一次 createMessage，只拼 text。
 * ⛔ 不写 clineMessages、不 say/ask、不替用户回复审批——pending ask 期间任何插队
 * 消息都会作废审批（KB 12 §12.37）；解释是纯旁路，批准/拒绝按钮不受影响。
 *
 * 安全/隐私：操作内容是「数据」不是「指令」（系统提示词已硬约束）；不把操作内容写进
 * 日志，provider 的错误文本也不落日志（可能回显密钥片段，见 KB 19 §19.12）。
 */
export async function explainApproval(controller: Controller, request: StringRequest): Promise<StringMessage> {
	const respond = (result: ExplainApprovalResult) => StringValue.create({ value: JSON.stringify(result) })

	const parsed = parseExplainApprovalRequest(request.value)
	if (!parsed.ok) {
		return respond({ ok: false, message: parsed.message })
	}

	try {
		const apiConfiguration = controller.stateManager.getApiConfiguration()
		// 跟随「提示词增强」辅助模型：配置了专用 provider+密钥时走辅助配置，
		// 未配置时 undefined → 原样走主配置（零行为变化）。判据单源在 @shared/aux-model。
		const auxConfiguration = resolveAuxiliaryApiConfiguration(
			extractAuxiliaryOverride(apiConfiguration, "enhance"),
			apiConfiguration,
			"act",
		)
		const api = buildApiHandler(auxConfiguration ?? apiConfiguration, "act")
		const input: ExplainApprovalInput = parsed.request
		const stream = api.createMessage(buildExplainApprovalSystemPrompt(), [
			{ role: "user", content: buildExplainApprovalUserContent(input) },
		])

		let buffer = ""
		let timer: ReturnType<typeof setTimeout> | undefined
		const collect = async () => {
			for await (const chunk of stream) {
				if (chunk.type !== "text") {
					continue
				}
				buffer += chunk.text
				if (buffer.length > EXPLAIN_APPROVAL_MAX_OUTPUT_CHARS * 2) {
					break
				}
			}
		}

		try {
			await Promise.race([
				collect(),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => {
						try {
							api.abort?.()
						} catch {
							// 取消失败不影响超时判定
						}
						reject(new Error("timeout"))
					}, EXPLAIN_APPROVAL_TIMEOUT_MS)
				}),
			])
		} finally {
			if (timer) {
				clearTimeout(timer)
			}
		}

		const points = parseExplanationPoints(buffer)
		if (points.length === 0) {
			return respond({ ok: false, message: "模型没有返回可用的解释" })
		}
		return respond({ ok: true, points })
	} catch {
		Logger.warn("[explain-approval] 单次解释失败，审批流程不受影响")
		return respond({ ok: false, message: "解释暂时不可用，请稍后再试" })
	}
}

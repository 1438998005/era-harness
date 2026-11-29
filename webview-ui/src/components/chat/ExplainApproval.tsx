import type { ClineMessage } from "@shared/ExtensionMessage"
import { buildExplainApprovalInput, parseExplainApprovalResponse } from "@shared/explainApproval"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { UiServiceClient } from "@/services/grpc-client"
import { isExplainableAsk } from "./chat-view/shared/buttonConfig"

/**
 * 08 #280：审批卡片下方的「解释」按钮（仿 Qoder）。
 *
 * 手动审批时（未开自动批准），点一下让 AI 用白话解释这一步待审批操作做什么、有什么影响；
 * 要点临时显示，批准/拒绝后随卡片一起消失。纯旁路：不发 say/ask、不回复审批，
 * 「批准/拒绝」按钮在解释期间照常可用（KB 12 §12.37 的链路纪律在宿主侧落实）。
 *
 * 状态按 message.ts 归属：同一条消息内 idle → busy → done/error；
 * 消息本身换了一条（ts 变化）立即归零；卸载/换消息后到达的响应一律丢弃。
 */
export function ExplainApproval({
	message,
	onHeightChange,
}: {
	message: ClineMessage
	onHeightChange?: (isTaller: boolean) => void
}) {
	const { t } = useTranslation()
	type RowState = { ts: number; status: "idle" | "busy" | "done" | "error"; points?: string[]; message?: string }
	const [state, setState] = useState<RowState>({ ts: message.ts, status: "idle" })
	// 虚拟列表的高度回调可能每次渲染都换引用；用 ref 避免它触发重复拉取
	const heightRef = useRef(onHeightChange)
	heightRef.current = onHeightChange
	// 响应是异步的：卸载或换消息后到达的结果必须丢弃，不能用旧 ts 上的 setState
	const tsRef = useRef(message.ts)
	tsRef.current = message.ts
	const mountedRef = useRef(true)
	useEffect(
		() => () => {
			mountedRef.current = false
		},
		[],
	)

	// 消息换了一条（ts 变化）→ 状态归零
	useEffect(() => {
		setState({ ts: message.ts, status: "idle" })
	}, [message.ts])

	// busy/done/error 都会新增可见内容：不通知 Virtuoso 的话最后一行会被裁掉
	useEffect(() => {
		if (state.status !== "idle" && state.ts === message.ts) {
			heightRef.current?.(true)
		}
	}, [state, message.ts])

	const run = useCallback(async () => {
		const ts = message.ts
		if (tsRef.current !== ts || state.status === "busy") {
			return
		}
		setState({ ts, status: "busy" })
		try {
			const input = buildExplainApprovalInput(message.ask, message.text)
			const response = await UiServiceClient.explainApproval({
				value: JSON.stringify({ kind: input.kind, title: input.title, details: input.details }),
			})
			if (!mountedRef.current || tsRef.current !== ts) {
				return // 卸载或消息已换：响应丢弃
			}
			const result = parseExplainApprovalResponse(response?.value)
			if (result.ok && result.points) {
				setState({ ts, status: "done", points: result.points })
			} else {
				setState({ ts, status: "error", message: result.message })
			}
		} catch {
			// 不把操作内容或 provider 错误写进日志/UI，只给一句轻提示（KB 19 脱敏纪律）
			if (!mountedRef.current || tsRef.current !== ts) {
				return
			}
			setState({ ts, status: "error", message: undefined })
		}
	}, [message, state.status])

	if (!isExplainableAsk(message)) {
		return null
	}

	const busy = state.status === "busy"
	// #287：消息已换条（ts 变化）后到达的错误提示不再显示（done 分支同款守卫）
	const failed = state.status === "error" && state.ts === message.ts

	return (
		<div className="mt-1 pl-1 flex flex-col gap-1" data-explain-approval={message.ts}>
			{state.status === "done" && state.ts === message.ts && (
				<ul
					className="m-0 flex list-none flex-col gap-1 pl-0 text-xs"
					style={{ color: "var(--vscode-descriptionForeground)" }}>
					{(state.points ?? []).map((point) => (
						<li className="flex items-start gap-1.5" key={point}>
							<span aria-hidden="true">•</span>
							<span>{point}</span>
						</li>
					))}
				</ul>
			)}

			{failed && (
				<div className="text-xs" style={{ color: "var(--vscode-errorForeground)" }}>
					{state.message ?? t("chat.explainApprovalFailed")}
				</div>
			)}

			{state.status !== "done" && (
				<button
					className="inline-flex items-center gap-1.5 self-start rounded border px-2 py-0.5 text-xs"
					disabled={busy}
					onClick={() => void run()}
					style={{
						background: "transparent",
						borderColor: "var(--vscode-panel-border)",
						color: "var(--vscode-descriptionForeground)",
						cursor: busy ? "default" : "pointer",
						opacity: busy ? 0.6 : 1,
					}}
					title={t("chat.explainApprovalHint")}
					type="button">
					<span aria-hidden="true" className="codicon codicon-sparkle" />
					{busy ? t("chat.explainApprovalBusy") : t("chat.explainApproval")}
				</button>
			)}
		</div>
	)
}

import type React from "react"
import { useEffect } from "react"

interface UsePendingChatInputArgs {
	/** 教程「详细解释」按钮写入的一次性文本；null 表示没有待处理内容 */
	pendingChatInput: string | null | undefined
	setInputValue: React.Dispatch<React.SetStateAction<string>>
	/** 消费后清空（传 null） */
	clearPendingChatInput?: (value: null) => void
	textAreaRef: React.RefObject<HTMLTextAreaElement>
}

/**
 * 消费「教程 → 我还是听不懂，请你详细解释」预填的聊天输入（一次性）。
 *
 * - 输入框已有草稿时不覆盖：把预填内容追加在草稿后面（与 addToInput 的追加语义一致）。
 * - 写入后清空 pending，并把焦点与光标放到输入框末尾；**不自动发送**，由用户确认后按回车。
 */
export function usePendingChatInput({
	pendingChatInput,
	setInputValue,
	clearPendingChatInput,
	textAreaRef,
}: UsePendingChatInputArgs) {
	useEffect(() => {
		if (!pendingChatInput) {
			return
		}
		const text = pendingChatInput
		setInputValue((prev) => (prev.trim() ? `${prev}\n\n${text}` : text))
		clearPendingChatInput?.(null)
		// 清空 pending 会让本 effect 重新执行；这里不返回 cleanup，避免把聚焦定时器误取消。
		// 等到下一拍 React 把新文字渲染进输入框后，再滚到底、聚焦并移动光标。
		setTimeout(() => {
			const el = textAreaRef.current
			if (!el || !el.isConnected) {
				return
			}
			el.scrollTop = el.scrollHeight
			el.focus()
			try {
				const end = el.value.length
				el.setSelectionRange(end, end)
			} catch {
				// 个别输入框实现不支持 setSelectionRange；聚焦成功即可
			}
		}, 0)
	}, [pendingChatInput, setInputValue, clearPendingChatInput, textAreaRef])
}

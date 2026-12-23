import { act, renderHook, waitFor } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { usePendingChatInput } from "./usePendingChatInput"

function useHarness(initialPending: string | null) {
	const [inputValue, setInputValue] = useState("")
	const [pending, setPending] = useState<string | null>(initialPending)
	const textAreaRef = { current: null as HTMLTextAreaElement | null }
	usePendingChatInput({
		pendingChatInput: pending,
		setInputValue,
		clearPendingChatInput: setPending,
		textAreaRef,
	})
	return { inputValue, pending, setPending, textAreaRef }
}

describe("usePendingChatInput", () => {
	afterEach(() => {
		document.body.innerHTML = ""
		vi.clearAllMocks()
	})

	it("输入框为空时直接填入，并清空 pending", async () => {
		const { result } = renderHook(() => useHarness("请解释一下身份是什么"))
		await waitFor(() => expect(result.current.inputValue).toBe("请解释一下身份是什么"))
		expect(result.current.pending).toBeNull()
	})

	it("已有草稿时不覆盖，追加在草稿后面", async () => {
		const el = document.createElement("textarea")
		document.body.appendChild(el)
		const { result } = renderHook(() => {
			const [inputValue, setInputValue] = useState("我自己写了一半的草稿")
			const [pending, setPending] = useState<string | null>(null)
			const textAreaRef = { current: el }
			usePendingChatInput({
				pendingChatInput: pending,
				setInputValue,
				clearPendingChatInput: setPending,
				textAreaRef,
			})
			return { inputValue, pending, setPending }
		})

		act(() => result.current.setPending("请详细解释"))
		await waitFor(() => expect(result.current.inputValue).toBe("我自己写了一半的草稿\n\n请详细解释"))
		expect(result.current.pending).toBeNull()
	})

	it("写入后聚焦输入框并把光标放到末尾", async () => {
		const el = document.createElement("textarea")
		el.value = "请详细解释"
		document.body.appendChild(el)
		const { result } = renderHook(() => {
			const [inputValue, setInputValue] = useState("")
			const [pending, setPending] = useState<string | null>("请详细解释")
			const textAreaRef = { current: el }
			usePendingChatInput({ pendingChatInput: pending, setInputValue, clearPendingChatInput: setPending, textAreaRef })
			return { inputValue, pending }
		})
		await waitFor(() => expect(document.activeElement).toBe(el))
		expect(el.selectionStart).toBe(el.value.length)
		expect(result.current.pending).toBeNull()
	})

	it("pending 为 null 时什么都不做", async () => {
		const { result } = renderHook(() => useHarness(null))
		await new Promise((resolve) => setTimeout(resolve, 10))
		expect(result.current.inputValue).toBe("")
		expect(result.current.pending).toBeNull()
	})
})

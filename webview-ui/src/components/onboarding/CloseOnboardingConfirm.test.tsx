import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import CloseOnboardingConfirm from "./CloseOnboardingConfirm"

describe("CloseOnboardingConfirm 关闭引导确认", () => {
	afterEach(() => {
		cleanup()
		vi.useRealTimers()
	})

	it("默认焦点在「继续看完」，倒计时结束前不能确认关闭", () => {
		render(<CloseOnboardingConfirm onCancel={vi.fn()} onConfirm={vi.fn()} seconds={3} />)
		expect(document.activeElement).toBe(screen.getByTestId("close-confirm-cancel"))
		const yes = screen.getByTestId("close-confirm-yes") as HTMLButtonElement
		expect(yes.disabled).toBe(true)
		expect(yes.textContent).toBe("请再等 3 秒再关闭")
	})

	it("倒计时结束后「确认关闭引导」可点，点了才回调", async () => {
		vi.useFakeTimers()
		const onConfirm = vi.fn()
		render(<CloseOnboardingConfirm onCancel={vi.fn()} onConfirm={onConfirm} seconds={3} />)
		const yes = screen.getByTestId("close-confirm-yes") as HTMLButtonElement

		for (let i = 0; i < 3; i++) {
			await act(async () => {
				vi.advanceTimersByTime(1000)
			})
		}
		expect(yes.disabled).toBe(false)
		expect(yes.textContent).toBe("确认关闭引导")

		fireEvent.click(yes)
		expect(onConfirm).toHaveBeenCalledTimes(1)
	})

	it("点「继续看完」或按 Esc 都取消关闭", () => {
		const onCancel = vi.fn()
		render(<CloseOnboardingConfirm onCancel={onCancel} onConfirm={vi.fn()} seconds={3} />)
		fireEvent.click(screen.getByTestId("close-confirm-cancel"))
		expect(onCancel).toHaveBeenCalledTimes(1)

		fireEvent.keyDown(document, { key: "Escape" })
		expect(onCancel).toHaveBeenCalledTimes(2)
	})

	it("倒计时未结束时 Tab 不会把焦点移出弹窗", () => {
		render(<CloseOnboardingConfirm onCancel={vi.fn()} onConfirm={vi.fn()} seconds={3} />)
		const cancel = screen.getByTestId("close-confirm-cancel")
		fireEvent.keyDown(document, { key: "Tab" })
		expect(document.activeElement).toBe(cancel)
	})
})

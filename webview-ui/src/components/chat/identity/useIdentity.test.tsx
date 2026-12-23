import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const baseActions = {
	readFiles: true,
	readFilesExternally: false,
	editFiles: false,
	editFilesExternally: false,
	executeSafeCommands: true,
	executeAllCommands: false,
	useBrowser: false,
	useMcp: false,
}

let mockState: any = { autoApprovalSettings: { version: 1, actions: baseActions } }

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => mockState,
}))
vi.mock("@/components/chat/auto-approve-menu/AutoApproveSettingsAPI", () => ({
	updateAutoApproveSettings: vi.fn().mockResolvedValue(undefined),
}))

import { updateAutoApproveSettings } from "@/components/chat/auto-approve-menu/AutoApproveSettingsAPI"
import { IDENTITY_SKIP_NEXT_PROMPT_KEY, markIdentityChosenInOnboarding } from "./identity"
import { useIdentity } from "./useIdentity"

describe("useIdentity", () => {
	afterEach(() => {
		mockState = { autoApprovalSettings: { version: 1, actions: baseActions } }
		vi.clearAllMocks()
		localStorage.clear()
		sessionStorage.clear()
	})

	it("空对话且未标记时照常弹身份选择框", () => {
		const { result } = renderHook(() => useIdentity(0, true))
		expect(result.current.isPickerOpen).toBe(true)
	})

	it("引导里选过身份后，进入空对话不再重复弹框（只跳过一次）", () => {
		markIdentityChosenInOnboarding()
		const { result } = renderHook(() => useIdentity(0, true))
		expect(result.current.isPickerOpen).toBe(false)
		expect(sessionStorage.getItem(IDENTITY_SKIP_NEXT_PROMPT_KEY)).toBeNull()
	})

	it("已有对话时不打扰，并丢弃遗留标记（重播引导不影响以后的新对话）", () => {
		markIdentityChosenInOnboarding()
		const { result, rerender } = renderHook(({ count }) => useIdentity(count, true), {
			initialProps: { count: 2 },
		})
		expect(result.current.isPickerOpen).toBe(false)
		expect(sessionStorage.getItem(IDENTITY_SKIP_NEXT_PROMPT_KEY)).toBeNull()

		rerender({ count: 0 })
		expect(result.current.isPickerOpen).toBe(true)
	})

	it("状态未水合前不弹框（避免恢复旧任务时误弹）", () => {
		const { result, rerender } = renderHook(({ hydrated }) => useIdentity(0, hydrated), {
			initialProps: { hydrated: false },
		})
		expect(result.current.isPickerOpen).toBe(false)
		rerender({ hydrated: true })
		expect(result.current.isPickerOpen).toBe(true)
	})

	it("选「权限全开」打开全部自动批准，切回普通身份恢复原档位", async () => {
		const { result } = renderHook(() => useIdentity(0, true))

		await act(async () => {
			await result.current.selectMode("unrestricted")
		})
		expect(updateAutoApproveSettings).toHaveBeenCalledTimes(1)
		expect(vi.mocked(updateAutoApproveSettings).mock.calls[0]?.[0].actions).toEqual({
			readFiles: true,
			readFilesExternally: true,
			editFiles: true,
			editFilesExternally: true,
			executeSafeCommands: true,
			executeAllCommands: true,
			useBrowser: true,
			useMcp: true,
		})
		expect(localStorage.getItem("era.identity.mode")).toBe("unrestricted")
		await waitFor(() => expect(result.current.isPickerOpen).toBe(false))

		await act(async () => {
			await result.current.selectMode("self")
		})
		expect(updateAutoApproveSettings).toHaveBeenCalledTimes(2)
		expect(vi.mocked(updateAutoApproveSettings).mock.calls[1]?.[0].actions).toEqual(baseActions)
		expect(localStorage.getItem("era.identity.mode")).toBe("self")
	})
})

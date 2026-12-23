import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

let mockState: any = { backgroundCommandRunning: false, workspaceRoots: [] }
vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => mockState,
}))
vi.mock("@/services/grpc-client", () => ({
	TaskServiceClient: {
		newTask: vi.fn().mockResolvedValue({}),
		askResponse: vi.fn().mockResolvedValue({}),
		clearTask: vi.fn().mockResolvedValue({}),
		cancelTask: vi.fn().mockResolvedValue({}),
		cancelBackgroundCommand: vi.fn().mockResolvedValue({}),
	},
	SlashServiceClient: { condense: vi.fn(), reportBug: vi.fn() },
}))

import { TaskServiceClient } from "@/services/grpc-client"
import { useMessageHandlers } from "./useMessageHandlers"

const makeChatState = () =>
	({
		inputValue: "",
		setInputValue: vi.fn(),
		activeQuote: null,
		setActiveQuote: vi.fn(),
		selectedImages: [],
		setSelectedImages: vi.fn(),
		selectedFiles: [],
		setSelectedFiles: vi.fn(),
		sendingDisabled: false,
		setSendingDisabled: vi.fn(),
		enableButtons: false,
		setEnableButtons: vi.fn(),
		clineAsk: undefined,
		lastMessage: undefined,
	}) as any

describe("useMessageHandlers 工作区门控", () => {
	afterEach(() => {
		mockState = { backgroundCommandRunning: false, workspaceRoots: [] }
		vi.clearAllMocks()
	})

	it("没有工作区时拒绝发送：不建任务、不清空输入", async () => {
		const chatState = makeChatState()
		const { result } = renderHook(() => useMessageHandlers([], chatState, "persona"))
		await act(async () => {
			await result.current.handleSendMessage("帮我写一段口上", [], [])
		})
		expect(TaskServiceClient.newTask).not.toHaveBeenCalled()
		expect(chatState.setInputValue).not.toHaveBeenCalled()
	})

	it("有工作区时正常新建任务，并带上身份指令", async () => {
		mockState = { backgroundCommandRunning: false, workspaceRoots: [{ path: "C:/games/eratw" }] }
		const chatState = makeChatState()
		const { result } = renderHook(() => useMessageHandlers([], chatState, "persona"))
		await act(async () => {
			await result.current.handleSendMessage("帮我写一段口上", [], [])
		})
		expect(TaskServiceClient.newTask).toHaveBeenCalledTimes(1)
		const sent = vi.mocked(TaskServiceClient.newTask).mock.calls[0]?.[0] as any
		expect(sent.text).toContain('<era-identity mode="persona">')
		expect(sent.text).toContain("帮我写一段口上")
		expect(chatState.setInputValue).toHaveBeenCalledWith("")
	})
})

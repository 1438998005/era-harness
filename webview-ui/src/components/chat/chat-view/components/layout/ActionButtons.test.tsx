import type { ClineMessage } from "@shared/ExtensionMessage"
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ChatState, MessageHandlers } from "../../types/chatTypes"
import { ActionButtons } from "./ActionButtons"

const mocks = vi.hoisted(() => ({
	executeButtonAction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: ({ children, onClick, disabled }: any) => (
		<button disabled={disabled} onClick={onClick} type="button">
			{children}
		</button>
	),
}))

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}))

const makeScenario = (task: ClineMessage, showScrollToBottom = false) => {
	const chatState = {
		inputValue: "",
		selectedImages: [],
		selectedFiles: [],
		setSendingDisabled: vi.fn(),
		setInputValue: vi.fn(),
		setSelectedImages: vi.fn(),
		setSelectedFiles: vi.fn(),
	} as unknown as ChatState
	const messageHandlers = {
		executeButtonAction: mocks.executeButtonAction,
	} as unknown as MessageHandlers
	const scrollBehavior = {
		showScrollToBottom,
		scrollToBottomSmooth: vi.fn(),
		disableAutoScrollRef: { current: false },
		virtuosoRef: { current: null },
	}
	render(
		<ActionButtons
			chatState={chatState}
			messageHandlers={messageHandlers}
			messages={[task]}
			mode={"act" as never}
			scrollBehavior={scrollBehavior}
			task={task}
		/>,
	)
}

const streamingTask = (): ClineMessage =>
	({ ts: 1, type: "say", say: "api_req_started", partial: true }) as unknown as ClineMessage

const approvalTask = (): ClineMessage =>
	({ ts: 1, type: "ask", ask: "command", text: "dir", partial: false }) as unknown as ClineMessage

const pressEscape = () => {
	const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
	act(() => {
		window.dispatchEvent(event)
	})
	return event
}

describe("ActionButtons Esc 取消", () => {
	afterEach(() => {
		cleanup()
		vi.clearAllMocks()
	})

	it("正在生成且「取消」按钮可见时，按 Esc 触发取消", () => {
		makeScenario(streamingTask())
		expect(screen.getByText("buttons.cancel")).toBeTruthy()
		const event = pressEscape()
		expect(mocks.executeButtonAction).toHaveBeenCalledTimes(1)
		expect(mocks.executeButtonAction).toHaveBeenCalledWith("cancel", undefined, undefined, undefined)
		expect(event.defaultPrevented).toBe(true)
	})

	it("审批卡片（批准 / 拒绝）显示时，按 Esc 不会误触发取消，也不吞掉事件", () => {
		makeScenario(approvalTask())
		expect(screen.getByText("buttons.runCommand")).toBeTruthy()
		const event = pressEscape()
		expect(mocks.executeButtonAction).not.toHaveBeenCalled()
		expect(event.defaultPrevented).toBe(false)
	})

	it("没有操作按钮时，按 Esc 不会误触发取消", () => {
		makeScenario({ ts: 1, type: "ask", ask: "followup", text: "hi" } as unknown as ClineMessage)
		const event = pressEscape()
		expect(mocks.executeButtonAction).not.toHaveBeenCalled()
		expect(event.defaultPrevented).toBe(false)
	})

	it("有取消按钮但被回到底部按钮挡住时，Esc 也不取消", () => {
		makeScenario(streamingTask(), true)
		const event = pressEscape()
		expect(mocks.executeButtonAction).not.toHaveBeenCalled()
		expect(event.defaultPrevented).toBe(false)
	})
})

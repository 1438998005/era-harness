// KB 08 #289：AI 审批开关的 UI 交互测试（审批弹窗复选框 + Bar 摘要标记）。
// 运行：npm run test:ui
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

// jsdom 没有 ResizeObserver（modal 的响应式列布局 useEffect 依赖它），测试里垫最小桩
class ResizeObserverStub {
	observe() {}
	unobserve() {}
	disconnect() {}
}
;(globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver =
	(globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver ?? ResizeObserverStub

const mocks = vi.hoisted(() => ({
	updateSetting: vi.fn().mockResolvedValue(undefined),
	updateAutoApproveSettings: vi.fn().mockResolvedValue(undefined),
}))

const state = vi.hoisted(() => ({
	aiApprovalToggled: false,
	yoloModeToggled: false,
}))

vi.mock("../../settings/utils/settingsHandlers", () => ({
	updateSetting: mocks.updateSetting,
}))

vi.mock("./AutoApproveSettingsAPI", () => ({
	updateAutoApproveSettings: mocks.updateAutoApproveSettings,
}))

// react-use 的 useClickAway 在 jsdom 下依赖真实 DOM 事件，替身掉避免噪音
vi.mock("react-use", () => ({
	useClickAway: vi.fn(),
}))

const useExtensionState = vi.hoisted(() =>
	vi.fn(() => ({
		autoApprovalSettings: {
			version: 1,
			enableNotifications: false,
			actions: {
				readFiles: true,
				editFiles: false,
				executeSafeCommands: false,
				executeAllCommands: false,
				useBrowser: false,
				useMcp: false,
			},
		},
		yoloModeToggled: state.yoloModeToggled,
		aiApprovalToggled: state.aiApprovalToggled,
		navigateToSettings: vi.fn(),
	})),
)

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState,
}))

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeCheckbox: ({ checked, onChange, children }: { checked?: boolean; onChange?: (e: any) => void; children?: any }) => (
		<label data-checked={String(checked === true)}>
			<input checked={checked === true} onChange={onChange} type="checkbox" />
			{children}
		</label>
	),
}))

import AutoApproveBar from "./AutoApproveBar"
import AutoApproveModal from "./AutoApproveModal"

describe("AutoApproveModal：AI 审批复选框", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		state.aiApprovalToggled = false
		state.yoloModeToggled = false
	})

	it('开关关闭时复选框未勾选；勾选经 updateSetting("aiApprovalToggled") 写回', () => {
		const view = render(
			<AutoApproveModal ACTION_METADATA={[]} buttonRef={{ current: null }} isVisible={true} setIsVisible={vi.fn()} />,
		)
		// 按文案定位 AI 审批复选框（通知复选框也在面板里，不能按下标选）
		const aiLabel = Array.from(view.container.querySelectorAll("label")).find(
			(l) => l.textContent === "autoApprove.aiApprovalToggle",
		)
		const aiBox = aiLabel?.querySelector("input[type=checkbox]")
		expect(aiBox).toBeTruthy()
		expect(aiBox!.closest("label")?.getAttribute("data-checked")).toBe("false")
		fireEvent.click(aiBox!)
		expect(mocks.updateSetting).toHaveBeenCalledWith("aiApprovalToggled", true)
	})

	it("开关打开时复选框勾选态来自扩展状态；取消勾选写回 false", () => {
		state.aiApprovalToggled = true
		const view = render(
			<AutoApproveModal ACTION_METADATA={[]} buttonRef={{ current: null }} isVisible={true} setIsVisible={vi.fn()} />,
		)
		const aiLabel = Array.from(view.container.querySelectorAll("label")).find(
			(l) => l.textContent === "autoApprove.aiApprovalToggle",
		)
		const aiBox = aiLabel?.querySelector("input[type=checkbox]")
		expect(aiBox).toBeTruthy()
		expect(aiBox!.closest("label")?.getAttribute("data-checked")).toBe("true")
		fireEvent.click(aiBox!)
		expect(mocks.updateSetting).toHaveBeenCalledWith("aiApprovalToggled", false)
	})

	it("说明文案在面板里可见（实验性 + 硬闸说明）", () => {
		render(<AutoApproveModal ACTION_METADATA={[]} buttonRef={{ current: null }} isVisible={true} setIsVisible={vi.fn()} />)
		expect(screen.getByText("autoApprove.aiApprovalDescription")).toBeTruthy()
	})
})

describe("AutoApproveBar：AI 审批摘要标记", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		state.aiApprovalToggled = false
		state.yoloModeToggled = false
	})

	it("开关打开时摘要以「AI 审批」开头（无勾选项时单独显示）", () => {
		state.aiApprovalToggled = true
		const view = render(<AutoApproveBar />)
		expect(view.container.textContent).toContain("autoApprove.aiApprovalShort")
		expect(view.container.textContent).not.toContain("autoApprove.none")
	})

	it("开关关闭时不显示标记（零行为变化）", () => {
		const view = render(<AutoApproveBar />)
		expect(view.container.textContent).not.toContain("autoApprove.aiApprovalShort")
	})

	it("YOLO 模式下 Bar 显示禁用文案，AI 审批标记不出现在摘要里", () => {
		state.yoloModeToggled = true
		state.aiApprovalToggled = true
		const view = render(<AutoApproveBar />)
		expect(view.container.textContent).not.toContain("autoApprove.aiApprovalShort")
		expect(view.container.textContent).toContain("autoApprove.yolo")
	})
})

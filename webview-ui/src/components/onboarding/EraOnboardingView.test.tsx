import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

// P2-2 回归（2026-11-04 审查）：首启模态不能只靠遮罩。
// 旧实现 ① 背景按钮键盘可达、② 模态只在 step==="intro" 渲染（切到 config 就消失）。
// 这里钉住背景 inert 与「未确认前跨 step 常驻」；并补充小白引导新增的
// 工作区步骤、醒目关闭按钮 + 倒计时确认、身份选择与「以后去哪重开」提示。

vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: ({ children, onClick }: any) => (
		<button onClick={onClick} type="button">
			{children}
		</button>
	),
}))

vi.mock("lucide-react", () => {
	const MockIcon = (props: any) => <span data-icon="" style={props?.style} />
	return {
		AlertTriangleIcon: MockIcon,
		ArrowLeftIcon: MockIcon,
		BookOpenIcon: MockIcon,
		CheckIcon: MockIcon,
		FileCode2Icon: MockIcon,
		FolderOpenIcon: MockIcon,
		MessageSquareTextIcon: MockIcon,
		ShieldCheckIcon: MockIcon,
		SparklesIcon: MockIcon,
		XIcon: MockIcon,
	}
})

vi.mock("@/assets/EraLogo", () => ({ default: () => <span data-logo="" /> }))
vi.mock("@/components/settings/ApiOptions", () => ({ default: () => <div data-api-options="" /> }))
// KB 08 #304：这里以前把 validateApiConfiguration 整个换成 () => undefined，
// 于是「首启能不能挡住无密钥配置」从来没有被这条测试碰过。改为真实校验器 + 可变状态。
let mockState: any = { apiConfiguration: {}, mode: "act", workspaceRoots: [] }
vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => mockState,
}))
vi.mock("@/services/grpc-client", () => ({
	StateServiceClient: {
		setWelcomeViewCompleted: vi.fn().mockResolvedValue({}),
		updateAutoApprovalSettings: vi.fn().mockResolvedValue({}),
	},
	FileServiceClient: { openWorkspaceFolder: vi.fn().mockResolvedValue({}) },
}))

import { FileServiceClient, StateServiceClient } from "@/services/grpc-client"
import EraOnboardingView from "./EraOnboardingView"

const background = () => document.querySelector<HTMLElement & { inert?: boolean }>("div[class*='m-auto']")

const goToConfig = () => {
	fireEvent.click(screen.getByRole("button", { name: "下一步：先确认工作区目录" }))
	fireEvent.click(screen.getByRole("button", { name: "下一步：它能读什么、改什么" }))
	fireEvent.click(screen.getByRole("button", { name: "下一步：选择身份" }))
	fireEvent.click(screen.getByRole("button", { name: "下一步：配置模型服务" }))
}

describe("EraOnboardingView 首启引导", () => {
	afterEach(() => {
		cleanup()
		mockState = { apiConfiguration: {}, mode: "act", workspaceRoots: [] }
		vi.clearAllMocks()
		vi.useRealTimers()
		localStorage.clear()
		sessionStorage.clear()
	})

	it("模态显示时背景内容被置 inert（键盘也到不了「下一步」）", () => {
		render(<EraOnboardingView />)
		expect(screen.getByRole("alertdialog")).toBeTruthy()
		expect(background()?.inert).toBe(true)
	})

	it("未确认前切到下一步，模态仍在（不能靠切 step 绕过）", () => {
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "下一步：先确认工作区目录" }))
		expect(screen.getByText("先确认工作区目录", { selector: "h2" })).toBeTruthy()
		expect(screen.getByRole("alertdialog")).toBeTruthy()
	})

	it("点「知道了」后模态关闭且背景恢复可交互", () => {
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))
		expect(screen.queryByRole("alertdialog")).toBeNull()
		expect(background()?.inert).toBe(false)
	})

	it("工作区步骤讲清读取范围，并能唤起文件夹选择", async () => {
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：先确认工作区目录" }))

		expect(screen.getByText(/还没有打开工作区文件夹/)).toBeTruthy()
		expect(screen.getByText(/不会去翻桌面、文档、其他磁盘或别的游戏文件夹/)).toBeTruthy()
		expect(screen.getByText(/会发送给你配置的模型服务/)).toBeTruthy()

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: /选择游戏文件夹/ }))
			await Promise.resolve()
		})
		expect(FileServiceClient.openWorkspaceFolder).toHaveBeenCalledTimes(1)
	})

	it("身份步骤可以选「口上（剧本）侧」并写入本地存储", () => {
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：先确认工作区目录" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：它能读什么、改什么" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：选择身份" }))

		fireEvent.click(screen.getByRole("button", { name: /口上（剧本）侧/ }))
		expect(localStorage.getItem("era.identity.mode")).toBe("persona")
	})

	it("选了国内通道但没填密钥：完成被挡住并指名道姓（KB 08 #304）", () => {
		mockState = { apiConfiguration: { actModeApiProvider: "mimo" }, mode: "act", workspaceRoots: [] }
		render(<EraOnboardingView />)
		goToConfig()
		fireEvent.click(screen.getByRole("button", { name: "完成，开始使用" }))

		expect(screen.getByText(/请填写 Xiaomi MiMo 的 API 密钥/)).toBeTruthy()
		expect(StateServiceClient.setWelcomeViewCompleted).not.toHaveBeenCalled()
	})

	it("每步都写明以后去哪重新打开引导", () => {
		render(<EraOnboardingView />)
		const text = background()?.textContent ?? ""
		expect(text).toContain("面板右上角的齿轮（设置）")
		expect(text).toContain("「新手引导」→「重新打开新手引导」")
		expect(text).toContain("设置 → 关于")
		expect(text).toContain("重新查看引导页")
	})

	it("未填密钥时首帧就不出现「直接进入」入口（校验结果同步推导，无竞态）", () => {
		mockState = { apiConfiguration: { actModeApiProvider: "mimo" }, mode: "act", workspaceRoots: [] }
		render(<EraOnboardingView />)
		expect(screen.queryByRole("button", { name: "已有可用的模型配置，直接进入" })).toBeNull()
	})

	it("保存引导状态失败时给出可读提示，不静默失败", async () => {
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
		vi.mocked(StateServiceClient.setWelcomeViewCompleted).mockRejectedValueOnce(new Error("boom"))
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "已有可用的模型配置，直接进入" }))
			await Promise.resolve()
		})
		expect(screen.getByText(/保存引导状态失败，请重试/)).toBeTruthy()
		errorSpy.mockRestore()
	})

	it("身份步骤选「权限全开」会同步打开自动批准档位，切回普通身份恢复原档位", async () => {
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
		mockState = {
			apiConfiguration: {},
			mode: "act",
			workspaceRoots: [],
			autoApprovalSettings: { version: 3, actions: baseActions },
		}
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：先确认工作区目录" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：它能读什么、改什么" }))
		fireEvent.click(screen.getByRole("button", { name: "下一步：选择身份" }))

		fireEvent.click(screen.getByRole("button", { name: /权限全开/ }))
		await vi.waitFor(() => expect(StateServiceClient.updateAutoApprovalSettings).toHaveBeenCalledTimes(1))
		const firstArg = vi.mocked(StateServiceClient.updateAutoApprovalSettings).mock.calls[0]?.[0] as any
		expect(firstArg.actions).toEqual({
			readFiles: true,
			readFilesExternally: true,
			editFiles: true,
			editFilesExternally: true,
			executeSafeCommands: true,
			executeAllCommands: true,
			useBrowser: true,
			useMcp: true,
		})
		expect(firstArg.version).toBe(4)

		fireEvent.click(screen.getByRole("button", { name: /本体侧/ }))
		await vi.waitFor(() => expect(StateServiceClient.updateAutoApprovalSettings).toHaveBeenCalledTimes(2))
		const secondArg = vi.mocked(StateServiceClient.updateAutoApprovalSettings).mock.calls[1]?.[0] as any
		expect(secondArg.actions).toEqual(baseActions)
		expect(secondArg.version).toBe(4)
		// 引导里选过身份：打上「跳过下一次身份询问」标记，进入空对话不重复弹框
		expect(sessionStorage.getItem("era.identity.skipNextPrompt")).toBe("1")
	})

	it("关闭按钮醒目；点关闭先提示，倒计时结束后才能确认关闭", async () => {
		vi.useFakeTimers()
		render(<EraOnboardingView />)
		fireEvent.click(screen.getByRole("button", { name: "知道了" }))

		// 先点一次关闭再选「继续看完」：回到引导，不写完成态
		fireEvent.click(screen.getByTestId("onboarding-close-button"))
		expect(screen.getByTestId("close-onboarding-confirm")).toBeTruthy()
		expect(screen.getByText(/建议新手把引导完整看完再继续/)).toBeTruthy()
		expect(document.activeElement).toBe(screen.getByTestId("close-confirm-cancel"))
		fireEvent.click(screen.getByTestId("close-confirm-cancel"))
		expect(screen.queryByTestId("close-onboarding-confirm")).toBeNull()
		expect(StateServiceClient.setWelcomeViewCompleted).not.toHaveBeenCalled()

		// 再点关闭：倒计时结束前「确认关闭」禁用
		fireEvent.click(screen.getByTestId("onboarding-close-button"))
		const yes = screen.getByTestId("close-confirm-yes") as HTMLButtonElement
		expect(yes.disabled).toBe(true)
		expect(yes.textContent).toContain("请再等 10 秒再关闭")
		fireEvent.click(yes)
		expect(StateServiceClient.setWelcomeViewCompleted).not.toHaveBeenCalled()

		for (let i = 0; i < 10; i++) {
			await act(async () => {
				vi.advanceTimersByTime(1000)
			})
		}
		expect(yes.disabled).toBe(false)
		expect(yes.textContent).toBe("确认关闭引导")

		fireEvent.click(yes)
		await act(async () => {
			await Promise.resolve()
		})
		expect(StateServiceClient.setWelcomeViewCompleted).toHaveBeenCalledWith({ value: true })
	})
})

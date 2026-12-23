import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: ({ children, onClick }: any) => (
		<button onClick={onClick} type="button">
			{children}
		</button>
	),
}))

const navigateToSettings = vi.fn()
const setShowWelcome = vi.fn()
const prefillChatInput = vi.fn()
let mockState: any = { workspaceRoots: [], navigateToSettings, setShowWelcome, prefillChatInput }
vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => mockState,
}))

const { sampleKb } = vi.hoisted(() => ({
	sampleKb: {
		slug: "demo",
		name: "演示知识库",
		dir: "",
		enabled: true,
		broken: false,
		fileCount: 3,
		hasIndex: true,
		createdAt: "",
		updatedAt: "",
		stale: false,
		buildStatus: "ready",
	},
}))

vi.mock("@/services/grpc-client", () => ({
	StateServiceClient: { setWelcomeViewCompleted: vi.fn().mockResolvedValue({}) },
	FileServiceClient: { openWorkspaceFolder: vi.fn().mockResolvedValue({}) },
	UiServiceClient: { getKnowledgeBases: vi.fn().mockResolvedValue({ value: JSON.stringify([sampleKb]) }) },
}))

import { FileServiceClient, StateServiceClient, UiServiceClient } from "@/services/grpc-client"
import GuideSection from "./GuideSection"

describe("GuideSection 设置 → 新手引导", () => {
	afterEach(() => {
		cleanup()
		mockState = { workspaceRoots: [], navigateToSettings, setShowWelcome, prefillChatInput }
		vi.clearAllMocks()
	})

	it("展示工作区状态、专属知识库联动与各类浏览入口", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		expect(screen.getByText(/还没有打开工作区文件夹/)).toBeTruthy()
		expect(await screen.findByText("演示知识库")).toBeTruthy()
		expect(screen.getByText(/已就绪 · 已载入对话 · 3 个分片/)).toBeTruthy()
		expect(screen.getByRole("button", { name: "内置知识条目（8 条）" })).toBeTruthy()
		expect(screen.getByRole("button", { name: "指令手册导读（27 条）" })).toBeTruthy()
		expect(screen.getByRole("button", { name: /插件功能导览（\d+ 条）/ })).toBeTruthy()

		fireEvent.click(screen.getByRole("button", { name: /选择游戏文件夹/ }))
		expect(FileServiceClient.openWorkspaceFolder).toHaveBeenCalledTimes(1)

		fireEvent.click(screen.getByRole("button", { name: "前往专属知识库" }))
		expect(navigateToSettings).toHaveBeenCalledWith("knowledge")
	})

	it("重新打开新手引导会重置 welcomeViewCompleted 并切回引导", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		fireEvent.click(screen.getByRole("button", { name: "重新打开新手引导" }))
		await waitFor(() => expect(StateServiceClient.setWelcomeViewCompleted).toHaveBeenCalledWith({ value: false }))
		expect(setShowWelcome).toHaveBeenCalledWith(true)
	})

	it("可以浏览内置知识条目与手册导读，并可搜索", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		await screen.findByText("演示知识库")

		fireEvent.click(screen.getByRole("button", { name: "内置知识条目（8 条）" }))
		expect(screen.getByText("编码纪律：别把脚本存成乱码")).toBeTruthy()
		expect(screen.getByText("口上结构：名字拼不对就静默不触发")).toBeTruthy()

		fireEvent.click(screen.getByRole("button", { name: "指令手册导读（27 条）" }))
		expect(screen.getByText("ERABASIC 简介")).toBeTruthy()
		const search = screen.getByLabelText("搜索手册导读")
		fireEvent.change(search, { target: { value: "PRINTFORM" } })
		expect(screen.getByText("FORM 语法（格式化字符串）")).toBeTruthy()
		expect(screen.queryByText("ERABASIC 简介")).toBeNull()

		fireEvent.click(screen.getByRole("button", { name: "入门与口上" }))
		fireEvent.click(screen.getByRole("button", { name: "口上入门" }))
		expect(screen.getByText("口上是什么？文件放在哪？")).toBeTruthy()
		fireEvent.click(screen.getByRole("button", { name: "术语表" }))
		expect(screen.getByText("TRYCALLFORM")).toBeTruthy()
	})

	it("插件功能导览逐个说明按钮，可按分组筛选，并带「详细解释」按钮", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		await screen.findByText("演示知识库")

		fireEvent.click(screen.getByRole("button", { name: /插件功能导览/ }))
		expect(screen.getByText("新任务（＋ 图标）")).toBeTruthy()
		expect(screen.getByText("设置（齿轮图标）")).toBeTruthy()

		fireEvent.click(screen.getByRole("button", { name: "输入框周围" }))
		expect(screen.getByText("身份条（身份 · 本体侧 / 口上（剧本）侧 / 权限全开）")).toBeTruthy()
		expect(screen.queryByText("新任务（＋ 图标）")).toBeNull()

		fireEvent.click(screen.getByRole("button", { name: "我还是听不懂，请你详细解释" }))
		expect(prefillChatInput).toHaveBeenCalledTimes(1)
		const prompt = prefillChatInput.mock.calls[0]?.[0] as string
		expect(prompt).toContain("「身份条（身份 · 本体侧 / 口上（剧本）侧 / 权限全开）」")
		expect(prompt).toContain("先不要修改任何文件")
	})

	it("文章、内置知识、指令手册与术语表的词条也都有「详细解释」按钮", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		await screen.findByText("演示知识库")

		// 入门文章：第一张卡片默认展开
		fireEvent.click(screen.getAllByRole("button", { name: "我还是听不懂，请你详细解释" })[0])
		expect(prefillChatInput.mock.calls[0]?.[0]).toContain("「这是什么？能帮你做什么？」")

		// 内置知识
		fireEvent.click(screen.getByRole("button", { name: "内置知识条目（8 条）" }))
		fireEvent.click(screen.getAllByRole("button", { name: "我还是听不懂，请你详细解释" })[0])
		expect(prefillChatInput.mock.calls[1]?.[0]).toContain("（条目 id：")

		// 指令手册：展开第一条再点
		fireEvent.click(screen.getByRole("button", { name: "指令手册导读（27 条）" }))
		fireEvent.click(screen.getByText("ERABASIC 简介"))
		fireEvent.click(screen.getAllByRole("button", { name: "我还是听不懂，请你详细解释" })[0])
		expect(prefillChatInput.mock.calls[2]?.[0]).toContain("「ERABASIC 简介」")

		// 术语表
		fireEvent.click(screen.getByRole("button", { name: "入门与口上" }))
		fireEvent.click(screen.getByRole("button", { name: "术语表" }))
		fireEvent.click(screen.getAllByRole("button", { name: "我还是听不懂，请你详细解释" })[0])
		expect(prefillChatInput.mock.calls[3]?.[0]).toContain("「口上」")
	})

	it("知识库读取失败时给出可读提示，不白屏", async () => {
		vi.mocked(UiServiceClient.getKnowledgeBases).mockRejectedValueOnce(new Error("boom"))
		render(<GuideSection renderSectionHeader={() => null} />)
		expect(await screen.findByText(/读取专属知识库列表失败/)).toBeTruthy()
	})
})

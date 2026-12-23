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
let mockState: any = { workspaceRoots: [], navigateToSettings, setShowWelcome }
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
		mockState = { workspaceRoots: [], navigateToSettings, setShowWelcome }
		vi.clearAllMocks()
	})

	it("展示工作区状态、专属知识库联动与三类浏览入口", async () => {
		render(<GuideSection renderSectionHeader={() => null} />)
		expect(screen.getByText(/还没有打开工作区文件夹/)).toBeTruthy()
		expect(await screen.findByText("演示知识库")).toBeTruthy()
		expect(screen.getByText(/已就绪 · 已载入对话 · 3 个分片/)).toBeTruthy()
		expect(screen.getByRole("button", { name: "内置知识条目（8 条）" })).toBeTruthy()
		expect(screen.getByRole("button", { name: "指令手册导读（27 条）" })).toBeTruthy()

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

	it("知识库读取失败时给出可读提示，不白屏", async () => {
		vi.mocked(UiServiceClient.getKnowledgeBases).mockRejectedValueOnce(new Error("boom"))
		render(<GuideSection renderSectionHeader={() => null} />)
		expect(await screen.findByText(/读取专属知识库列表失败/)).toBeTruthy()
	})
})

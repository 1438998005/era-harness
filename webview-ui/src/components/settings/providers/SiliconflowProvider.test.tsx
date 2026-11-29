// KB 08 #281：硅基流动设置面板的交互测试（脱离 ApiOptions 的巨型依赖）。
// 运行：npm run test:ui
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	handleFieldChange: vi.fn().mockResolvedValue(undefined),
	handleModeFieldsChange: vi.fn().mockResolvedValue(undefined),
	refreshOpenAiModels: vi.fn().mockResolvedValue({ values: [] }),
	openUrl: vi.fn().mockResolvedValue(undefined),
}))

const state = vi.hoisted(() => ({
	apiKey: "",
	apiLine: undefined as string | undefined,
	selectedModelId: "deepseek-ai/DeepSeek-V4.1-Flash",
}))

vi.mock("@/services/grpc-client", () => ({
	ModelsServiceClient: { refreshOpenAiModels: mocks.refreshOpenAiModels },
	UiServiceClient: { openUrl: mocks.openUrl },
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		apiConfiguration: {
			siliconflowApiKey: state.apiKey,
			siliconflowApiLine: state.apiLine,
		},
		planActSeparateModelsSetting: false,
	}),
}))

vi.mock("../utils/useApiConfigurationHandlers", () => ({
	useApiConfigurationHandlers: () => ({
		handleFieldChange: mocks.handleFieldChange,
		handleModeFieldsChange: mocks.handleModeFieldsChange,
	}),
}))

vi.mock("../utils/providerUtils", () => ({
	normalizeApiConfiguration: () => ({
		selectedModelId: state.selectedModelId,
		selectedModelInfo: { contextWindow: 131_072, maxTokens: 65_536 },
	}),
	// 与真实 mergeLiveModelIds 同语义：内置打底 + 在线 id 并入（未知 id 给保守元数据）
	mergeLiveModelIds: (builtin: Record<string, unknown>, live: string[]) => {
		const merged = { ...builtin }
		for (const id of live) {
			if (!(id in merged)) merged[id] = { contextWindow: 131_072, maxTokens: 65_536 }
		}
		return merged
	},
	nextProviderModelIds: vi.fn(() => ({})),
}))

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../common/ApiKeyField", () => ({
	ApiKeyField: ({ providerName, signupUrl }: { providerName: string; signupUrl?: string }) => (
		<div data-provider={providerName} data-signup={signupUrl} data-testid="apikey-field" />
	),
}))

vi.mock("../common/ModelSelector", () => ({
	ModelSelector: ({ models, selectedModelId }: { models: Record<string, unknown>; selectedModelId: string }) => (
		<div data-models={Object.keys(models).length} data-selected={selectedModelId} data-testid="model-selector" />
	),
}))

vi.mock("../common/ModelInfoView", () => ({
	ModelInfoView: () => null,
}))

import { SiliconflowProvider } from "./SiliconflowProvider"

function renderPanel(showModelOptions = true) {
	return render(<SiliconflowProvider currentMode={"act" as never} isPopup={false} showModelOptions={showModelOptions} />)
}

describe("SiliconflowProvider", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		state.apiKey = ""
		state.apiLine = undefined
		state.selectedModelId = "deepseek-ai/DeepSeek-V4.1-Flash"
	})

	it("入口默认国内站：ApiKeyField 的建钥链接是国内站控制台", () => {
		renderPanel()
		const field = screen.getByTestId("apikey-field")
		expect(field.getAttribute("data-signup")).toBe("https://cloud.siliconflow.cn/account/ak")
	})

	it("默认（未选入口）显示邀请区：链接按钮、邀请码明文、白色底板二维码", () => {
		renderPanel()
		expect(screen.getByText("providers.siliconflow.inviteTitle")).toBeTruthy()
		expect(screen.getByText("providers.siliconflow.inviteLinkButton")).toBeTruthy()
		expect(screen.getByText(/WhUsC4yx/)).toBeTruthy()
		const qr = screen.getByRole("img")
		expect(qr.getAttribute("src")?.startsWith("data:image/png;base64,")).toBe(true)
		expect(qr.getAttribute("width")).toBe("110")
		expect(qr.getAttribute("style")).toContain("rgb(255, 255, 255)")
	})

	it("入口切到国际站后邀请区不渲染（推荐官活动是国内站专属）", () => {
		state.apiLine = "intl"
		renderPanel()
		expect(screen.queryByText("providers.siliconflow.inviteTitle")).toBeNull()
		expect(screen.queryByRole("img")).toBeNull()
	})

	it("点邀请链接按钮：openUrl 收到的正是用户的邀请链接", async () => {
		renderPanel()
		fireEvent.click(screen.getByText("providers.siliconflow.inviteLinkButton"))
		await waitFor(() => expect(mocks.openUrl).toHaveBeenCalledTimes(1))
		expect(mocks.openUrl).toHaveBeenCalledWith({ value: "https://cloud.siliconflow.cn/i/WhUsC4yx" })
	})

	it("点二维码在 110 / 220 两档间切换", () => {
		renderPanel()
		const qr = screen.getByRole("img")
		expect(qr.getAttribute("width")).toBe("110")
		fireEvent.click(qr)
		expect(screen.getByRole("img").getAttribute("width")).toBe("220")
		fireEvent.click(screen.getByRole("img"))
		expect(screen.getByRole("img").getAttribute("width")).toBe("110")
	})

	it("入口下拉变化写入 siliconflowApiLine", () => {
		const view = renderPanel()
		const select = view.container.querySelector("select") as HTMLSelectElement
		expect(select).toBeTruthy()
		expect(select.value).toBe("china")
		fireEvent.change(select, { target: { value: "intl" } })
		expect(mocks.handleFieldChange).toHaveBeenCalledWith("siliconflowApiLine", "intl")
	})

	it("填了密钥自动同步：请求基址跟随入口；同步结果条数进文案", async () => {
		state.apiKey = "sk-test"
		mocks.refreshOpenAiModels.mockResolvedValue({ values: ["deepseek-ai/DeepSeek-V4.1-Flash"] })
		renderPanel()
		await waitFor(() => expect(mocks.refreshOpenAiModels).toHaveBeenCalledTimes(1))
		expect(mocks.refreshOpenAiModels.mock.calls[0][0]).toMatchObject({
			baseUrl: "https://api.siliconflow.cn/v1",
			apiKey: "sk-test",
			// 08 #282：同步必须带 sub_type=chat，否则嵌入/生图等非对话模型混进下拉
			subType: "chat",
		})
		await waitFor(() => expect(screen.getByText("providers.siliconflow.syncOk")).toBeTruthy())
	})

	it("无密钥时刷新按钮禁用；在线同步回来的未知 id 提示不估费", async () => {
		const first = renderPanel(true)
		expect((screen.getByText("providers.siliconflow.refresh") as HTMLButtonElement).disabled).toBe(true)
		first.unmount()

		state.apiKey = "sk-test"
		state.selectedModelId = "vendor/brand-new"
		mocks.refreshOpenAiModels.mockResolvedValue({ values: ["vendor/brand-new"] })
		renderPanel(true)
		await waitFor(() => expect(screen.getByText("providers.siliconflow.unknownModel")).toBeTruthy())
	})
})

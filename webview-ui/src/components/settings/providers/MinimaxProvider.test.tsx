// KB 08 #288：MiniMax 设置面板的交互测试（脱离 ApiOptions 的巨型依赖）。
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
	selectedModelId: "MiniMax-M3.1-Flash",
}))

vi.mock("@/services/grpc-client", () => ({
	ModelsServiceClient: { refreshOpenAiModels: mocks.refreshOpenAiModels },
	UiServiceClient: { openUrl: mocks.openUrl },
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		apiConfiguration: {
			minimaxApiKey: state.apiKey,
			minimaxApiLine: state.apiLine,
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
		selectedModelInfo: { contextWindow: 1_000_000, maxTokens: 131_072, supportsReasoning: true },
	}),
	// 与真实 mergeLiveModelIds 同语义：内置打底 + 在线 id 并入（未知 id 给保守元数据）
	mergeLiveModelIds: (builtin: Record<string, unknown>, live: string[]) => {
		const merged = { ...builtin }
		for (const id of live) {
			if (!(id in merged)) merged[id] = { contextWindow: 1_000_000, maxTokens: 131_072 }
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

vi.mock("../ReasoningEffortSelector", () => ({
	default: ({
		provider,
		allowedEfforts,
		defaultEffort,
	}: {
		provider?: string
		allowedEfforts: string[]
		defaultEffort: string
	}) => (
		<div
			data-allowed-efforts={allowedEfforts.join(",")}
			data-default-effort={defaultEffort}
			data-provider={provider}
			data-testid="effort-selector"
		/>
	),
}))

import { MinimaxProvider } from "./MinimaxProvider"

function renderPanel(showModelOptions = true) {
	return render(<MinimaxProvider currentMode={"act" as never} isPopup={false} showModelOptions={showModelOptions} />)
}

describe("MinimaxProvider", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		state.apiKey = ""
		state.apiLine = undefined
		state.selectedModelId = "MiniMax-M3.1-Flash"
	})

	it("入口默认国内站：ApiKeyField 的建钥链接是国内站控制台", () => {
		renderPanel()
		const field = screen.getByTestId("apikey-field")
		expect(field.getAttribute("data-signup")).toBe("https://platform.minimax.cn")
	})

	it("入口切到国际站后建钥链接随入口切换（两站独立建钥）", () => {
		state.apiLine = "intl"
		renderPanel()
		expect(screen.getByTestId("apikey-field").getAttribute("data-signup")).toBe("https://platform.minimax.io")
	})

	it("入口下拉变化写入 minimaxApiLine", () => {
		const view = renderPanel()
		const select = view.container.querySelector("select") as HTMLSelectElement
		expect(select).toBeTruthy()
		expect(select.value).toBe("china")
		fireEvent.change(select, { target: { value: "intl" } })
		expect(mocks.handleFieldChange).toHaveBeenCalledWith("minimaxApiLine", "intl")
	})

	it("填了密钥自动同步：请求基址跟随入口；同步结果条数进文案", async () => {
		state.apiKey = "sk-test"
		mocks.refreshOpenAiModels.mockResolvedValue({ values: ["MiniMax-M4"] })
		renderPanel()
		await waitFor(() => expect(mocks.refreshOpenAiModels).toHaveBeenCalledTimes(1))
		expect(mocks.refreshOpenAiModels.mock.calls[0][0]).toMatchObject({
			baseUrl: "https://api.minimax.cn/v1",
			apiKey: "sk-test",
		})
		await waitFor(() => expect(screen.getByText("providers.minimax.syncOk")).toBeTruthy())
	})

	it("无密钥时刷新按钮禁用；在线同步回来的未知 id 提示不估费", async () => {
		const first = renderPanel(true)
		expect((screen.getByText("providers.minimax.refresh") as HTMLButtonElement).disabled).toBe(true)
		first.unmount()

		state.apiKey = "sk-test"
		state.selectedModelId = "vendor/brand-new"
		mocks.refreshOpenAiModels.mockResolvedValue({ values: ["vendor/brand-new"] })
		renderPanel(true)
		await waitFor(() => expect(screen.getByText("providers.minimax.unknownModel")).toBeTruthy())
	})

	it("思考强度控件跟随 supportsReasoning 且 provider=minimax（写各家自己的槽）", () => {
		renderPanel()
		expect(screen.getByTestId("effort-selector").getAttribute("data-provider")).toBe("minimax")
	})

	it("思考档清单与默认档：low–xhigh 四档、默认 xhigh（KB 08 #288）", () => {
		renderPanel()
		const selector = screen.getByTestId("effort-selector")
		expect(selector.getAttribute("data-allowed-efforts")).toBe("low,medium,high,xhigh")
		expect(selector.getAttribute("data-default-effort")).toBe("xhigh")
	})
})

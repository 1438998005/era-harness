import PROVIDERS from "@shared/providers/providers.json"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

// P2-3 回归（2026-11-04 审查）：快速切换菜单是硬编码条目（KB 18 §18.11 同款坑），
// 设置页加了 Kimi 但菜单没加 → 用户切走后切不回来、当前是 Kimi 时也没有选中态。

const mocks = vi.hoisted(() => ({
	handleModeFieldsChange: vi.fn().mockResolvedValue(undefined),
	navigateToSettingsModelPicker: vi.fn(),
}))

// 当前模型 id 可按用例覆盖（默认 deepseek-v4-pro，与既有用例口径一致）
const state = vi.hoisted(() => ({ currentModelId: "deepseek-v4-pro" }))

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

vi.mock("@/components/ui/popover", () => ({
	Popover: ({ children }: any) => <div>{children}</div>,
	PopoverTrigger: ({ children }: any) => <>{children}</>,
	PopoverContent: ({ children }: any) => <div>{children}</div>,
}))

vi.mock("@/components/settings/utils/providerUtils", () => ({
	normalizeApiConfiguration: () => ({ selectedProvider: "deepseek", selectedModelInfo: {} }),
}))

vi.mock("@/components/settings/utils/useApiConfigurationHandlers", () => ({
	useApiConfigurationHandlers: () => ({ handleModeFieldsChange: mocks.handleModeFieldsChange }),
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		apiConfiguration: {
			actModeApiProvider: "deepseek",
			planModeApiProvider: "deepseek",
			actModeApiModelId: state.currentModelId,
			planModeApiModelId: state.currentModelId,
		},
		navigateToSettingsModelPicker: mocks.navigateToSettingsModelPicker,
	}),
}))

import { ModelQuickSwitchMenu } from "./ModelQuickSwitchMenu"

/** 按 data-provider 把价格断言限定在该来源自己的行内，避免两家同价（如 DeepSeek 峰价 = 硅基流动默认价）时撞车 */
const providerRow = (provider: string) => {
	const row = document.querySelector(`[data-provider="${provider}"]`)
	if (!row) {
		throw new Error(`未找到模型来源条目：${provider}`)
	}
	return within(row as HTMLElement)
}

describe("ModelQuickSwitchMenu 含 Kimi 条目", () => {
	afterEach(() => {
		cleanup()
		vi.clearAllMocks()
		state.currentModelId = "deepseek-v4-pro"
	})

	it("菜单里能看到「Kimi (Moonshot)」及其默认档价格", () => {
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		expect(screen.getByText("Kimi (Moonshot)")).toBeTruthy()
		expect(providerRow("moonshot").getByText(/输入 ¥1\.3–13 \/ 输出 ¥68/)).toBeTruthy()
	})

	it("结构性防同类：菜单条目与 providers.json 一一对应（新增 provider 忘了加菜单会红）", () => {
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		const rendered = Array.from(document.querySelectorAll("[data-provider]"))
			.map((el) => el.getAttribute("data-provider"))
			.sort()
		const expected = PROVIDERS.list.map((entry) => entry.value).sort()
		expect(rendered).toEqual(expected)
	})

	it("点 Kimi 条目走同一份归属判据，写入 moonshot + 默认档 id", async () => {
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		fireEvent.click(screen.getByText("Kimi (Moonshot)"))
		await waitFor(() => expect(mocks.handleModeFieldsChange).toHaveBeenCalledTimes(1))
		const [, values] = mocks.handleModeFieldsChange.mock.calls[0]
		expect(values.provider).toBe("moonshot")
		expect(values.modelId).toBe("kimi-k3.1-pro")
	})

	it("点硅基流动条目写入 siliconflow + 默认档 DeepSeek-V4.1-Flash，价格行按标准价（KB 08 #281）", async () => {
		// kimi-k3 属于 moonshot 清单且不在硅基流动清单里 → 触发归属纠正落默认档
		state.currentModelId = "kimi-k3"
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		expect(screen.getByText("硅基流动")).toBeTruthy()
		// 默认档标准价：输入命中 0.04 / 未命中 2 / 输出 8（谷段半价不进代码）
		expect(providerRow("siliconflow").getByText("输入 ¥0.04–2 / 输出 ¥8")).toBeTruthy()
		fireEvent.click(screen.getByText("硅基流动"))
		await waitFor(() => expect(mocks.handleModeFieldsChange).toHaveBeenCalledTimes(1))
		const [, values] = mocks.handleModeFieldsChange.mock.calls[0]
		expect(values.provider).toBe("siliconflow")
		expect(values.modelId).toBe("deepseek-ai/DeepSeek-V4.1-Flash")
	})

	it("点腾讯云 TokenHub 条目写入 tencent-tokenhub + 默认档 hy3，价格行按闲时价（峰谷在设置页交代，#277）", async () => {
		// deepseek-flash 属于 deepseek 清单且不在 TokenHub 在售 16 款里 → 触发归属纠正落默认档
		state.currentModelId = "deepseek-flash"
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		expect(screen.getByText("腾讯云 TokenHub")).toBeTruthy()
		// hy3（默认档）闲时价：输入命中 0.25 / 未命中 1 / 输出 4
		expect(providerRow("tencent-tokenhub").getByText("输入 ¥0.25–1 / 输出 ¥4")).toBeTruthy()
		fireEvent.click(screen.getByText("腾讯云 TokenHub"))
		await waitFor(() => expect(mocks.handleModeFieldsChange).toHaveBeenCalledTimes(1))
		const [, values] = mocks.handleModeFieldsChange.mock.calls[0]
		expect(values.provider).toBe("tencent-tokenhub")
		expect(values.modelId).toBe("hy3")
	})

	it("点 MiniMax 条目写入 minimax + 默认档 MiniMax-M3.1-Flash，价格行按国内人民币价（KB 08 #288）", async () => {
		// deepseek-v4-pro 属于 deepseek 清单且不在 MiniMax 清单里 → 触发归属纠正落默认档
		state.currentModelId = "deepseek-v4-pro"
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		expect(screen.getByText("MiniMax")).toBeTruthy()
		// 默认档标准价：输入命中 0.1 / 未命中 1 / 输出 4（国内人民币静态价）
		expect(providerRow("minimax").getByText("输入 ¥0.1–1 / 输出 ¥4")).toBeTruthy()
		fireEvent.click(screen.getByText("MiniMax"))
		await waitFor(() => expect(mocks.handleModeFieldsChange).toHaveBeenCalledTimes(1))
		const [, values] = mocks.handleModeFieldsChange.mock.calls[0]
		expect(values.provider).toBe("minimax")
		expect(values.modelId).toBe("MiniMax-M3.1-Flash")
	})

	it("deepseek-v4-pro 两家都在售：切到 TokenHub 保留该 id（归属判据「已知 id 保留」面，#277）", async () => {
		// 默认 state.currentModelId = "deepseek-v4-pro"：该 id 同时在 deepseek 与 TokenHub 清单里
		render(<ModelQuickSwitchMenu mode={"act" as never} trigger={<button type="button">model</button>} />)
		fireEvent.click(screen.getByText("腾讯云 TokenHub"))
		await waitFor(() => expect(mocks.handleModeFieldsChange).toHaveBeenCalledTimes(1))
		const [, values] = mocks.handleModeFieldsChange.mock.calls[0]
		expect(values.provider).toBe("tencent-tokenhub")
		expect(values.modelId).toBe("deepseek-v4-pro")
	})
})

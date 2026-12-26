import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { MarisaEmblem, ReimuEmblem } from "@/assets/TouhouMotifs"
import HomeHeader from "@/components/welcome/HomeHeader"
import { applyEraSkinPreset } from "@/utils/eraSkin"
import EraBrandBar from "./EraBrandBar"
import SkinPresetMenu from "./SkinPresetMenu"

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({ environment: "production" }),
}))

describe("东方皮肤联动组件", () => {
	beforeEach(() => {
		window.localStorage.clear()
		document.documentElement.removeAttribute("data-era-skin")
		document.body.removeAttribute("data-era-skin")
		applyEraSkinPreset("reimu-night")
	})

	afterEach(() => {
		cleanup()
	})

	it("外部 applyEraSkinPreset 切换时，首页副标题、品牌栏角色标签与换肤菜单同步更新", () => {
		const { container } = render(
			<div>
				<EraBrandBar />
				<HomeHeader />
			</div>,
		)
		const trigger = container.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement
		expect(screen.getByText("homeHeader.subtitleReimu")).toBeTruthy()
		expect(screen.getByText("skinPreset.charReimu")).toBeTruthy()
		expect(trigger.textContent).toContain("skinPreset.reimu-night")

		act(() => applyEraSkinPreset("marisa-night"))
		expect(screen.getByText("homeHeader.subtitleMarisa")).toBeTruthy()
		expect(screen.getByText("skinPreset.charMarisa")).toBeTruthy()
		expect(trigger.textContent).toContain("skinPreset.marisa-night")

		act(() => applyEraSkinPreset("vscode"))
		expect(screen.getByText("homeHeader.subtitleVscode")).toBeTruthy()
		expect(screen.getByText("skinPreset.charVscode")).toBeTruthy()
		expect(trigger.textContent).toContain("skinPreset.vscode")
		// vscode 模式也保留阴阳玉品牌图形，不渲染空心占位圆
		expect(screen.getByTestId("era-brand-bar").querySelector("svg")).toBeTruthy()
	})

	it("菜单点选与 Escape 交互正常，并同步写入 html/body 属性", () => {
		const { container } = render(<SkinPresetMenu />)
		const trigger = container.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement
		expect(screen.queryByRole("menu")).toBeNull()

		fireEvent.click(trigger)
		expect(screen.getByRole("menu")).toBeTruthy()
		fireEvent.click(screen.getByRole("menuitemradio", { name: /skinPreset\.reimu-day/ }))
		expect(screen.queryByRole("menu")).toBeNull()
		expect(document.documentElement.getAttribute("data-era-skin")).toBe("reimu-day")
		expect(document.body.getAttribute("data-era-skin")).toBe("reimu-day")

		fireEvent.click(trigger)
		expect(screen.getByRole("menu")).toBeTruthy()
		fireEvent.keyDown(document, { key: "Escape" })
		expect(screen.queryByRole("menu")).toBeNull()
	})
})

describe("纹章 SVG 多实例 id 隔离", () => {
	it("同时挂载多个灵梦/魔理沙纹章时渐变 id 不重复且引用可解析", () => {
		const { container } = render(
			<div>
				<ReimuEmblem />
				<ReimuEmblem />
				<MarisaEmblem />
				<MarisaEmblem />
			</div>,
		)
		const gradientIds = Array.from(container.querySelectorAll("linearGradient")).map((el) => el.id)
		expect(gradientIds.length).toBe(6)
		expect(new Set(gradientIds).size).toBe(6)
		const idSet = new Set(gradientIds)
		const refs = Array.from(container.querySelectorAll("svg [fill]"))
			.map((el) => el.getAttribute("fill") || "")
			.filter((fill) => fill.startsWith("url(#"))
		expect(refs.length).toBeGreaterThanOrEqual(8)
		for (const ref of refs) {
			const match = ref.match(/^url\(#(.+)\)$/)
			expect(match && idSet.has(match[1])).toBe(true)
		}
	})
})

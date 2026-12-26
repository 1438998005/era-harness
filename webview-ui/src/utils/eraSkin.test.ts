import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { applyEraSkinPreset, ERA_SKIN_CHANGED_EVENT, getEraSkinPreset, initEraSkinPreset, isEraSkinPreset } from "./eraSkin"

describe("eraSkin 侧栏皮肤偏好", () => {
	beforeEach(() => {
		window.localStorage.clear()
		document.documentElement.removeAttribute("data-era-skin")
		document.body.removeAttribute("data-era-skin")
	})

	it("默认博丽朱夜，且同时写到 documentElement 与 body（保证 :root 的 --color-* 链同步换色）", () => {
		expect(getEraSkinPreset()).toBe("reimu-night")
		initEraSkinPreset()
		expect(document.documentElement.getAttribute("data-era-skin")).toBe("reimu-night")
		expect(document.body.getAttribute("data-era-skin")).toBe("reimu-night")
	})

	it("切换博丽本殿白/魔理沙星夜持久化，切回跟随编辑器移除两处属性", () => {
		applyEraSkinPreset("reimu-day")
		expect(document.documentElement.getAttribute("data-era-skin")).toBe("reimu-day")
		expect(window.localStorage.getItem("era.skinPreset.v2")).toBe("reimu-day")
		expect(getEraSkinPreset()).toBe("reimu-day")

		applyEraSkinPreset("marisa-night")
		expect(document.documentElement.getAttribute("data-era-skin")).toBe("marisa-night")
		expect(document.body.getAttribute("data-era-skin")).toBe("marisa-night")

		applyEraSkinPreset("vscode")
		expect(document.documentElement.hasAttribute("data-era-skin")).toBe(false)
		expect(document.body.hasAttribute("data-era-skin")).toBe(false)
		expect(getEraSkinPreset()).toBe("vscode")
	})

	it("旧版存储键与非法脏数据不影响 v2 默认博丽朱夜", () => {
		expect(isEraSkinPreset("washi")).toBe(false)
		expect(isEraSkinPreset("indigo")).toBe(false)
		window.localStorage.setItem("era.skinPreset", "vscode")
		window.localStorage.setItem("era.skinPreset.v2", "neon")
		expect(getEraSkinPreset()).toBe("reimu-night")
	})

	it("派发 era:skin-changed 事件携带目标皮肤，非法入参回退默认朱夜", () => {
		const listener = vi.fn()
		window.addEventListener(ERA_SKIN_CHANGED_EVENT, listener)
		try {
			applyEraSkinPreset("marisa-night")
			expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ detail: "marisa-night" }))

			applyEraSkinPreset("neon" as never)
			expect(getEraSkinPreset()).toBe("reimu-night")
			expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ detail: "reimu-night" }))
		} finally {
			window.removeEventListener(ERA_SKIN_CHANGED_EVENT, listener)
		}
	})

	it("eraSkin.css 三套皮肤都显式覆盖 shadcn 的 --muted-foreground 与品牌标签前景色，避免深底灰字与黑三角隐形", () => {
		const fromWebviewCwd = resolve(process.cwd(), "src/eraSkin.css")
		const cssPath = existsSync(fromWebviewCwd) ? fromWebviewCwd : resolve(process.cwd(), "webview-ui/src/eraSkin.css")
		const css = readFileSync(cssPath, "utf8")
		for (const preset of ["reimu-night", "reimu-day", "marisa-night"]) {
			// 选择器排版与色值大小写会被 pre-commit 的 biome 改写，这里只按属性定位、按数值判断
			const marker = `[data-era-skin="${preset}"]`
			const markerIdx = css.indexOf(marker)
			expect(markerIdx, `missing block for ${preset}`).toBeGreaterThan(-1)
			const openIdx = css.indexOf("{", markerIdx)
			const block = css.slice(openIdx, css.indexOf("}", openIdx))
			expect(block).toMatch(/--muted-foreground:\s*#[0-9a-f]{6}/i)
			expect(block).toMatch(/--era-tag-fg:\s*#[0-9a-f]{6}/i)
			// --accent 必须是浅色调（供 bg-accent/10 悬浮与 ExpandHandle 黑三角胶囊），不能是深色表面
			const accentMatch = block.match(/--accent:\s*#([0-9a-f]{6})/i)
			expect(accentMatch?.[1]).toBeTruthy()
			const [r, g, b] = [0, 2, 4].map((i) => parseInt(accentMatch?.[1]?.slice(i, i + 2) ?? "00", 16) / 255)
			const luminance = [r, g, b]
				.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
				.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
			expect(luminance, `${preset} 的 --accent 过暗`).toBeGreaterThan(0.5)
		}
	})
})

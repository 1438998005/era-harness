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
			// --accent 是悬浮/描边强调色，必须是 6 位色值
			expect(block).toMatch(/--accent:\s*#[0-9a-f]{6}/i)
			// ExpandHandle 的胶囊底色（内嵌纯黑三角）必须是浅色调，不能是深色表面
			const expandMatch = block.match(/--era-expand-bg:\s*#([0-9a-f]{6})/i)
			expect(expandMatch?.[1], `${preset} 缺少 --era-expand-bg`).toBeTruthy()
			expect(luminanceOfHex(expandMatch?.[1] ?? "000000"), `${preset} 的 --era-expand-bg 过暗`).toBeGreaterThan(0.5)
		}
	})

	it("eraSkin.css 覆盖下拉/提示/状态/校验等语义变量，且关键前景背景组合对比度 ≥ 4.5（三套皮肤）", () => {
		const fromWebviewCwd = resolve(process.cwd(), "src/eraSkin.css")
		const cssPath = existsSync(fromWebviewCwd) ? fromWebviewCwd : resolve(process.cwd(), "webview-ui/src/eraSkin.css")
		const css = readFileSync(cssPath, "utf8")
		const shared = parseCssBlock(css, ":root[data-era-skin],")
		// 共享派生块必须把 shadcn popover 变量指向皮肤菜单色，避免浅色 oklch 黑字叠深色菜单
		expect(shared["--popover-foreground"]).toMatch(/var\(--vscode-menu-foreground\)/)
		expect(shared["--vscode-dropdown-background"]).toMatch(/var\(--vscode-menu-background\)/)
		expect(shared["--vscode-quickInputList-focusForeground"]).toMatch(/var\(--vscode-list-activeSelectionForeground\)/)

		for (const preset of ["reimu-night", "reimu-day", "marisa-night"]) {
			const skin = { ...shared, ...parseCssBlock(css, `:root[data-era-skin="${preset}"]`) }
			for (const token of [
				"--vscode-errorForeground",
				"--vscode-editorWarning-foreground",
				"--vscode-charts-green",
				"--vscode-charts-yellow",
				"--vscode-inputValidation-errorBackground",
				"--vscode-inputValidation-warningBackground",
				"--vscode-banner-background",
			]) {
				expect(skin[token], `${preset} 缺少 ${token}`).toMatch(/^#[0-9a-f]{6}$/i)
			}
			const pairs: Array<[string, string, string]> = [
				["菜单前景/菜单底", "--vscode-menu-foreground", "--vscode-menu-background"],
				["选中项前景/悬浮底", "--vscode-foreground", "--vscode-list-hoverBackground"],
				["错误文字/侧栏底", "--vscode-errorForeground", "--vscode-sideBar-background"],
				["警告文字/侧栏底", "--vscode-editorWarning-foreground", "--vscode-sideBar-background"],
				["链接/侧栏底", "--vscode-textLink-foreground", "--vscode-sideBar-background"],
				["按钮前景/按钮底", "--vscode-button-foreground", "--vscode-button-background"],
				["危险徽标文字/错误底", "--vscode-sideBar-background", "--vscode-errorForeground"],
				["成功徽标文字/成功底", "--vscode-sideBar-background", "--vscode-charts-green"],
				["警告徽标文字/警告底", "--vscode-sideBar-background", "--vscode-charts-yellow"],
				["校验错误文字/错误底", "--vscode-inputValidation-errorForeground", "--vscode-inputValidation-errorBackground"],
				[
					"校验警告文字/警告底",
					"--vscode-inputValidation-warningForeground",
					"--vscode-inputValidation-warningBackground",
				],
				["横幅前景/横幅底", "--vscode-banner-foreground", "--vscode-banner-background"],
				["行内代码前景/代码底", "--vscode-textPreformat-foreground", "--vscode-textCodeBlock-background"],
			]
			for (const [name, fg, bg] of pairs) {
				const fgHex = resolveCssColor(skin, fg)
				const bgHex = resolveCssColor(skin, bg)
				expect(fgHex, `${preset} ${name} 前景无法解析`).toMatch(/^#[0-9a-f]{6}$/i)
				expect(bgHex, `${preset} ${name} 背景无法解析`).toMatch(/^#[0-9a-f]{6}$/i)
				const ratio = contrastRatio(luminanceOfHex(fgHex.slice(1)), luminanceOfHex(bgHex.slice(1)))
				expect(ratio, `${preset} ${name} 对比度不足 (${ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5)
			}
		}
	})

	it("下拉选中项/浮层/折叠把手不再使用不可见的错误 token（源码守卫）", () => {
		const read = (rel: string) => {
			const a = resolve(process.cwd(), rel)
			const b = resolve(process.cwd(), "webview-ui", rel)
			return readFileSync(existsSync(a) ? a : b, "utf8")
		}
		const selectSrc = read("src/components/ui/select.tsx")
		expect(selectSrc).not.toContain("focus:text-input ")
		expect(selectSrc).toContain("focus:text-foreground")
		expect(read("src/components/ui/popover.tsx")).toContain("text-menu-foreground")
		expect(read("src/components/ui/popover.tsx")).not.toContain("text-popover-foreground")
		const expandSrc = read("src/components/chat/ExpandHandle.tsx")
		expect(expandSrc).toContain("bg-(--era-expand-bg)")
		expect(expandSrc).not.toContain("bg-description")
	})
})

function luminanceOfHex(hex: string): number {
	const channels = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
	return channels
		.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
}

function contrastRatio(a: number, b: number): number {
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function parseCssBlock(css: string, selector: string): Record<string, string> {
	const idx = css.indexOf(selector)
	if (idx < 0) {
		return {}
	}
	const open = css.indexOf("{", idx)
	const close = css.indexOf("}", open)
	const body = css.slice(open + 1, close)
	const vars: Record<string, string> = {}
	for (const match of body.matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)) {
		vars[match[1]] = match[2].trim()
	}
	return vars
}

function resolveCssColor(vars: Record<string, string>, name: string, depth = 0): string {
	const raw = vars[name]?.trim() ?? ""
	const ref = /^var\((--[a-z0-9-]+)\)$/i.exec(raw)
	if (ref && depth < 6 && vars[ref[1]]) {
		return resolveCssColor(vars, ref[1], depth + 1)
	}
	return raw
}

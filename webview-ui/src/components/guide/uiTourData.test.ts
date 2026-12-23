import { describe, expect, it } from "vitest"
import { GUIDE_UI_TOUR } from "./uiTourData"

describe("GUIDE_UI_TOUR 插件功能导览数据", () => {
	it("条目 id 唯一，必填字段非空", () => {
		const ids = GUIDE_UI_TOUR.map((item) => item.id)
		expect(new Set(ids).size).toBe(ids.length)
		for (const item of GUIDE_UI_TOUR) {
			expect(item.title.trim().length).toBeGreaterThan(0)
			expect(item.where.trim().length).toBeGreaterThan(0)
			expect(item.effect.trim().length).toBeGreaterThan(0)
		}
	})

	it("覆盖新手最常问的几组入口：右上角、输入框、对话按钮、设置页", () => {
		const groups = new Set(GUIDE_UI_TOUR.map((item) => item.group))
		expect(groups.has("侧栏右上角")).toBe(true)
		expect(groups.has("输入框周围")).toBe(true)
		expect(groups.has("对话里的按钮")).toBe(true)
		expect(groups.has("设置页各标签")).toBe(true)
		expect(GUIDE_UI_TOUR.some((item) => item.id === "nav-settings")).toBe(true)
		expect(GUIDE_UI_TOUR.some((item) => item.id === "input-identity-bar")).toBe(true)
	})
})

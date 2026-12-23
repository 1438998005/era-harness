import { describe, expect, it } from "vitest"
import { hasOpenWorkspace, workspaceRootLabel } from "./workspaceGate"

describe("workspaceGate", () => {
	it("空数组 / undefined / 空路径都算没有工作区", () => {
		expect(hasOpenWorkspace(undefined)).toBe(false)
		expect(hasOpenWorkspace(null)).toBe(false)
		expect(hasOpenWorkspace([])).toBe(false)
		expect(hasOpenWorkspace([{ path: "" }])).toBe(false)
	})

	it("有任意一个带路径的根就算有工作区", () => {
		expect(hasOpenWorkspace([{ path: "C:/games/eratw" }])).toBe(true)
	})

	it("显示名优先用 name，否则取路径最后一段", () => {
		expect(workspaceRootLabel({ name: "eratw", path: "C:/games/eratw" })).toBe("eratw")
		expect(workspaceRootLabel({ path: "C:/games/eratw" })).toBe("eratw")
		expect(workspaceRootLabel({ path: "C:\\games\\eratw" })).toBe("eratw")
	})
})

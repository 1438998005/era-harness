import { describe, expect, it } from "vitest"
import { buildExplainPrompt } from "./explainPrompt"

describe("buildExplainPrompt 详细解释预填文本", () => {
	it("把词条标题与出处类型带进预填文本，并要求不改文件", () => {
		const article = buildExplainPrompt({ kind: "article", title: "三个身份怎么选", id: "identity" })
		expect(article).toContain("「三个身份怎么选」")
		expect(article).toContain("新手引导里的文章")
		expect(article).toContain("先不要修改任何文件")

		const knowledge = buildExplainPrompt({
			kind: "knowledge",
			title: "编码纪律：别把脚本存成乱码",
			id: "interpreter-encoding-discipline",
		})
		expect(knowledge).toContain("「编码纪律：别把脚本存成乱码」")
		expect(knowledge).toContain("interpreter-encoding-discipline")

		const manual = buildExplainPrompt({ kind: "manual", title: "FORM 语法（格式化字符串）", id: "tutorial/basic-output" })
		expect(manual).toContain("「FORM 语法（格式化字符串）」")
		expect(manual).toContain("tutorial/basic-output")

		const glossary = buildExplainPrompt({ kind: "glossary", title: "TRYCALLFORM" })
		expect(glossary).toContain("「TRYCALLFORM」")
		expect(glossary).toContain("术语表")

		const feature = buildExplainPrompt({ kind: "feature", title: "身份条", where: "聊天输入框上方" })
		expect(feature).toContain("「身份条」")
		expect(feature).toContain("（在聊天输入框上方）")
	})

	it("功能导览条目没有位置信息时也不出现空括号", () => {
		const prompt = buildExplainPrompt({ kind: "feature", title: "设置" })
		expect(prompt).not.toContain("（）")
		expect(prompt).toContain("「设置」")
	})
})

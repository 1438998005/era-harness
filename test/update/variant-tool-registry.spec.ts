/**
 * KB 08 #308 / C2：12 个 prompt 变体的工具清单完整性。
 *
 * 旧门禁只查「config.ts 里出现过 `ClineDefaultTool.SETTING_HELP` 这个字面量」：
 * 注释里提一句就绿，基座 7 个工具漏登记完全测不到。这里独立解析每个变体的
 * `.tools(...)` 组装结果（含 `...SHARED_TOOLS` 展开），判据是**组装后的有序清单**。
 *
 * 与 `npm run gate` 的「工具登记完整性」同判据、两处实现：gate 跑在提交前，
 * 这个 spec 跑在测试里；任意一处改坏，另一处会红。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { SHARED_TOOLS, TOOL_VARIANCE } from "../../src/core/prompts/system-prompt/variants/shared-tools"
import { ClineDefaultTool } from "../../src/shared/tools"

const VARIANTS_DIR = path.join(process.cwd(), "src/core/prompts/system-prompt/variants")

function variantNames(): string[] {
	return fs
		.readdirSync(VARIANTS_DIR, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort()
}

/** 解析某个变体 config.ts 里 `.tools(...)` 的组装结果（只认 ClineDefaultTool.X 与 ...SHARED_TOOLS） */
function assembledTools(variant: string): string[] {
	const code = fs.readFileSync(path.join(VARIANTS_DIR, variant, "config.ts"), "utf8")
	const start = code.indexOf(".tools(")
	const end = code.indexOf("\n\t)", start)
	assert.ok(start >= 0 && end > start, `variants/${variant}/config.ts 找不到 .tools(...) 清单`)

	const names: string[] = []
	for (const rawLine of code.slice(start, end).split(/\r?\n/)) {
		const line = rawLine.replace(/\/\/.*$/, "").trim()
		if (!line) continue
		if (line.includes("...SHARED_TOOLS")) {
			names.push(...SHARED_TOOLS)
			continue
		}
		const matched = line.match(/ClineDefaultTool\.(\w+)/)
		if (matched) {
			// 文本里写的是枚举**键名**（BASH），运行时值是命令名（execute_command）；统一成值再比
			const value = (ClineDefaultTool as unknown as Record<string, string>)[matched[1]]
			assert.ok(value, `未知的工具枚举键 ${matched[1]}（拼错或已删除）`)
			names.push(value)
		}
	}
	return names
}

test("① 基座常量本身：7 个工具、无重复、顺序稳定", () => {
	assert.equal(SHARED_TOOLS.length, 7)
	assert.equal(new Set(SHARED_TOOLS).size, SHARED_TOOLS.length)
	assert.deepEqual(
		[...SHARED_TOOLS],
		[
			ClineDefaultTool.BASH,
			ClineDefaultTool.FILE_READ,
			ClineDefaultTool.FILE_NEW,
			ClineDefaultTool.FILE_EDIT,
			ClineDefaultTool.SEARCH,
			ClineDefaultTool.LIST_FILES,
			ClineDefaultTool.LIST_CODE_DEF,
		],
		"顺序即提示词出现顺序，重排会改掉所有变体的 prompt 文本",
	)
})

test("② 12 个变体都覆盖基座工具（有意缺省必须在 TOOL_VARIANCE 里登记）", () => {
	const variants = variantNames()
	assert.ok(variants.length >= 12, `变体数异常（${variants.length}）`)

	for (const variant of variants) {
		const tools = assembledTools(variant)
		assert.ok(tools.length > 0, `variants/${variant} 解析出的工具清单为空`)
		const declaredMissing = TOOL_VARIANCE[variant]?.missing ?? []
		const missing = SHARED_TOOLS.filter((tool) => !tools.includes(tool) && !declaredMissing.includes(tool))
		assert.deepEqual(missing, [], `variants/${variant} 缺基座工具：${missing.join(",")}`)
	}
})

test("③ 任何变体都不许重复登记同一个工具（重复会让提示词里出现两份说明）", () => {
	for (const variant of variantNames()) {
		const tools = assembledTools(variant)
		const duplicates = [...new Set(tools.filter((name, index) => tools.indexOf(name) !== index))]
		assert.deepEqual(duplicates, [], `variants/${variant} 重复登记：${duplicates.join(",")}`)
	}
})

test("④ setting_help 在全部变体的组装清单里（#1d 的原意，用清单判而不是字面量）", () => {
	for (const variant of variantNames()) {
		assert.ok(
			assembledTools(variant).includes(ClineDefaultTool.SETTING_HELP),
			`variants/${variant} 的组装清单没有 SETTING_HELP（模型在该变体下看不到设置助手）`,
		)
	}
})

test("⑤ TOOL_VARIANCE 只登记真实存在的变体，且理由非空", () => {
	const variants = new Set(variantNames())
	for (const [variant, variance] of Object.entries(TOOL_VARIANCE)) {
		assert.ok(variants.has(variant), `TOOL_VARIANCE 登记了不存在的变体 ${variant}`)
		assert.ok(variance.reason.trim().length >= 8, `${variant} 的缺省理由太短，写清楚为什么`)
		assert.ok((variance.missing?.length ?? 0) > 0, `${variant} 登记了差异却没有 missing 列表`)
	}
})

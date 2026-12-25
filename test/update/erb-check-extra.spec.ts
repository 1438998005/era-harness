import assert from "node:assert/strict"
import test from "node:test"
import { appendErbStructureWarning, diffErbStructure } from "../../src/core/era/erb-check"

test("基线不配平但前后未变坏时不误报（保持相对判据）", () => {
	const before = "IF X\nPRINTL A\n"
	const after = "IF X\nPRINTL A\nPRINTL B\n"
	assert.deepEqual(diffErbStructure(before, after), [])
	assert.equal(appendErbStructureWarning("写入成功", before, after), "写入成功")
})

test("独占行 {} 行连接括号：原本配平被改坏时给出 [ERB-BRACE] 规则码；行内 {ARG:1} 不计", () => {
	const before = ['{\n"a"\n}', "PRINTFORM {ARG:1}", "PRINTFORM {RAND:5}"].join("\n")
	assert.deepEqual(diffErbStructure(before, before), [])
	const afterBroken = ['{\n"a"\n', "PRINTFORM {ARG:1}", "PRINTFORM {RAND:5}"].join("\n")
	const issues = diffErbStructure(before, afterBroken)
	assert.equal(issues.length, 1)
	assert.match(issues[0], /^\[ERB-BRACE\]/)
})

test("NOSKIP/ENDNOSKIP 与 DATALIST/ENDLIST 配平变化被检出，且 DATALIST 不被 DATA 跳过逻辑吞掉", () => {
	const before = ["NOSKIP", "PRINTL A", "ENDNOSKIP", "DATALIST", "1,2,3", "ENDLIST"].join("\n")
	assert.deepEqual(diffErbStructure(before, before), [])
	const afterNoskipBroken = ["NOSKIP", "PRINTL A", "DATALIST", "1,2,3", "ENDLIST"].join("\n")
	const r1 = diffErbStructure(before, afterNoskipBroken)
	assert.ok(
		r1.some((s) => s.startsWith("[ERB-NOSKIP]")),
		r1.join(" | "),
	)
	const afterListBroken = ["NOSKIP", "PRINTL A", "ENDNOSKIP", "DATALIST", "1,2,3"].join("\n")
	const r2 = diffErbStructure(before, afterListBroken)
	assert.ok(
		r2.some((s) => s.startsWith("[ERB-DATALIST]")),
		r2.join(" | "),
	)
})

test("CJK 后瞻：NOSKIP変数 / DATALIST値 等日文变量名不误计，既有的 IF 警告格式保持不变", () => {
	const before = "IF X\nPRINTL A\nENDIF\n"
	const after = "IF X\nNOSKIP変数 = 1\nDATALIST値 = 2\nENDIF\n"
	assert.deepEqual(diffErbStructure(before, after), [])
	const brokenIf = "IF X\nPRINTL A\n"
	const issues = diffErbStructure(before, brokenIf)
	assert.ok(issues.some((s) => s.includes("IF 块原本配平")))
	const warned = appendErbStructureWarning("结果", before, brokenIf)
	assert.ok(warned.startsWith("结果\n\n[ERB 结构警告]"))
})

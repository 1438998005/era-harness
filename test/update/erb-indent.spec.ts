import assert from "node:assert/strict"
import test from "node:test"
import { formatErbIndent } from "../../src/core/era/erb-indent"

const spaceOpts = { tabSize: 4, insertSpaces: true } as const

test("基础 IF / ELSEIF / ELSE / ENDIF 与 @标签顶格归零", () => {
	const src = [
		"@KojoTalk",
		"if FLAG == 1",
		"PRINTL A",
		"ELSEIF FLAG == 2",
		"PRINTL B",
		"ELSE",
		"PRINTL C",
		"ENDIF",
		"@NextFunc",
		"RETURN 0",
		"",
	].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		[
			"@KojoTalk",
			"if FLAG == 1",
			"    PRINTL A",
			"ELSEIF FLAG == 2",
			"    PRINTL B",
			"ELSE",
			"    PRINTL C",
			"ENDIF",
			"@NextFunc",
			"RETURN 0",
			"",
		].join("\n"),
	)
	assert.equal(r.changed, true)
	assert.deepEqual(r.warnings, [])
})

test("SELECTCASE 二级步进：CASE 相对 SELECTCASE +1、内容 +2", () => {
	const src = ["SELECTCASE X", "CASE 1", "PRINTFORM A", "CASEELSE", "PRINTFORM B", "ENDSELECT"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		["SELECTCASE X", "    CASE 1", "        PRINTFORM A", "    CASEELSE", "        PRINTFORM B", "ENDSELECT"].join("\n"),
	)
})

test("SIF 只缩进下一条可执行行（跳过空行与注释，注释保持原样）", () => {
	const src = ["SIF X", "; 这是注释对齐  保留", "", "PRINTFORM A", "PRINTFORM B"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["SIF X", "; 这是注释对齐  保留", "", "    PRINTFORM A", "PRINTFORM B"].join("\n"))
})

test("独占行 {} 行连接：内容行统一 base+1 不漂移，字符串插值与 AA 花括号不误触", () => {
	const src = [
		"IF X",
		"{",
		'"abc",',
		'"def"',
		"}",
		"PRINTFORM {ARG:1} 个 {RAND:10}",
		"STRLENFORM {ARG:1}",
		"PRINTL { |彡 aaa { bbb",
		"ENDIF",
	].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		[
			"IF X",
			"    {",
			'        "abc",',
			'        "def"',
			"    }",
			"    PRINTFORM {ARG:1} 个 {RAND:10}",
			"    STRLENFORM {ARG:1}",
			"    PRINTL { |彡 aaa { bbb",
			"ENDIF",
		].join("\n"),
	)
	assert.deepEqual(r.warnings, [])
})

test("SIF 后接独占行 { } 时 SIF 语义被消费，} 之后回到正常深度", () => {
	const src = ["SIF X", "{", '"a"', "}", "PRINTL AFTER"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["SIF X", "    {", '        "a"', "    }", "PRINTL AFTER"].join("\n"))
})

test("SIF 后紧跟块头：块体与闭合行按 SIF 层级 +1，闭合后深度回落不泄漏", () => {
	const src = ["SIF X", "IF Y", "PRINTL A", "ENDIF", "PRINTL B"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["SIF X", "    IF Y", "        PRINTL A", "    ENDIF", "PRINTL B"].join("\n"))
	assert.deepEqual(r.warnings, [])
	assert.equal(formatErbIndent(r.text, spaceOpts).text, r.text, "幂等")

	const selectSrc = ["SIF X", "SELECTCASE Y", "CASE 1", "PRINTL A", "CASEELSE", "PRINTL B", "ENDSELECT", "PRINTL C"].join("\n")
	assert.equal(
		formatErbIndent(selectSrc, spaceOpts).text,
		[
			"SIF X",
			"    SELECTCASE Y",
			"        CASE 1",
			"            PRINTL A",
			"        CASEELSE",
			"            PRINTL B",
			"    ENDSELECT",
			"PRINTL C",
		].join("\n"),
	)

	const dataSrc = ["SIF X", "DATAFORM Y", "1", "2", "ENDDATA", "PRINTL C"].join("\n")
	assert.equal(
		formatErbIndent(dataSrc, spaceOpts).text,
		["SIF X", "    DATAFORM Y", "        1", "        2", "    ENDDATA", "PRINTL C"].join("\n"),
	)

	const nested = [
		"SIF X",
		"IF Y",
		"FOR I = 0, 2",
		"PRINTL A",
		"NEXT",
		"SIF Z",
		"WHILE W",
		"PRINTL B",
		"WEND",
		"ENDIF",
		"PRINTL C",
	].join("\n")
	assert.equal(
		formatErbIndent(nested, spaceOpts).text,
		[
			"SIF X",
			"    IF Y",
			"        FOR I = 0, 2",
			"            PRINTL A",
			"        NEXT",
			"        SIF Z",
			"            WHILE W",
			"                PRINTL B",
			"            WEND",
			"    ENDIF",
			"PRINTL C",
		].join("\n"),
	)
})

test("DATA 字面量块内空行保持空行，不产生缩进尾随空格", () => {
	const src = ["DATAFORM X", "A", "", "B", "ENDDATA", "PRINTL Y"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["DATAFORM X", "    A", "", "    B", "ENDDATA", "PRINTL Y"].join("\n"))
})

test("DATA 字面量块内的 IF / NEXT 文本不影响后续块缩进", () => {
	const src = ["DATAFORM IF 100", "STRDATA NEXT", "PRINTL X", "ENDDATA", "PRINTL Y"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["DATAFORM IF 100", "    STRDATA NEXT", "    PRINTL X", "ENDDATA", "PRINTL Y"].join("\n"))
})

test("单行 TRYCALL / TRYCALLFORM 不开块；TRYCALLLIST / CATCH / ENDCATCH 开闭配平", () => {
	const src = [
		"IF A",
		"TRYCALLFORM TEST",
		"TRYCALL OTHER",
		"TRYCALLLIST X",
		"PRINTL 1",
		"CATCH",
		"PRINTL 2",
		"ENDCATCH",
		"PRINTL 3",
		"ENDIF",
	].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		[
			"IF A",
			"    TRYCALLFORM TEST",
			"    TRYCALL OTHER",
			"    TRYCALLLIST X",
			"        PRINTL 1",
			"    CATCH",
			"        PRINTL 2",
			"    ENDCATCH",
			"    PRINTL 3",
			"ENDIF",
		].join("\n"),
	)
})

test("日文标识符与 CJK 前缀变量不误判关键字（与 merge.ts 同口径）", () => {
	const src = ["IF A", "NEXTインデクス値 = 1", "IFDEBUG = 2", "FORカウンタ = 0", "PRINTL OK", "ENDIF"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		["IF A", "    NEXTインデクス値 = 1", "    IFDEBUG = 2", "    FORカウンタ = 0", "    PRINTL OK", "ENDIF"].join("\n"),
	)
})

test("深度下限为 0：多余 ENDIF 不产生负深度级联；孤立 } / [SKIPEND] 记警告但绝不丢行", () => {
	const src = ["ENDIF", "PRINTL A", "}", "[SKIPEND]", "ENDSELECT"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	const lines = r.text.split("\n")
	assert.equal(lines.length, src.split("\n").length, "警告路径绝不能丢行")
	for (const l of lines) {
		assert.ok(!/^\s*$/.test(l) || l === "", "非空行内容不应被清空")
	}
	assert.equal(lines[0], "ENDIF")
	assert.equal(lines[1], "PRINTL A")
	assert.equal(r.warnings.length, 2)
})

test("DATALIST / ENDLIST 作为普通块配平，不受数据块特判干扰", () => {
	const src = ["DATALIST", "10,20,30", "ENDLIST", "PRINTL NEXT"].join("\n")
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(r.text, ["DATALIST", "    10,20,30", "ENDLIST", "PRINTL NEXT"].join("\n"))
})

test("[SKIPSTART]...[SKIPEND] 内部逐字节保留，且保持前置 SIF 挂起；支持 ;[SKIPSTART] 注释形式", () => {
	const src = ["IF X", "SIF Y", ";[SKIPSTART]", "  raw   code", "; ENDIF", ";[SKIPEND]", "PRINTL REAL", "PRINTL NEXT"].join(
		"\n",
	)
	const r = formatErbIndent(src, spaceOpts)
	assert.equal(
		r.text,
		[
			"IF X",
			"    SIF Y",
			"    ;[SKIPSTART]",
			"  raw   code",
			"; ENDIF",
			"    ;[SKIPEND]",
			"        PRINTL REAL",
			"    PRINTL NEXT",
		].join("\n"),
	)
})

test("indentCommentRow: true 时注释按当前块深度对齐", () => {
	const src = ["IF A", "; comment", "ENDIF"].join("\n")
	const r = formatErbIndent(src, { ...spaceOpts, indentCommentRow: true })
	assert.equal(r.text, ["IF A", "    ; comment", "ENDIF"].join("\n"))
})

test("选区格式化：用前文精确状态推算，只改区间内行，区间外保持逐字节原样", () => {
	const src = ["IF A", "  PRINTL untouched-before", "PRINTL inside", "ENDIF", "  PRINTL untouched-after"].join("\n")
	const r = formatErbIndent(src, spaceOpts, { startLine: 2, endLine: 3 })
	assert.equal(
		r.text,
		["IF A", "  PRINTL untouched-before", "    PRINTL inside", "ENDIF", "  PRINTL untouched-after"].join("\n"),
	)
})

test("CRLF 换行保留、tab 模式输出 \\t、格式化幂等（format(format(x)) === format(x)）", () => {
	const src = "IF A\r\nFOR I=0,10\r\nPRINTFORM {I}\r\nNEXT\r\nENDIF\r\n"
	const r1 = formatErbIndent(src, spaceOpts)
	assert.ok(r1.text.includes("\r\n"))
	const r2 = formatErbIndent(r1.text, spaceOpts)
	assert.equal(r2.text, r1.text)
	assert.equal(r2.changed, false)

	const tabs = formatErbIndent("IF A\nPRINTL X\nENDIF", { insertSpaces: false, tabSize: 4 })
	assert.equal(tabs.text, "IF A\n\tPRINTL X\nENDIF")
})

test("复杂工程片段幂等性综合回归", () => {
	const messy = [
		"@TEST_関数(ARG)",
		"#DIM I",
		"SIF ARG <= 0",
		"RETURN 0",
		"SELECTCASE ARG",
		"CASE 1",
		"FOR I = 0, 3",
		"{",
		'"line",',
		"I",
		"}",
		"NEXT",
		"CASEELSE",
		"DO",
		"PRINTW {ARG}",
		"REPEAT 2",
		"ARG += 1",
		"REND",
		"LOOP WHILE ARG < 5",
		"ENDSELECT",
		"@SUB",
		"WHILE 1",
		"BREAK",
		"WEND",
	].join("\n")
	const once = formatErbIndent(messy, { tabSize: 4, insertSpaces: true }).text
	const twice = formatErbIndent(once, { tabSize: 4, insertSpaces: true }).text
	assert.equal(twice, once)
})

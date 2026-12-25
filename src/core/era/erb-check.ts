import { analyzeErb, type BlockKind, type ErbStructure, stripNonCode } from "@core/update/merge"

/**
 * ERB 结构体检。
 *
 * 复用 `core/update/merge.ts` 里已经在用的 `analyzeErb`（物理行逐行扫：处理 `;` 注释与
 * 双引号字符串；**不认识** `{}` 行连接、`[IF]`/`[SKIPSTART]` 预处理与 `[[改名]]`——
 * 引擎口径的逻辑行读取器在核心库 `@eraharness/erb`，接线是另一轮的事）。
 *
 * 只做「相对变坏」判断，不要求绝对平衡：上游原版本身就存在不配平的文件，
 * 拿绝对值卡会误伤。
 */

export function isErbLikePath(filePath: string): boolean {
	const lower = filePath.toLowerCase()
	return lower.endsWith(".erb") || lower.endsWith(".erh")
}

function blockKinds(structure: ErbStructure): BlockKind[] {
	return Object.keys(structure.blockDelta) as BlockKind[]
}

// 补充 merge.ts BLOCK_PAIRS 未覆盖、且 Emuera 里常见的高危失配结构（思路参考 erabasic-analyze 的稳定规则码理念，
// 完全原创 TS 实现；规则码便于模型与用户一眼定位问题类型，不改既有 IF/FOR 等文案）。
const EXTRA_KEYWORD_RES = {
	noskip: /^[ \t]*NOSKIP(?![\w\p{L}\p{N}])/iu,
	endnoskip: /^[ \t]*ENDNOSKIP(?![\w\p{L}\p{N}])/iu,
	datalist: /^[ \t]*DATALIST(?![\w\p{L}\p{N}])/iu,
	endlist: /^[ \t]*ENDLIST(?![\w\p{L}\p{N}])/iu,
	braceOpen: /^[ \t]*\{[ \t]*(?:;.*)?$/,
	braceClose: /^[ \t]*\}[ \t]*(?:;.*)?$/,
}

interface ExtraErbDeltas {
	brace: number
	noskip: number
	datalist: number
}

function analyzeExtraErbDeltas(text: string): ExtraErbDeltas {
	const d: ExtraErbDeltas = { brace: 0, noskip: 0, datalist: 0 }
	for (const line of stripNonCode(text)) {
		// 同一行互斥（正则都是行首锚定），顺序无冲突
		if (EXTRA_KEYWORD_RES.braceOpen.test(line)) d.brace++
		if (EXTRA_KEYWORD_RES.braceClose.test(line)) d.brace--
		if (EXTRA_KEYWORD_RES.noskip.test(line)) d.noskip++
		if (EXTRA_KEYWORD_RES.endnoskip.test(line)) d.noskip--
		if (EXTRA_KEYWORD_RES.datalist.test(line)) d.datalist++
		if (EXTRA_KEYWORD_RES.endlist.test(line)) d.datalist--
	}
	return d
}

function diffRelativeDelta(code: string, label: string, was: number, now: number, openWord: string, closeWord: string): string[] {
	if (was === 0 && now !== 0) {
		return [
			`[${code}] ${label}原本配平，现在${now > 0 ? `多出 ${now} 个开头（${openWord}）` : `缺少 ${-now} 个结尾（${closeWord}）`}`,
		]
	}
	if (was !== 0 && Math.abs(now) > Math.abs(was)) {
		return [`[${code}] ${label}的不配平从 ${was} 扩大到 ${now}`]
	}
	return []
}

export function diffErbStructure(beforeText: string, afterText: string): string[] {
	const before = analyzeErb(beforeText)
	const after = analyzeErb(afterText)
	const issues: string[] = []

	for (const kind of blockKinds(after)) {
		const was = before.blockDelta[kind] ?? 0
		const now = after.blockDelta[kind] ?? 0
		if (was === 0 && now !== 0) {
			issues.push(`${kind} 块原本配平，现在${now > 0 ? `多出 ${now} 个开头` : `缺少 ${-now} 个结尾`}`)
		} else if (was !== 0 && Math.abs(now) > Math.abs(was)) {
			issues.push(`${kind} 块的不配平从 ${was} 扩大到 ${now}`)
		}
	}

	// 正交补充：{} 行连接括号（失配直接引擎编译报错）与 NOSKIP / DATALIST 块
	const extraBefore = analyzeExtraErbDeltas(beforeText)
	const extraAfter = analyzeExtraErbDeltas(afterText)
	issues.push(
		...diffRelativeDelta("ERB-BRACE", "行连接 { } 括号", extraBefore.brace, extraAfter.brace, "{", "}"),
		...diffRelativeDelta("ERB-NOSKIP", "NOSKIP/ENDNOSKIP 块", extraBefore.noskip, extraAfter.noskip, "NOSKIP", "ENDNOSKIP"),
		...diffRelativeDelta(
			"ERB-DATALIST",
			"DATALIST/ENDLIST 块",
			extraBefore.datalist,
			extraAfter.datalist,
			"DATALIST",
			"ENDLIST",
		),
	)

	if (Math.abs(after.parenDelta) > Math.abs(before.parenDelta)) {
		issues.push(`半角括号不匹配加重（${before.parenDelta} → ${after.parenDelta}）`)
	}

	return issues
}

/** 把结构问题列表格式化成统一的警告段；没有问题时返回空串。 */
export function formatErbStructureWarning(issues: string[]): string {
	if (issues.length === 0) {
		return ""
	}

	return `[ERB 结构警告] 本次修改可能破坏了控制流结构：\n- ${issues.join("\n- ")}\n建议检查对应的 IF/ENDIF、FOR/NEXT、SELECTCASE/ENDSELECT、REPEAT/REND、DO/LOOP 是否配平。`
}

/** 把结构警告拼到工具结果后面；没有问题时原样返回。 */
export function appendErbStructureWarning(
	toolResult: string,
	beforeText: string | undefined,
	afterText: string | undefined,
): string {
	if (beforeText === undefined || afterText === undefined) {
		return toolResult
	}

	const warning = formatErbStructureWarning(diffErbStructure(beforeText, afterText))
	if (!warning) {
		return toolResult
	}

	return `${toolResult}\n\n${warning}`
}

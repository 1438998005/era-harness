/**
 * ERB / ERH 纯文本缩进整理引擎（零 vscode / 宿主依赖，便于 node:test 直接覆盖）。
 *
 * 规则模型参考并改编自 `lunany188/vscode-eraIndent`（CC0 1.0 Universal，公共领域）：
 * https://github.com/lunany188/vscode-eraIndent/blob/master/src/indenter.ts
 * CC0 不要求署名，这里仍注明出处。相对上游原版的本地化修正（均基于 eraTW 真实脚本核对）：
 *
 * 1. 关键字后瞻用 `(?![\w\p{L}\p{N}])`（与 merge.ts 同口径），避免 `NEXTインデクス値` 等日文变量名被误判；
 * 2. 行连接 `{}` 只在「独占一行」时识别（允许行尾 `;` 注释），不碰字符串插值 `{ARG:1}` 或 AA 字符画里的花括号；
 *    且 `{` 内所有内容行统一缩进 base+1，修掉上游第 1 行 +1、第 2 行 +2 的跳档漂移；
 * 3. `DATAFORM`/`STRDATA`/`PRINTDATA` 等数据字面量块内不解析控制关键字（与 merge.ts `stripNonCode` 同理，
 *    防止打印文本里的 `IF` 字样把后续全文件缩进带歪）；
 * 4. 单行 `TRYCALL` / `TRYCALLFORM` 是语句不是块头（真实工程统计 110 次 TRYCALLFORM 对 45 对 CATCH/ENDCATCH），
 *    只对 `TRYCALLLIST` 等 `...LIST` 形式开块（配 `CATCH` / `ENDCATCH`）；
 * 5. 缩进深度下限恒为 0（多余 `ENDIF` 不制造负深度级联）；任何结构异常都只记入 warnings、绝不丢行或拒绝格式化；
 * 6. `;` 注释行（常含 AA 字符画）默认保持原样不动，`indentCommentRow: true` 时才按当前块深度对齐；
 * 7. 支持选区格式化：始终从头扫描推算块状态，只重排 `[startLine, endLine)` 区间内的行，其余行逐字节原样保留。
 *
 * 安全性说明：EraBasic 前导空白不参与语义（`@` 函数标签恒顶格 0），因此本引擎只改前导空白。
 */

export interface ErbIndentOptions {
	tabSize?: number
	insertSpaces?: boolean
	indentCommentRow?: boolean
}

export interface ErbIndentWarning {
	/** 1-based 行号 */
	line: number
	message: string
}

export interface ErbIndentResult {
	text: string
	changed: boolean
	warnings: ErbIndentWarning[]
}

type ParseMode =
	| { kind: "normal" }
	| { kind: "sif" }
	| { kind: "comment"; isInSif: boolean }
	| { kind: "connect"; baseDepth: number; isInSif: boolean }
	| { kind: "data" }

const WORD_END = "(?![\\w\\p{L}\\p{N}])"
const keywordReg = (words: string) => new RegExp(`^[ \\t]*(?:${words})${WORD_END}`, "iu")

const UP_RE = keywordReg(
	"IF|FOR|WHILE|DO|REPEAT|DATALIST|NOSKIP|TRYCALLLIST|TRYGOTOLIST|TRYJUMPLIST|TRYCALLFORMLIST|TRYGOTOFORMLIST|TRYJUMPFORMLIST",
)
const DOWN_RE = keywordReg("ENDIF|NEXT|WEND|LOOP|REND|ENDCATCH|ENDLIST|ENDNOSKIP")
const DOWN_UP_RE = keywordReg("ELSEIF|ELSE|CASEELSE|CASE|CATCH")
const SELECT_RE = keywordReg("SELECTCASE")
const END_SELECT_RE = keywordReg("ENDSELECT")
const SIF_RE = keywordReg("SIF")
const FUNC_RE = /^[ \t]*@[^\s]/
const COMMENT_RE = /^[ \t]*;/
const SKIP_START_RE = /^[ \t]*;?[ \t]*\[SKIPSTART\]/i
const SKIP_END_RE = /^[ \t]*;?[ \t]*\[SKIPEND\]/i
const CONNECT_START_RE = /^[ \t]*\{[ \t]*(?:;.*)?$/
const CONNECT_END_RE = /^[ \t]*\}[ \t]*(?:;.*)?$/

// 与 merge.ts stripNonCode 同源口径（另补实测出现的 PRINTDATADL 等变体），不带 DATALIST（DATALIST 有自己的 ENDLIST）。
const DATA_OPEN_RE = keywordReg("PRINTDATA(?:K|D)?(?:L|W)?|DATAFORM|STRDATAL|STRDATA")
const DATA_CLOSE_RE = keywordReg("ENDDATA(?:FORM|K|D|DL)?|ENDSTRDATA")

function indentUnit(options: Required<ErbIndentOptions>): string {
	return options.insertSpaces ? " ".repeat(Math.max(1, options.tabSize)) : "\t"
}

function applyIndent(text: string, depthUnits: number, unit: string): string {
	const d = Math.max(0, Math.floor(depthUnits))
	return unit.repeat(d) + text.replace(/^[ \t]+/, "")
}

/**
 * 计算全文缩进。
 * @param source       原文（支持 CRLF 与 LF，输出换行风格与输入主导风格一致）
 * @param options      缩进选项
 * @param range        可选选区 `[startLine, endLine)`（0-based）；不传则整理全文
 */
export function formatErbIndent(
	source: string,
	options?: ErbIndentOptions,
	range?: { startLine: number; endLine: number },
): ErbIndentResult {
	const opts: Required<ErbIndentOptions> = {
		tabSize: options?.tabSize && options.tabSize > 0 ? options.tabSize : 4,
		insertSpaces: options?.insertSpaces ?? true,
		indentCommentRow: options?.indentCommentRow ?? false,
	}
	const unit = indentUnit(opts)
	const hasCrLf = /\r\n/.test(source)
	const newline = hasCrLf ? "\r\n" : "\n"
	const rawLines = source.split(/\r?\n/)
	const warnings: ErbIndentWarning[] = []

	const startLine = range ? Math.max(0, range.startLine) : 0
	const endLine = range ? Math.min(rawLines.length, range.endLine) : rawLines.length
	const inRange = (idx: number) => idx >= startLine && idx < endLine

	let depth = 0
	let mode: ParseMode = { kind: "normal" }
	// SIF 后紧跟块头（IF / SELECTCASE / DATA…）时，整块按 SIF 层级 +1 缩进；块闭合后要把这层 +1 还回去。
	// 存的是被 SIF 抬高的「块基准深度」栈，闭合后 depth 落回该基准即弹栈并再减 1。
	const sifBlockBases: number[] = []
	const settleSifBlock = (): void => {
		const base = sifBlockBases[sifBlockBases.length - 1]
		if (base !== undefined && depth === base) {
			sifBlockBases.pop()
			depth = Math.max(0, depth - 1)
		}
	}

	const setLine = (idx: number, nextText: string, current: string): string => {
		if (!inRange(idx)) {
			return current
		}
		return nextText
	}

	const out: string[] = new Array(rawLines.length)

	for (let i = 0; i < rawLines.length; i++) {
		const original = rawLines[i]
		const lineNo = i + 1
		const effBase: number = depth + (mode.kind === "sif" ? 1 : 0)

		// 1) [SKIPSTART]...[SKIPEND] 块：内部原样保留（注释掉的代码 / 字符画），只给开闭标记本身缩进
		if (mode.kind === "comment") {
			if (SKIP_END_RE.test(original)) {
				const wasInSif: boolean = mode.isInSif
				out[i] = setLine(i, applyIndent(original, depth, unit), original)
				mode = wasInSif ? { kind: "sif" } : { kind: "normal" }
			} else {
				out[i] = original
			}
			continue
		}
		if (SKIP_START_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, depth, unit), original)
			mode = { kind: "comment", isInSif: mode.kind === "sif" }
			continue
		}
		if (SKIP_END_RE.test(original)) {
			warnings.push({ line: lineNo, message: "有多余的 [SKIPEND]（未找到配对的 [SKIPSTART]）" })
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			continue
		}

		// 2) 行连接 { ... } 块：所有内容行统一 base+1，不解析内部关键字
		if (mode.kind === "connect") {
			if (CONNECT_END_RE.test(original)) {
				out[i] = setLine(i, applyIndent(original, mode.baseDepth, unit), original)
				mode = { kind: "normal" }
			} else if (original.trim() === "") {
				out[i] = setLine(i, "", original)
			} else {
				if (CONNECT_START_RE.test(original)) {
					warnings.push({ line: lineNo, message: "行连接 { } 块内出现嵌套 {，已按普通内容行处理" })
				}
				out[i] = setLine(i, applyIndent(original, mode.baseDepth + 1, unit), original)
			}
			continue
		}
		if (CONNECT_START_RE.test(original)) {
			const baseDepth: number = effBase
			out[i] = setLine(i, applyIndent(original, baseDepth, unit), original)
			mode = { kind: "connect", baseDepth, isInSif: mode.kind === "sif" }
			continue
		}
		if (CONNECT_END_RE.test(original)) {
			warnings.push({ line: lineNo, message: "有多余的 }（未找到配对的独占行 {）" })
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			continue
		}

		// 3) 数据字面量块（DATAFORM / STRDATA / PRINTDATA 系列 → ENDDATA*）：内部不识别控制关键字
		if (mode.kind === "data") {
			if (DATA_CLOSE_RE.test(original)) {
				const nextDepth = Math.max(0, depth - 1)
				out[i] = setLine(i, applyIndent(original, nextDepth, unit), original)
				depth = nextDepth
				settleSifBlock()
				mode = { kind: "normal" }
			} else if (original.trim() === "") {
				// 数据块里的空行保持空行，不写缩进空白（避免整文件格式化凭空产生尾随空格）
				out[i] = setLine(i, "", original)
			} else {
				out[i] = setLine(i, applyIndent(original, depth, unit), original)
			}
			continue
		}
		if (DATA_OPEN_RE.test(original)) {
			const inSif: boolean = mode.kind === "sif"
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			if (inSif) {
				sifBlockBases.push(effBase)
				depth = effBase + 1
			} else {
				depth += 1
			}
			mode = { kind: "data" }
			continue
		}

		// 4) 常规代码 / 注释 / 空行 / 标签
		const trimmed = original.trim()
		if (trimmed === "") {
			out[i] = setLine(i, "", original)
			continue
		}
		if (COMMENT_RE.test(original)) {
			out[i] = opts.indentCommentRow ? setLine(i, applyIndent(original, effBase, unit), original) : original
			continue
		}
		if (FUNC_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, 0, unit), original)
			depth = 0
			sifBlockBases.length = 0
			mode = { kind: "normal" }
			continue
		}

		if (END_SELECT_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, effBase - 2, unit), original)
			depth = Math.max(0, depth - 2)
			settleSifBlock()
			mode = { kind: "normal" }
			continue
		}
		if (SELECT_RE.test(original)) {
			const inSif: boolean = mode.kind === "sif"
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			if (inSif) {
				sifBlockBases.push(effBase)
				depth = effBase + 2
			} else {
				depth += 2
			}
			mode = { kind: "normal" }
			continue
		}
		if (DOWN_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, effBase - 1, unit), original)
			depth = Math.max(0, depth - 1)
			settleSifBlock()
			mode = { kind: "normal" }
			continue
		}
		if (DOWN_UP_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, effBase - 1, unit), original)
			mode = { kind: "normal" }
			continue
		}
		if (SIF_RE.test(original)) {
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			mode = { kind: "sif" }
			continue
		}
		if (UP_RE.test(original)) {
			const inSif: boolean = mode.kind === "sif"
			out[i] = setLine(i, applyIndent(original, effBase, unit), original)
			if (inSif) {
				sifBlockBases.push(effBase)
				depth = effBase + 1
			} else {
				depth += 1
			}
			mode = { kind: "normal" }
			continue
		}

		// 普通行：若在 SIF 之后，只缩进这一行（消费掉 SIF）；否则保持当前块深度
		out[i] = setLine(i, applyIndent(original, effBase, unit), original)
		if (mode.kind === "sif") {
			mode = { kind: "normal" }
		}
	}

	const text = out.join(newline)
	return { text, changed: text !== source, warnings }
}

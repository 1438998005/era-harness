import { ClineDefaultTool, getToolUseNames } from "@shared/tools"
import { nanoid } from "nanoid"
import { AssistantMessageContent, TextStreamContent, ToolParamName, ToolUse, toolParamNames } from "." // Assuming types are defined in index.ts or a similar file

// parseAssistantmessageV1 removed in https://github.com/cline/cline/pull/5425

// era harness: some models (observed GLM-5.3-Flash) leak native tool-call wrappers like
// `<tool_call>read_file<path>...</read_file>` in the text channel. Normalize the wrapper
// back to a Cline open tag so the parser below can execute it. No-op on well-formed XML.
// 2026-10-24（真实任务 1792824509987 取证）：MiMo/Qwen 系还会吐 `<tool_call><function=NAME>`
// 变体（训练内部方言），同样归一成 `<NAME>`；`</function>`/`</invoke>` 残留由下方的
// dialect 参数归一器负责清理。开包裹被还原后，成对的 `</tool_call>` 闭包裹会残留在
// 正文里（MiMo 官方训练模板就是成对发出的），一并清掉。
function normalizeLeakedToolMarkup(text: string): string {
	if (!text) return text
	// 只有闭包裹（流式截断残留）也要清，所以证据判定包含闭包裹
	if (!/<\/?tool_call>|<\/?tool-call>/.test(text)) return text
	const known = new Set(getToolUseNames())
	return (
		text
			// Qwen 方言完整块（2026-11-23 免费池探针实测，Flint / Laguna XS 2.1）：
			// `<tool_call>read_file<arg_key>path</arg_key><arg_value>ERB/DIM.ERH</arg_value></tool_call>`。
			// 整块一次性归一成**带闭合**的 `<read_file><path>…</path></read_file>`——只拆外层会把
			// 工具块留成 partial（Task 层视为「工具调用不完整」）；键值对只在包裹块内还原，块外
			// 正文出现 arg_key 字样可能是模型在举例讲解协议，绝不能动。未知工具名整块不动（白名单）。
			// 必须跑在下面的开包裹归一之前：包裹先归一成 `<read_file>` 后块边界就没了。
			.replace(/<(?:tool_call|tool-call)>([\s\S]*?)<\/\s*(?:tool_call|tool-call)\s*>/g, (block, inner: string) => {
				const openMatch = inner.match(/^\s*(?:<function=)?([a-z_][a-z0-9_]*)\s*>?/)
				if (!openMatch || !known.has(openMatch[1])) {
					return block
				}
				const body = inner
					.slice(openMatch[0].length)
					.replace(
						/<arg_key>\s*([a-zA-Z0-9_.-]+)\s*<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g,
						(_pair, key: string, value: string) => `<${key}>${value}</${key}>`,
					)
				return `<${openMatch[1]}>${body}</${openMatch[1]}>`
			})
			.replace(/<(?:tool_call|tool-call)>\s*(?:<function=)?([a-z_][a-z0-9_]*)\s*>?/g, (_m, name) =>
				known.has(name) ? "<" + name + ">" : _m,
			)
			.replace(/<\/\s*(?:tool_call|tool-call)\s*>/g, "")
	)
}

// era harness: some models (observed GLM-5.3-Flash) XML-escape shell commands, writing
// `&amp;` / `&gt;` instead of raw `&` / `>`. Passed verbatim to the shell this breaks the
// command (e.g. `... &amp;&amp; echo OK` is not valid cmd.exe). Decode the standard XML entities
// for the `command` parameter ONLY — file-content params (content/new_content) must keep
// literal `&amp;` because the files being written may legitimately contain it.
function decodeCommandEntities(text: string): string {
	if (!text || text.indexOf("&") === -1) return text
	return text
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_m, d) => {
			const code = Number(d)
			// #147：越界码点会让 fromCodePoint 抛 RangeError，把整轮流式解析炸断；
			// 越界就保留原文本，交给上游按畸形输出处理。
			return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _m
		})
		.replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => {
			const code = Number.parseInt(h, 16)
			return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _m
		})
		.replace(/&amp;/g, "&")
}

// era harness / KB 08 #246：<task_progress> 会出现在两种**语义完全不同**的位置——
// ① 工具标签内部的参数：系统提示 system-prompt/types.ts 的既有契约（"must be included as
//    a separate parameter inside of the parent tool call"），是**合法形状**；
// ② 正文里独立成段：#87 要防的「整段清单当正文吐出来」，本回合零推进，模型下一轮会复读。
// 两者都要从解析文本里剥掉（focus-chain 读的是 raw text，不受影响），但**统计口径必须分开**：
// 只有 ② 算 parse 修复、计入 #87 的字数阈值；① 只是正常协议形状，不该被记成「模型方言出错」，
// 更不该推高诊断包 parseRepairs、误导「模型不行」的判断。⛔ 系统提示一字不改。
function stripTaskProgressMarkup(text: string, stats?: ParseRepairStats): string {
	if (!text || text.indexOf("<task_progress>") === -1) return text
	const toolNames = new Set(getToolUseNames())
	// 该位置之前「未闭合的工具开标签」深度 > 0 → 这个块是工具调用的参数。
	const isToolParameter = (offset: number): boolean => {
		let depth = 0
		for (const tag of text.slice(0, offset).matchAll(/<\/?([a-z_][a-z0-9_]*)>/g)) {
			if (!toolNames.has(tag[1])) continue
			depth += tag[0].startsWith("</") ? -1 : 1
			if (depth < 0) depth = 0
		}
		return depth > 0
	}
	let standaloneBlocks = 0
	let standaloneChars = 0
	let parameterBlocks = 0
	const strip = (block: string, offset: number): string => {
		if (isToolParameter(offset)) {
			parameterBlocks++
		} else {
			standaloneBlocks++
			standaloneChars += block.length
		}
		return ""
	}
	// 一次 replace 完成，offset 恒为**原始 text** 的下标；先删闭合块再删尾部未闭合块会让
	// 第二次的 offset 相对被改写过的字符串，位置判断会错位。
	const stripped = text.replace(/<task_progress>[\s\S]*?(?:<\/task_progress>|$)/g, strip)
	if (stats && stripped !== text) {
		stats.taskProgressStrip += standaloneBlocks
		stats.taskProgressInTool += parameterBlocks
		// 08 #87：流式期间每个 chunk 都拿「已累积的全文」重解析一次，同一段清单会被反复计到，
		// 累加会按 chunk 数倍增。取**单次最大值**；只算正文块，合法的工具参数不推高阈值。
		stats.taskProgressStrippedChars = Math.max(stats.taskProgressStrippedChars, standaloneChars)
	}
	return stripped
}

// era harness: DeepSeek 系推理服务（实测 GLM-5.3-Flash）有时不吐 Cline 的 XML，而是把
// **原生工具调用标记连同控制分隔符一起泄漏成正文**：
//
//   <｜｜DSML｜｜ calls>
//   <｜｜DSML｜｜ invoke name="search_files">
//   <｜｜DSML｜｜ parameter name="path" string="true">ERB/xxx</｜｜DSML｜｜ parameter>
//   </｜｜DSML｜｜ invoke>
//   </｜｜DSML｜｜ calls>
//
// 这里的 `｜｜DSML｜｜` 本该被推理服务当成控制 token 吞掉，泄漏成文本后有两个后果：
// 1. 整块不被识别成工具调用，**原样显示给用户**，工具根本没执行；
// 2. 即使前后混用了 Cline 的 XML，`</｜｜DSML｜｜ parameter>` 也不会被 `</path>` 匹配，
//    于是把后面的 `<regex>` 吞进 path 值里 → 报 "missing required parameter 'regex'" 反复重试。
//
// 这里按出现顺序扫一遍，把 invoke/parameter 还原成 Cline 的 `<tool>` / `<param>`，
// 并清掉残留分隔符。必须是单趟扫描：参数的开/闭标签交替出现，分几趟 replace 会把
// 所有闭合都错配到最后一次打开的标签上。
// 2026-10-25 第三方复现（v3.91.10 + river.ai 端点，知识库 08 #46）：DSML 控制 token
// 泄漏成**单竖线** `<｜DSML｜`（本方官方端点是双竖线 `｜｜`），分隔符只认 {2} 导致整块
// 落正文、零工具执行、原样重试循环卡死。放宽为 1-3 根（全角/ASCII 混排同色处理）——
// DSML 字面量在正常正文里不会出现，容差不引入误伤。
// 2026-11-06 诊断包（deepseek-flash）：分隔符混用 U+2502（│）与全角｜，形如 `</│｜｜DSML｜｜regex>`。
const DSML_VLINE = String.raw`[｜|│\u2502]`
const DSML_DELIMITER = String.raw`${DSML_VLINE}{1,3}\s*DSML\s*${DSML_VLINE}{1,3}`

/**
 * 解析修复遥测（D2，2026-10-25）：「模型干净」与「被修干净」必须可区分——MiMo 复测
 * 判据②的验收盲区（方言仍在、全靠归一化容错消化，审计此前完全看不出）。各归一器命中
 * 次数累加进同一对象，task 层在每轮流结束时仅非零才发一条 parse 审计事件。
 */
export interface ParseRepairStats {
	/** DSML 归一器改写次数（含链式闭标签/裸闭标签/散落分隔符） */
	dsml: number
	/** dots/Anthropic 形态归一器改写次数（含 B 族孤儿混合体） */
	dots: number
	/** 早闭合孤儿参数归并次数 */
	orphanRepair: number
	/** 开标签杂引号修复次数 */
	strayQuote: number
	/** 正文里**独立成段**的 task_progress 剥离次数（#87 要防的「整段清单当正文吐出来」） */
	taskProgressStrip: number
	/** 工具标签内部作为**参数**的 task_progress 剥离次数（系统提示的合法形状，KB 08 #246） */
	taskProgressInTool: number
	/** 单次被剥掉的**正文块最大字数**（流式重解析下累加会倍增，见 stripTaskProgressMarkup） */
	taskProgressStrippedChars: number
}

export function createParseRepairStats(): ParseRepairStats {
	return {
		dsml: 0,
		dots: 0,
		orphanRepair: 0,
		strayQuote: 0,
		taskProgressStrip: 0,
		taskProgressInTool: 0,
		taskProgressStrippedChars: 0,
	}
}

function normalizeDsmlMarkup(text: string, stats?: ParseRepairStats): string {
	if (!text || !text.includes("DSML")) return text

	let openTool: string | null = null
	let openParam: string | null = null
	const knownTools = new Set(getToolUseNames())

	const pattern = new RegExp(
		[
			`<${DSML_DELIMITER}\\s*invoke\\s+name="([^"]+)"\\s*>`, // 1: 开工具
			`</${DSML_DELIMITER}\\s*invoke\\s*>`, // 2: 关工具
			// 3: 开参数。引号残缺（实测 name="path>，2026-10-24 真实任务取证）也能配对：
			//    开/闭引号都可省略，参数名必须是不含引号/空白/尖括号的标识符。
			`<${DSML_DELIMITER}\\s*parameter\\s+name="?([^">\\s>]+)"?[^>]*>`,
			// 3a: 漏写 parameter 关键字、只剩 name 属性（2026-12-23 诊断包 deepseek-flash：
			//     `<D name="requires_approval">false</D parameter>`）→ 按开参数还原。
			`<${DSML_DELIMITER}\\s*name\\s*=\\s*"?([^">\\s>]+)"?[^>]*>`,
			// 3b: 漏写 parameter name=、分隔符后直接跟参数名（同批诊断：
			//     `<D requires_approval>false</requires_approval>`）。只认已知参数名，
			//     排除 invoke/parameter/calls 以免抢掉后面 calls 包裹清理。
			`<${DSML_DELIMITER}\\s*(?!(?:invoke|parameter|calls)\\s*>)([a-z_][a-z0-9_]*)\\s*>`,
			`</${DSML_DELIMITER}\\s*parameter\\s*>`, // 4: 关参数
			// 4b: 链式闭标签（2026-10-25 任务 1792900662485 msg7/9/11/43 取证，v3.91.10
			//     复测残留的主形态）：闭标签内嵌下一参数的 opener——
			//     `</D parameter name="regex" string="true">下一参数值`，且跟在后面的
			//     task_progress 伪参数连属性引号都不闭合（name="task_progress>）。
			//     语义 = 关当前参数 + 开下一参数。
			`</${DSML_DELIMITER}\\s*parameter\\s+name="?([^">\\s>]+)"?[^>]*>`,
			// 4c: 参数名直接粘在 DSML 闭分隔符后（无 parameter 关键字；诊断 turn 9）
			`</${DSML_DELIMITER}([a-z_][a-z0-9_]*)\\s*>`,
			`</?${DSML_DELIMITER}\\s*calls\\s*>`, // 5: calls 包裹
			`<([a-z_][a-z0-9_]*)\\s*>`, // 6: Cline 开标签（工具或参数）
			`</([a-z_][a-z0-9_]*)\\s*>`, // 7: Cline 关标签
			// 8: 裸闭标签（同批取证：task_progress 由普通 </task_progress> 收口后，工具闭
			//    只剩 `</D>`，无 keyword；turn 19 还连发两个）。
			`</${DSML_DELIMITER}\\s*>`,
			// 8b: 连 `<D` 都漏掉、只剩行内/行首的 `|参数名>`（2026-12-23 诊断 idx57：
			//     `</D>|requires_approval>false</requires_approval>`）。仅在工具开着且当前
			//     不在参数值里时按开参数还原，避免误伤正文或文件内容。
			`(?<=[>\\n])[|｜]([a-z_][a-z0-9_]*)\\s*>`,
			// 9: 散落的裸分隔符（两侧不挨着尖括号/竖线才算孤立）。配不上任何标签时清掉；
			//    有工具/参数开着时语义不明，保留原样交给后续修复。
			`(?<![<${DSML_VLINE}/])${DSML_DELIMITER}(?![>${DSML_VLINE}])`,
		].join("|"),
		"g",
	)

	const replacer = (
		match: string,
		invokeName?: string,
		dsmlParamName?: string,
		dsmlNameAttrParam?: string,
		dsmlShorthandParam?: string,
		chainParamName?: string,
		gluedParamName?: string,
		openTagName?: string,
		closeTagName?: string,
		strayPipeParam?: string,
	): string => {
		// 1: DSML 开工具
		if (invokeName) {
			openTool = invokeName
			return `<${invokeName}>`
		}
		// 3: DSML 开参数
		if (dsmlParamName) {
			openParam = dsmlParamName
			return `<${dsmlParamName}>`
		}
		// 3a/3b/8b: 畸形 DSML 开参数（缺 parameter、缺 name=、只剩 |参数名>）
		if (dsmlNameAttrParam || dsmlShorthandParam || strayPipeParam) {
			const name = (dsmlNameAttrParam || dsmlShorthandParam || strayPipeParam) as string
			const known = (toolParamNames as readonly string[]).includes(name)
			// 8b 还要求工具已打开；任何情况下都不在别的参数值里改（防腐蚀文件内容）
			const contextOk = strayPipeParam ? !!openTool && openParam === null : openParam === null
			if (!known || !contextOk) {
				return match
			}
			openParam = name
			return `<${name}>`
		}
		// 4b: 链式闭标签 = 关当前参数 + 开下一参数。下一参数名不在白名单时只关不开
		//     （其值落进工具块当正文被丢弃——比吞进前一参数值污染安全）。
		if (chainParamName) {
			const prev = openParam
			const known = (toolParamNames as readonly string[]).includes(chainParamName)
			openParam = known ? chainParamName : null
			return (prev ? `</${prev}>` : "") + (known ? `<${chainParamName}>` : "")
		}
		// 4c: `</D regex>` 粘连形态 = 链式闭标签（与 4b 同语义）
		if (gluedParamName && !/^(invoke|parameter|calls)$/i.test(gluedParamName)) {
			const prev = openParam
			const known = (toolParamNames as readonly string[]).includes(gluedParamName)
			openParam = known ? gluedParamName : null
			return (prev ? `</${prev}>` : "") + (known ? `<${gluedParamName}>` : "")
		}
		// 2: DSML 关工具
		if (/invoke/.test(match)) {
			const tool = openTool
			openTool = null
			return tool ? `</${tool}>` : ""
		}
		// 4: DSML 关参数
		if (/parameter/.test(match)) {
			const param = openParam
			openParam = null
			return param ? `</${param}>` : ""
		}
		// 5: calls 包裹
		if (/calls/.test(match)) {
			return ""
		}
		// 8: 裸闭标签 </D>：优先关当前参数（参数先于工具闭合），否则关当前工具
		if (new RegExp(`^</${DSML_VLINE}`).test(match)) {
			if (openParam) {
				const param = openParam
				openParam = null
				return `</${param}>`
			}
			const tool = openTool
			openTool = null
			return tool ? `</${tool}>` : ""
		}
		// 6/7: Cline 自己的标签，原样返回。但**必须登记** openParam：实测同一段里
		// 模型会 `<path>`（Cline）开、`</｜｜DSML｜｜ parameter>`（DSML）关两种格式混用。
		// 不登记的话 DSML 关标签来时 openParam 是 null，会把闭合标签**删掉**，
		// 反而让 path 吞掉后面的 <regex>，比不修更糟。
		// 工具闭标签（2026-10-25 任务 1792887990433 msg67 取证）：普通 `</tool>` 先到时
		// 必须清 openTool，否则紧随的 `</invoke>` 会再还原一个重复闭标签落进正文。
		// 注意**不能**对「普通闭标签」再做重复删除——早闭合孤儿参数形态（同一任务 msg1）
		// 的第二个 `</write_to_file>` 是模型自我纠正后的真实闭标签，删掉它孤儿归并就失效了。
		if (openTagName && toolParamNames.includes(openTagName as never)) {
			openParam = openTagName
		} else if (closeTagName && toolParamNames.includes(closeTagName as never)) {
			openParam = null
		} else if (openTagName && knownTools.has(openTagName)) {
			openTool = openTool ?? openTagName
		} else if (closeTagName && knownTools.has(closeTagName) && openTool === closeTagName) {
			openTool = null
		}
		// 9: 散落裸分隔符（match 是纯分隔符、不含尖括号）：无上下文时清掉，有上下文时保留
		if (!/^[<]/.test(match) && !openTool && !openParam) {
			return ""
		}
		return match
	}

	const normalized = text.replace(pattern, (match, ...groups: unknown[]) => {
		const [
			invokeName,
			dsmlParamName,
			dsmlNameAttrParam,
			dsmlShorthandParam,
			chainParamName,
			gluedParamName,
			openTagName,
			closeTagName,
			strayPipeParam,
		] = groups as [
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
		]
		const result = replacer(
			match,
			invokeName,
			dsmlParamName,
			dsmlNameAttrParam,
			dsmlShorthandParam,
			chainParamName,
			gluedParamName,
			openTagName,
			closeTagName,
			strayPipeParam,
		)
		if (stats && result !== match) {
			stats.dsml++
		}
		return result
	})

	// 清掉可能因此产生的 `</ parameter>`（分隔符被移除后残留的空格）
	return normalized.replace(/<\/\s+(parameter|tool_name|server_name)>/g, "</$1>")
}

// era harness: 模型把原生 function-call 标记泄漏成正文时，参数常用 Anthropic 风格
// `<parameter name="X">…</parameter>`（或小米官方训练模板的 `<parameter=X>` 等号形式，
// 见 知识库/18 §18.15）而不是 Cline 的 `<X>…</X>`，闭合标签也常错配（</parameter> 关
// <regex>、孤儿 </invoke>、重复 </工具> 等）。已观测到三类来源：
//
//   ① Kilo 免费候选 dots-3-note：`<dots_function_call>` 包裹 + Anthropic 参数标签
//     （2026-10-19 真实任务 1792367599710 取证）；
//   ② MiMo/Qwen 方言：`<tool_call><function=NAME>` 包裹 + `</parameter>` 错配闭合
//     （2026-10-24 真实任务 1792824509987 取证，包裹本身由 normalizeLeakedToolMarkup 还原）；
//   ③ 同一任务里 `</parameter>`/`</invoke>` 与包裹并存、闭合错配的残缺形态。
//
// 三个后果（与当初 dots 取证一致）：整块原样显示给用户；参数拿不到，报 missing
// required parameter 每回合重试；连续 3 次即 mistake_limit 中断。
//
// **激活必须以方言包裹证据为前提**（2026-10-24 自查收紧）：`<parameter name="...">`
// 在合法文件内容里完全可能出现，用 `<parameter` 本身做激活条件会把正文改坏。
// 证据取自**原始消息**（parseAssistantMessageV2 传入），因为开包裹可能已被
// normalizeLeakedToolMarkup 先行消费掉。无包裹的孤儿 `</parameter>`/`</invoke>`
// 因此保持原样（显示为文本）——宁可漏救也不腐蚀文件。
//
// 单趟扫描 + 参数栈：`<parameter name="X">`/`<parameter=X>` 与规范 `<X>` 开标签统一
// 压栈，`</parameter>` 弹栈顶还原成对应闭标签（栈空则删除），规范闭标签对称弹栈。
// 工具闭合同样记账：`</invoke>` 与 MiMo 模板的 `</function>` 都还原成当前工具闭标签；
// 其后再出现字面重复的 `</工具>` 时删除（2026-10-24 任务第 3-8 回合实测两者并存，
// 不删会留正文残留）。实现约束同 normalizeDsmlMarkup：必须单趟扫描，分几趟 replace
// 会把所有闭合都错配到最后一次打开的标签上。
function normalizeDotsFunctionCallMarkup(text: string, hasDialectWrapper: boolean, stats?: ParseRepairStats): string {
	if (!text || !hasDialectWrapper) {
		return text
	}

	const knownParams = new Set<string>(toolParamNames)
	const knownTools = new Set<string>(getToolUseNames())

	// 保护区（2026-10-25）：content/diff/command 的值是写给用户的文件/命令本体，
	// `<parameter name="X">` 在文档与代码里是合法内容。激活门放宽（见
	// parseAssistantMessageV2 的 hasParameterMarkup）后，全消息级激活只靠这个保护
	// 才不腐蚀文件——进入保护区后一切标签原样放行，只有保护区参数自己的闭标签能结束保护。
	const PROTECTED_PARAM_VALUES = new Set(["content", "diff", "command"])

	let openTool: string | null = null
	let emittedToolClose: string | null = null
	// eqForm：以小米官方训练模板的等号开标签（<parameter=X>）压栈的参数。它们的收口是
	// 通用 </parameter> 而不是 </X>，保护区放行规则按此区分（<parameter name="X"> 形式与
	// 规范 <X> 标签的值保护语义不变——那是 2026-10-25 防腐蚀 fixture 的判定基础）。
	const paramStack: { name: string; eqForm: boolean }[] = []

	const pattern = new RegExp(
		[
			`</?\\s*dots_function_call\\s*>`,
			`<parameter\\s+name="([^"\\s>]+)[^>]*>`,
			`</\\s*parameter\\s*>`,
			`</?\\s*invoke\\s*>`,
			`<([a-z_][a-z0-9_]*)\\s*>`,
			`</([a-z_][a-z0-9_]*)\\s*>`,
			// 小米官方训练模板的参数开标签（等号、无引号）：<parameter=path>
			`<parameter=([A-Za-z_][A-Za-z0-9_]*)\\s*>`,
		].join("|"),
		"g",
	)

	const dotsReplacer = (
		match: string,
		paramName?: string,
		openTagName?: string,
		closeTagName?: string,
		eqParamName?: string,
	): string => {
		// 保护区判定必须在一切分支之前：值内部出现任何方言标签都不改写。
		if (paramStack.length > 0) {
			const top = paramStack[paramStack.length - 1]
			if (top !== undefined && PROTECTED_PARAM_VALUES.has(top.name)) {
				if (match === `</${top.name}>`) {
					paramStack.pop()
				} else if (top.eqForm && /^<\/\s*parameter/.test(match)) {
					// 2026-11-04 实弹（任务 1793797385646）：MiMo 官方训练模板对保护区参数
					// 也用通用 </parameter> 收口。此前原样放行会把收口连同后续
					// <parameter=requires_approval> 一起吞进值里 → 缺参红字 + 脏命令被执行
					//（cmd 报「此时不应有 <。」）。等号形式压栈的参数按通用收口弹栈还原；
					// 规范/attribute 形式的值保护语义不变（防腐蚀 fixture「content 里合法
					// parameter 标签原样保留」仍走原样放行分支）。
					paramStack.pop()
					return `</${top.name}>`
				}
				return match
			}
		}
		if (match.includes("dots_function_call")) {
			return ""
		}
		// <parameter name="X"> → <X>，压栈
		if (paramName) {
			if (knownParams.has(paramName)) {
				paramStack.push({ name: paramName, eqForm: false })
				return `<${paramName}>`
			}
			return match
		}
		// <parameter=X>（等号形式）→ <X>，压栈；规则与上同
		if (eqParamName) {
			if (knownParams.has(eqParamName)) {
				paramStack.push({ name: eqParamName, eqForm: true })
				return `<${eqParamName}>`
			}
			return match
		}
		// </parameter> → 还原成栈顶参数的闭标签；栈空说明是孤儿闭合，删掉
		if (/^<\/\s*parameter/.test(match)) {
			const param = paramStack.pop()
			return param ? `</${param.name}>` : ""
		}
		// <invoke> 开包裹直接剥掉；</invoke> 还原成当前工具的闭标签
		if (/invoke/.test(match)) {
			if (match.startsWith("</")) {
				const tool = openTool
				openTool = null
				emittedToolClose = tool
				paramStack.length = 0
				return tool ? `</${tool}>` : ""
			}
			return ""
		}
		if (openTagName) {
			if (knownParams.has(openTagName)) {
				paramStack.push({ name: openTagName, eqForm: false })
			} else if (knownTools.has(openTagName)) {
				openTool = openTagName
				emittedToolClose = null
			}
			return match
		}
		if (closeTagName) {
			if (closeTagName === "function") {
				// MiMo 官方训练模板用 </function> 收口（开标签 <function=NAME> 已被
				// normalizeLeakedToolMarkup 还原，尾部的 </tool_call> 也在那里清掉）。
				// 按闭工具处理，官方模板形态的工具块才能完整闭合（回归测试要求非 partial）。
				const tool = openTool
				openTool = null
				emittedToolClose = tool
				paramStack.length = 0
				return tool ? `</${tool}>` : ""
			}
			if (knownParams.has(closeTagName)) {
				// 规范参数闭标签：对称弹栈（栈顶是别的参数=错配，同样弹掉、保留原样）。
				// 栈空是孤儿闭合（</invoke> 已代还过工具闭标签，其后残留的 </task_progress> 等），
				// 删掉避免落进正文。
				const param = paramStack.pop()
				return param === undefined ? "" : match
			}
			if (knownTools.has(closeTagName)) {
				if (emittedToolClose === closeTagName && openTool === null) {
					// </invoke>/</function> 已还原过同一个工具闭标签：这是重复闭合，删除
					return ""
				}
				if (openTool === closeTagName) {
					openTool = null
					emittedToolClose = closeTagName
					paramStack.length = 0
				}
				return match
			}
		}
		return match
	}

	const normalized = text.replace(pattern, (match, ...groups: unknown[]) => {
		const [paramName, openTagName, closeTagName, eqParamName] = groups as [
			string | undefined,
			string | undefined,
			string | undefined,
			string | undefined,
		]
		const result = dotsReplacer(match, paramName, openTagName, closeTagName, eqParamName)
		if (stats && result !== match) {
			stats.dots++
		}
		return result
	})

	// 清掉可能因此产生的 `</ parameter>`（分隔符被移除后残留的空格），
	// 以及 `<function>`/`</function>` 方言包裹残留（`<function=未知名>` 带 `=`，不受影响）
	return normalized.replace(/<\/\s+(parameter|tool_name|server_name)>/g, "</$1>").replace(/<\/?\s*function\s*>/g, "")
}

// era harness（2026-10-25 真实任务 1792887990433 取证）：DeepSeek 把参数闭标签写成 DSML
// token（`</｜｜DSML｜｜ parameter>`）后**提前收口**了 write_to_file，随后把
// `<path>/<content>` 裸写在工具块外面、再补一个重复的 `</write_to_file>`。参数留在孤儿区
// 解析不进工具块 → 报 missing required parameter 反复重试。
// 修复：同一工具闭标签出现两次、且两次之间**只有已知参数标签对**时，删掉第一个闭标签，
// 让孤儿参数归回工具块。两道安全门：①孤儿区必须是纯参数对序列（含任何别的内容一律不动，
// 模型三次自我重试混着正文与残码的真实 msg1 就因此不触发，走原有报错自纠路径）；
// ②孤儿区必须带来首个块**缺失**的参数才值得并回，两次完全独立的正常调用不受影响。
// 孤儿区必须是「纯参数对序列」：状态机逐对扫描（开标签 → 字面 indexOf 找第一个对应的
// 闭标签 → 只允许空白间隔）。不能用单个正则 `^(?:<p>[\s\S]*?</p>)+$` 判定——实测
// （2026-10-25 msg1 全文形态）回溯会让惰性 `[\s\S]*?` 跨过第一个 `</path>`、吞掉正文与
// `<write_to_file>` 一直找到远处另一个 `</path>` 才闭合，纯度判定被击穿导致误归并。
function isPureParamPairRegion(region: string): boolean {
	const paramNames = (toolParamNames as readonly string[]).slice().sort((a, b) => b.length - a.length)
	let i = 0
	while (i < region.length) {
		while (i < region.length && /\s/.test(region[i])) i++
		if (i >= region.length) break
		let matched: string | undefined
		for (const p of paramNames) {
			if (region.startsWith(`<${p}>`, i)) {
				matched = p
				break
			}
		}
		if (!matched) return false
		i += matched.length + 2
		const closeIdx = region.indexOf(`</${matched}>`, i)
		if (closeIdx === -1) return false
		i = closeIdx + matched.length + 3
	}
	return true
}

function repairEarlyCloseOrphanParams(text: string, stats?: ParseRepairStats): string {
	const toolNames = getToolUseNames()
	const paramNames = toolParamNames as readonly string[]
	const paramOpen = new RegExp(`<(${paramNames.join("|")})>`, "g")

	for (const tool of toolNames) {
		const closeTag = `</${tool}>`
		for (let first = text.indexOf(closeTag); first !== -1; first = text.indexOf(closeTag, first + 1)) {
			const second = text.indexOf(closeTag, first + closeTag.length)
			if (second === -1) break
			const region = text.slice(first + closeTag.length, second)
			if (!isPureParamPairRegion(region)) continue

			// 孤儿区带来的参数必须有一个是首块没有的
			const head = text.slice(0, first)
			const headOpenIdx = head.lastIndexOf(`<${tool}>`)
			if (headOpenIdx === -1) continue
			const headParams = new Set<string>()
			for (const m of head.slice(headOpenIdx).matchAll(paramOpen)) headParams.add(m[1])
			let brings = false
			for (const m of region.matchAll(paramOpen)) {
				if (!headParams.has(m[1])) brings = true
			}
			if (!brings) continue

			if (stats) {
				stats.orphanRepair++
			}
			return text.slice(0, first) + text.slice(first + closeTag.length)
		}
	}
	return text
}

// era harness: 模型偶尔在开标签里多吐一个引号（实测 `<search_files">`），
// 而解析器用的是精确 `startsWith("<search_files>")`，于是整块退化成正文。
// 只对**已知的工具名/参数名**做这个修复，避免误伤 write_to_file 的正文内容。
function repairStrayQuoteInOpenTag(text: string, stats?: ParseRepairStats): string {
	if (!text || text.indexOf('">') === -1) {
		return text
	}
	const known = new Set<string>([...getToolUseNames(), ...toolParamNames])
	return text.replace(/<([a-z_][a-z0-9_]*)\s*["'»]\s*>/g, (match, name: string) => {
		const fixed = known.has(name) ? `<${name}>` : match
		if (stats && fixed !== match) {
			stats.strayQuote++
		}
		return fixed
	})
}

/**
 * @description **Version 2**
 * Parses an assistant message string potentially containing mixed text and tool usage blocks
 * marked with XML-like tags into an array of structured content objects.
 *
 * This version aims for efficiency by avoiding the character-by-character accumulator of V1.
 * It iterates through the string using an index `i`. At each position, it checks if the substring
 * *ending* at `i` matches any known opening or closing tags for tools or parameters using `startsWith`
 * with an offset.
 * It uses pre-computed Maps (`toolUseOpenTags`, `toolParamOpenTags`) for quick tag lookups.
 * State is managed using indices (`currentTextContentStart`, `currentToolUseStart`, `currentParamValueStart`)
 * pointing to the start of the current block within the original `assistantMessage` string.
 * Slicing is used to extract content only when a block (text, parameter, or tool use) is completed.
 * Special handling for `write_to_file` and `new_rule` content parameters is included, using `indexOf`
 * and `lastIndexOf` on the relevant slice to handle potentially nested closing tags.
 * If the input string ends mid-block, the last open block is added and marked as partial.
 *
 * @param assistantMessage The raw string output from the assistant.
 * @returns An array of `AssistantMessageContent` objects, which can be `TextContent` or `ToolUse`.
 *          Blocks that were not fully closed by the end of the input string will have their `partial` flag set to `true`.
 */
export function parseAssistantMessageV2(rawMessage: string, stats?: ParseRepairStats): AssistantMessageContent[] {
	// 方言包裹证据必须取自**原始消息**：normalizeLeakedToolMarkup 可能已把
	// `<tool_call><function=NAME>` 开包裹消费掉，事后再查就漏判了。
	// 闭包裹单独出现（流式截断残留）也算证据——闭包裹清理与参数归一都要它放行。
	const hasDialectWrapper = /<dots_function_call>|<\/?tool_call>|<\/?tool-call>|<function=/.test(rawMessage)
	// B 族孤儿 XML 混合体（2026-10-25 任务 1792900662485 msg41 取证，v3.91.10 复测残留）：
	// `<path>ERB</parameter>` 用通用闭标签收口、后续参数用 `<parameter name="regex">` 开标签，
	// 没有任何方言包裹。激活条件放宽为「消息含 parameter 标签语法」；防腐蚀由
	// normalizeDotsFunctionCallMarkup 的 content/diff/command 值保护区承担——合法文件
	// 内容里的 `<parameter name="...">` 原样保留，这正是 2026-10-24 收紧激活门时担心的场景。
	const hasParameterMarkup = /<\/?\s*parameter[\s>=]/.test(rawMessage)
	// 顺序有讲究：
	// 1) leaked 包装（</tool_call>）先归一成 Cline 开标签；
	// 2) DSML 原生标记转 Cline XML —— 必须早于 task_progress 剥离，因为 DSML 里的
	//    <｜｜DSML｜｜ parameter name="task_progress"> 转出来正是 <task_progress>；
	// 3) dots-3-note 的 <dots_function_call> 包裹 + <parameter name="X"> 还原（同理必须早于 task_progress 剥离）；
	// 4) 剥离独立成段的 task_progress；
	// 5) 早闭合孤儿参数归并（必须在 task_progress 剥离之后：孤儿区里的 task_progress
	//    会破坏「纯参数对」判定）；
	// 6) 最后修开标签里多出来的引号（此时前面转出的标签也一并被照顾到）。
	// stats 线程化后拆成顺序管线（与原嵌套组合完全同序，语义不变）：
	let m = normalizeLeakedToolMarkup(rawMessage)
	m = normalizeDsmlMarkup(m, stats)
	m = normalizeDotsFunctionCallMarkup(m, hasDialectWrapper || hasParameterMarkup, stats)
	m = stripTaskProgressMarkup(m, stats)
	m = repairEarlyCloseOrphanParams(m, stats)
	const assistantMessage = repairStrayQuoteInOpenTag(m, stats)
	const contentBlocks: AssistantMessageContent[] = []
	let currentTextContentStart = 0 // Index where the current text block started
	let currentTextContent: TextStreamContent | undefined
	let currentToolUseStart = 0 // Index *after* the opening tag of the current tool use
	let currentToolUse: ToolUse | undefined
	let currentParamValueStart = 0 // Index *after* the opening tag of the current param
	let currentParamName: ToolParamName | undefined

	// Precompute tags for faster lookups
	const toolUseOpenTags = new Map<string, string>()
	const toolParamOpenTags = new Map<string, ToolParamName>()
	for (const name of getToolUseNames()) {
		toolUseOpenTags.set(`<${name}>`, name)
	}
	for (const name of toolParamNames) {
		toolParamOpenTags.set(`<${name}>`, name)
	}

	// 08 #248（2026-11-06 诊断）：模型用错配闭标签（如 `</regex>` 关 file_pattern）时，
	// 解析器不能一直等到 `</${currentParam}>`，须在下一个已知标签处收口。
	// Bugbot 复核：仅定位类短值参数允许提前收口；regex/task_progress 可能合法含 `</path>` 等。
	const BOUNDARY_CLOSE_PARAMS = new Set<ToolParamName>(["path", "absolutePath", "file_pattern"])

	const stripTrailingUnknownClose = (value: string, paramName: ToolParamName): string => {
		if (!BOUNDARY_CLOSE_PARAMS.has(paramName)) {
			return value
		}
		return value.replace(/<\/[^>]+>\s*$/u, "").trim()
	}

	const tryFinalizeParamAtBoundary = (currentCharIndex: number): boolean => {
		if (!currentToolUse || !currentParamName || !BOUNDARY_CLOSE_PARAMS.has(currentParamName)) {
			return false
		}
		const finalizeWithEnd = (endExclusive: number) => {
			let value = assistantMessage.slice(currentParamValueStart, endExclusive).trim()
			value = stripTrailingUnknownClose(value, currentParamName as ToolParamName)
			currentToolUse!.params[currentParamName as ToolParamName] = value
			currentParamName = undefined
		}

		for (const name of toolParamNames) {
			if (name === currentParamName) {
				continue
			}
			const closeTag = `</${name}>`
			if (
				currentCharIndex >= closeTag.length - 1 &&
				assistantMessage.startsWith(closeTag, currentCharIndex - closeTag.length + 1)
			) {
				finalizeWithEnd(currentCharIndex - closeTag.length + 1)
				return true
			}
		}

		for (const [tag, otherName] of toolParamOpenTags.entries()) {
			if (otherName === currentParamName) {
				continue
			}
			if (currentCharIndex >= tag.length - 1 && assistantMessage.startsWith(tag, currentCharIndex - tag.length + 1)) {
				finalizeWithEnd(currentCharIndex - tag.length + 1)
				return true
			}
		}

		const toolCloseTag = `</${currentToolUse.name}>`
		if (
			currentCharIndex >= toolCloseTag.length - 1 &&
			assistantMessage.startsWith(toolCloseTag, currentCharIndex - toolCloseTag.length + 1)
		) {
			finalizeWithEnd(currentCharIndex - toolCloseTag.length + 1)
			return true
		}

		return false
	}

	const len = assistantMessage.length
	for (let i = 0; i < len; i++) {
		const currentCharIndex = i

		// --- State: Parsing a Tool Parameter ---
		if (currentToolUse && currentParamName) {
			const closeTag = `</${currentParamName}>`
			// Check if the string *ending* at index `i` matches the closing tag
			if (
				currentCharIndex >= closeTag.length - 1 &&
				assistantMessage.startsWith(
					closeTag,
					currentCharIndex - closeTag.length + 1, // Start checking from potential start of tag
				)
			) {
				// Found the closing tag for the parameter
				let value = assistantMessage
					.slice(
						currentParamValueStart, // Start after the opening tag
						currentCharIndex - closeTag.length + 1, // End before the closing tag
					)
					.trim()
				value = stripTrailingUnknownClose(value, currentParamName)
				// era harness: undo XML escaping for shell commands so they execute correctly.
				if (currentParamName === "command") {
					value = decodeCommandEntities(value)
				}
				currentToolUse.params[currentParamName] = value
				currentParamName = undefined // Go back to parsing tool content
				// We don't continue loop here, need to check for tool close or other params at index i
			} else if (tryFinalizeParamAtBoundary(currentCharIndex)) {
				// 错配闭标签已在边界处收口，同一 index 由下方「参数之间」分支继续处理
			} else {
				continue // Still inside param value, move to next char
			}
		}

		// --- State: Parsing a Tool Use (but not a specific parameter) ---
		if (currentToolUse && !currentParamName) {
			// Ensure we are not inside a parameter already
			// Check if starting a new parameter
			let startedNewParam = false
			for (const [tag, paramName] of toolParamOpenTags.entries()) {
				if (currentCharIndex >= tag.length - 1 && assistantMessage.startsWith(tag, currentCharIndex - tag.length + 1)) {
					currentParamName = paramName
					currentParamValueStart = currentCharIndex + 1 // Value starts after the tag
					startedNewParam = true
					break
				}
			}
			if (startedNewParam) {
				continue // Handled start of param, move to next char
			}

			// Check if closing the current tool use
			const toolCloseTag = `</${currentToolUse.name}>`
			if (
				currentCharIndex >= toolCloseTag.length - 1 &&
				assistantMessage.startsWith(toolCloseTag, currentCharIndex - toolCloseTag.length + 1)
			) {
				// End of the tool use found
				// Special handling for content params *before* finalizing the tool
				const toolContentSlice = assistantMessage.slice(
					currentToolUseStart, // From after the tool opening tag
					currentCharIndex - toolCloseTag.length + 1, // To before the tool closing tag
				)

				// Check if content parameter needs special handling (write_to_file/new_rule)
				// This check is important if the closing </content> tag was missed by the parameter parsing logic
				// (e.g., if content is empty or parsing logic prioritizes tool close)
				const contentParamName: ToolParamName = "content"
				if (
					currentToolUse.name === "write_to_file" /* || currentToolUse.name === "new_rule" */ &&
					toolContentSlice.includes(`<${contentParamName}>`)
				) {
					const contentStartTag = `<${contentParamName}>`
					const contentEndTag = `</${contentParamName}>`
					const contentStart = toolContentSlice.indexOf(contentStartTag)
					// Use lastIndexOf for robustness against nested tags
					const contentEnd = toolContentSlice.lastIndexOf(contentEndTag)

					if (contentStart !== -1 && contentEnd !== -1 && contentEnd > contentStart) {
						const contentValue = toolContentSlice.slice(contentStart + contentStartTag.length, contentEnd).trim()
						currentToolUse.params[contentParamName] = contentValue
					}
				}

				currentToolUse.partial = false // Mark as complete
				contentBlocks.push(currentToolUse)
				currentToolUse = undefined // Reset state
				currentTextContentStart = currentCharIndex + 1 // Potential text starts after this tag
				continue // Move to next char
			}
			// If not starting a param and not closing the tool, continue accumulating tool content implicitly
			continue
		}

		// --- State: Parsing Text / Looking for Tool Start ---
		if (!currentToolUse) {
			// Check if starting a new tool use
			let startedNewTool = false
			for (const [tag, toolName] of toolUseOpenTags.entries()) {
				if (currentCharIndex >= tag.length - 1 && assistantMessage.startsWith(tag, currentCharIndex - tag.length + 1)) {
					// End current text block if one was active
					if (currentTextContent) {
						currentTextContent.content = assistantMessage
							.slice(
								currentTextContentStart, // From where text started
								currentCharIndex - tag.length + 1, // To before the tool tag starts
							)
							.trim()
						currentTextContent.partial = false // Ended because tool started
						if (currentTextContent.content.length > 0) {
							contentBlocks.push(currentTextContent)
						}
						currentTextContent = undefined
					} else {
						// Check for any text between the last block and this tag
						const potentialText = assistantMessage
							.slice(
								currentTextContentStart, // From where text *might* have started
								currentCharIndex - tag.length + 1, // To before the tool tag starts
							)
							.trim()
						if (potentialText.length > 0) {
							contentBlocks.push({
								type: "text",
								content: potentialText,
								partial: false,
							})
						}
					}

					// Start the new tool use
					currentToolUse = {
						type: "tool_use",
						name: toolName as ClineDefaultTool,
						params: {},
						partial: true, // Assume partial until closing tag is found
						call_id: nanoid(8),
						isNativeToolCall: false,
					}
					currentToolUseStart = currentCharIndex + 1 // Tool content starts after the opening tag
					startedNewTool = true
					break
				}
			}

			if (startedNewTool) {
				continue // Handled start of tool, move to next char
			}

			// If not starting a tool, it must be text content
			if (!currentTextContent) {
				// Start a new text block if we aren't already in one
				currentTextContentStart = currentCharIndex // Text starts at the current character
				// Check if the current char is the start of potential text *immediately* after a tag
				// This needs the previous state - simpler to let slicing handle it later.
				// Resetting start index accurately is key.
				// It should be the index *after* the last processed tag.
				// The logic managing currentTextContentStart after closing tags handles this.

				currentTextContent = {
					type: "text",
					content: "", // Will be determined by slicing at the end or when a tool starts
					partial: true,
				}
			}
			// Continue accumulating text implicitly; content is extracted later.
		}
	} // End of loop

	// --- Finalization after loop ---

	// Finalize any open parameter within an open tool use
	if (currentToolUse && currentParamName) {
		let partialValue = assistantMessage.slice(currentParamValueStart) // From param start to end of string
		// era harness（2026-10-25 真实任务 1792887990433 取证）：流尾停在闭合标签中间时
		// （如 path 参数已收到 `_tmp_search6.py</path` 而 `>` 未到），半截闭标签残片会混进
		// 参数值，流式预览拿着脏路径去 mkdir 直接 EINVAL。只剥「当前参数闭标签的严格前缀」
		// 残片；最终值由主循环在闭标签完整到达时精确截取，不受此影响。
		const closeTag = `</${currentParamName}>`
		const lt = partialValue.lastIndexOf("<")
		if (lt !== -1) {
			const tail = partialValue.slice(lt)
			if (tail.length < closeTag.length && closeTag.startsWith(tail)) {
				partialValue = partialValue.slice(0, lt)
			}
		}
		currentToolUse.params[currentParamName] = partialValue.trim()
		// Tool use remains partial
	}

	// Finalize any open tool use (which might contain the finalized partial param)
	if (currentToolUse) {
		// Tool use is partial because the loop finished before its closing tag
		contentBlocks.push(currentToolUse)
	}
	// Finalize any trailing text content
	// Only possible if a tool use wasn't open at the very end
	else if (currentTextContent) {
		currentTextContent.content = assistantMessage
			.slice(currentTextContentStart) // From text start to end of string
			.trim()
		// Text is partial because the loop finished
		if (currentTextContent.content.length > 0) {
			contentBlocks.push(currentTextContent)
		}
	}

	return contentBlocks
}

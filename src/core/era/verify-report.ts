import { formatBytes } from "@shared/content-limits"
import { formatStateSummary } from "./clidebug-proto"
import { stampReading } from "./reading-stamp"
import type { SelfTestResult } from "./selftest"
import type { BaselineComparison } from "./verify-baseline"
import type { AggregatedDiagnostics, DiagnosticClassEntry, DiagnosticSourceKind } from "./verify-diagnostics"
import { formatWindowHideLine } from "./window"

/**
 * 解析验证的报告文本（纯 Node，不 import vscode）。
 *
 * 「诊断」段是结构化的：来源、规模、级别分布、条数最多的类别——
 * 旧的「按文本启发式数错误/警告行」被它取代（启发式数不准，也没法回答
 * 「哪些是本次改动引入的」）。「基线」段直接回答后者。
 */

export interface DiagnosticsReportInput {
	source: { kind: DiagnosticSourceKind; diagnostics: AggregatedDiagnostics }
	analysisLog?: { path: string; stale: boolean; truncated: boolean; byteLength: number; mtimeMs?: number }
	consoleLog?: { path: string; stale: boolean; truncated: boolean; mtimeMs?: number }
	/** 后面是否会跟基线段（baseline=off 时为 false；undefined 视为有）——决定提示语措辞 */
	baselineCompared?: boolean
}

const TOP_CLASSES = 10
const MESSAGE_LIMIT = 120
/** 新增样本最多展开的文件数与每文件条数 */
const NEW_SAMPLE_FILES = 5
const NEW_SAMPLES_PER_FILE = 5
/** 消失样本条数上限 */
const REMOVED_SAMPLE_LINES = 3

const SOURCE_LABELS: Record<DiagnosticSourceKind, string> = {
	stream: "引擎输出流（本次会话全量）",
	"console-log": "debug/console.log（完整控制台转储）",
	"analysis-log": "Analysis.log（⚠️ 不完整：只是显示缓冲的最后约 9999 条，大工程只覆盖文件枚举序列末尾的文件）",
}

function displayPath(value: string): string {
	return value.replace(/\\/g, "/")
}

function clip(text: string): string {
	return text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT)}…` : text
}

function entryLabel(entry: DiagnosticClassEntry): string {
	return `×${entry.count} [Lv${entry.severity} ${entry.kind}] ${entry.file}:${entry.line} — ${clip(entry.message)}`
}

/** 「诊断」段：来源 + 规模 + 级别分布 + Top 类别 + 两个日志文件的备注。 */
export function formatDiagnosticsSection(input: DiagnosticsReportInput): string {
	const lines: string[] = []
	const { source } = input
	lines.push("## 诊断")
	lines.push(`- 来源：${SOURCE_LABELS[source.kind] ?? source.kind}`)
	lines.push(`- 规模：${source.diagnostics.total} 条（${source.diagnostics.classes.length} 类）`)

	const bySeverity = new Map<number, number>()
	for (const entry of source.diagnostics.classes) {
		bySeverity.set(entry.severity, (bySeverity.get(entry.severity) ?? 0) + entry.count)
	}
	if (bySeverity.size > 0) {
		const text = [...bySeverity.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([level, count]) => `Lv${level} ${count}`)
			.join("／")
		lines.push(`- 级别分布：${text}`)
	}

	const top = [...source.diagnostics.classes].sort((a, b) => b.count - a.count).slice(0, TOP_CLASSES)
	if (top.length > 0) {
		lines.push("", `### 条数最多的类别（前 ${top.length}）`)
		for (const entry of top) {
			lines.push(`- ${entryLabel(entry)}`)
		}
	}

	if (input.analysisLog) {
		const suffix = input.analysisLog.stale
			? "；⚠️ 是上一次解析留下的旧文件，不要当本次结果"
			: input.analysisLog.truncated
				? "；报告里只读了开头"
				: ""
		lines.push(
			"",
			`Analysis.log：${displayPath(input.analysisLog.path)}（${formatBytes(input.analysisLog.byteLength)}${suffix}）`,
		)
		lines.push(
			`- 读数时刻：${stampReading({ source: "Analysis.log 文件", atMs: input.analysisLog.mtimeMs, stale: input.analysisLog.stale }).label}`,
		)
	}
	if (input.consoleLog) {
		lines.push(
			`debug/console.log 读数时刻：${stampReading({ source: "debug/console.log 文件", atMs: input.consoleLog.mtimeMs, stale: input.consoleLog.stale }).label}`,
		)
		if (input.consoleLog.stale) {
			lines.push(`debug/console.log 是上一次运行留下的旧转储（引擎上次被强杀或崩溃时没写成新的），已按过期处理。`)
		}
	}

	// baseline=off 时没有基线段，提示语不得指向不存在的新增项（#320）
	const hintTail = input.baselineCompared === false ? "。" : "——要盯的是下面基线对比里的新增项。"
	lines.push(
		"",
		"提示：孤立的「无法解析的标识符」多为伪阳性（符号在别的文件里）；`%%中的表达式结果不是字符串` 与 `case…selectcase` 两类是存量大头，通常不是本次改动引入" +
			hintTail,
	)
	return lines.join("\n")
}

/**
 * 「基线」段：记录/对比结果与可执行的建议。
 * `comparison === undefined`（baseline=off 或 boot 模式）返回空串。
 */
export function formatBaselineSection(comparison: BaselineComparison | undefined): string {
	if (!comparison) return ""
	const lines: string[] = []
	lines.push("## 基线")
	if (comparison.mode === "skipped") {
		if (comparison.skipReason === "unreadable") {
			lines.push(`- ⚠️ 基线文件读不出来（${comparison.error ?? "原因未知"}），本次跳过比对；基线未被覆盖。`)
			lines.push("- 处理好占用/权限问题后再跑；确认要弃旧重建可传 baseline=record。")
		} else {
			lines.push(
				"- ⚠️ 解析没跑完（超时/崩溃/被中止），基线**未记录也未比对**——残缺结果不能当基线，否则之后每次完整运行都会误报「新增」。",
			)
			lines.push("- 下次解析完整跑完（看到「文件解析完成」）时会自动补记/比对；不要拿残缺结果手动 record。")
		}
		return lines.join("\n")
	}
	if (comparison.mode === "failed") {
		lines.push(`- ⚠️ 基线环节出错，本次未做基线处理（上面的诊断结果不受影响）：${comparison.error ?? "原因未知"}`)
		return lines.join("\n")
	}
	if (comparison.mode === "record") {
		const prefix = comparison.recreated ? "原基线缺失或损坏，已重建" : "已记录基线"
		lines.push(`- ${prefix}：${comparison.currentClassCount} 类 / ${comparison.currentTotal} 条`)
		lines.push("- 下次运行改为只报新增与消失的警告；想现在重建可传 baseline=record")
		if (comparison.error) {
			lines.push(`- ⚠️ 重建原因：${comparison.error}`)
		}
		return lines.join("\n")
	}

	lines.push(
		`- 对比基线：新增 ${comparison.newCount} 条（${comparison.newClassCount} 类）／消失 ${comparison.removedCount} 条（${comparison.removedClassCount} 类）／未变 ${comparison.unchangedCount} 条`,
	)

	if (comparison.newSamples.length > 0) {
		// 按文件分组展开，最多 5 个文件 × 每文件 5 条
		const byFile = new Map<string, DiagnosticClassEntry[]>()
		for (const sample of comparison.newSamples) {
			const list = byFile.get(sample.file) ?? []
			if (list.length < NEW_SAMPLES_PER_FILE) list.push(sample)
			byFile.set(sample.file, list)
		}
		const files = [...byFile.entries()].slice(0, NEW_SAMPLE_FILES)
		lines.push("", `### 新增样本（按文件，最多 ${NEW_SAMPLE_FILES} 个文件）`)
		for (const [file, entries] of files) {
			lines.push(`- ${file}`)
			for (const entry of entries) {
				lines.push(`  - ${entryLabel(entry)}`)
			}
		}
		if (comparison.newClassCount > comparison.newSamples.length) {
			lines.push(`（新增类别共 ${comparison.newClassCount} 类，样本只展开前 ${comparison.newSamples.length} 类）`)
		}
	}
	if (comparison.removedSamples.length > 0) {
		lines.push("", `### 消失样本（最多 ${REMOVED_SAMPLE_LINES} 类）`)
		for (const entry of comparison.removedSamples.slice(0, REMOVED_SAMPLE_LINES)) {
			lines.push(`- ${entryLabel(entry)}`)
		}
	}
	if (comparison.driftSuspected) {
		lines.push(
			"",
			"- ⚠️ 未变类别不足基线的一半：多半是更新了游戏或切换了解析目标，不是你刚改出来的。确认后传 `baseline=record` 重建基线。",
		)
	}
	return lines.join("\n")
}

/** 结论行的判定要素。 */
export interface VerdictLineInput {
	completionSeen: boolean
	sourceKind: DiagnosticSourceKind
	baselineMode: "auto" | "record" | "off"
	baseline?: BaselineComparison
}

/**
 * 「结果」段的结论行：让模型第一眼就知道这次验证算不算数（#320——
 * 此前「新增>0 即失败」只体现在下面基线段的数字里，模型只看开头会当成通过）。
 * 分支顺序即优先级：没跑完 → 无法判定；基线失败/跳过 → 未做比对；record → 只记录；
 * compare 看新增；新增 0 但来源是尾部窗口也不能当通过；off → 没做比对。
 */
export function formatVerdictLine(input: VerdictLineInput): string {
	if (!input.completionSeen) {
		return "- 结论：⚠️ 解析没有跑完，**无法判定**本次改动是否引入新警告——下面的结果不完整。"
	}
	const baseline = input.baseline
	if (baseline?.mode === "failed") {
		return `- 结论：基线环节出错（${baseline.error ?? "原因未知"}），本次未做基线处理；诊断本身完整，可人工看 Top 类别。`
	}
	if (baseline?.mode === "skipped") {
		return baseline.skipReason === "unreadable"
			? "- 结论：基线文件读不出来，本次跳过比对（基线未被覆盖）；诊断本身完整，可人工看 Top 类别。"
			: "- 结论：⚠️ 解析没跑完，基线未记录也未比对（残缺结果不能进基线）。"
	}
	if (input.baselineMode === "record" || baseline?.mode === "record") {
		return "- 结论：本次只记录了基线，没有做比对；再跑一次（默认 baseline=auto）才开始判新增/消失。"
	}
	if (baseline?.mode === "compare") {
		if (baseline.newCount > 0) {
			return `- 结论：⚠️ 未通过——相对基线新增 ${baseline.newCount} 条（${baseline.newClassCount} 类），样本见下面基线段。`
		}
		if (input.sourceKind === "analysis-log") {
			return "- 结论：来源是 Analysis.log 尾部窗口（不完整），新增为 0 也**不能当作通过**。"
		}
		return "- 结论：✅ 相对基线无新增警告（消失项见基线段）。"
	}
	return "- 结论：本次 baseline=off，回显全量警告池，没有做比对。"
}

/** 审批卡片里基线动作的四种形态。 */
export type BaselineApprovalAction = "record-first" | "compare" | "recreate" | "off"

/**
 * 审批卡片的基线措辞（#320——此前 record 与首跑 auto 都写「与基线比对」，
 * 用户在审批时看不到「这次会写基线文件」这件事）。
 */
export function describeBaselineForApproval(action: BaselineApprovalAction): string {
	switch (action) {
		case "record-first":
			return "首次记录基线（写入扩展全局存储），本次不做比对"
		case "compare":
			return "与已有基线比对，只报新增/消失的警告"
		case "recreate":
			return "强制重建基线（覆盖旧基线，写入扩展全局存储）"
		case "off":
			return "不读写基线，回显全量警告池"
	}
}

export interface SelfTestEngineInfo {
	fileName: string
	filePath: string
	sizeBytes: number
}

function formatActionLine(action: SelfTestResult["actions"][number]): string {
	const flags = `settled=${action.settled} moved=${action.moved ?? "未知"}${action.retried ? " retried" : ""}${action.waitsPassed ? ` 连过WAIT×${action.waitsPassed}` : ""}`
	const state = action.state ? `；此后状态：${action.state}` : ""
	const notes = action.notes.length > 0 ? `；notes：${action.notes.join(" / ")}` : ""
	return `${action.step}. ${action.detail} → ${flags}${state}${notes}`
}

/** smoke / fuzz 自测报告（字段对齐 KB 33 §33.3；未稳定读数明确标 settled=false）。 */
export function formatSelfTestReport(engine: SelfTestEngineInfo, result: SelfTestResult): string {
	const sections: string[] = []
	const modeLabel =
		result.scenario === "smoke"
			? "smoke 自测（到达输入等待 → 有按钮点第一个，否则按 inputType 输入/按键）"
			: "fuzz 自测（按 seed 随机点击/输入/按键 N 步）"
	sections.push(
		[
			"## 引擎",
			`${engine.fileName}（${formatBytes(engine.sizeBytes)}）`,
			`路径：${engine.filePath.replace(/\\/g, "/")}`,
			`模式：${modeLabel}（--CliDebug；会推进剧情并可能写 sav）`,
			`耗时：${(result.durationMs / 1000).toFixed(1)} 秒`,
			`会话：PID ${result.pid ?? "未知"} · protocol ${result.protocol ?? "?"} · version ${result.version ?? "未知"}`,
		].join("\n"),
	)

	const verdict = result.ok
		? "- 结论：✅ 通过（到达输入等待、无致命错误、各步 settled=true 且进程正常）。"
		: "- 结论：⚠️ 未通过——看下面检查项里 FAIL 的条目；settled=false 是实时读而不是稳定回合，不能当成功。"
	const lines = [
		verdict,
		`- 到达输入等待：${result.reachedInputWait ? "是" : "否"}`,
		`- 致命错误：${result.fatal ?? "无"}`,
		`- 诊断：${result.diagnosticsTotal} 条${result.diagnosticsTotal > 0 ? `（末 ${result.diagnostics.length} 条见下）` : ""}`,
		`- 进程：${result.exited ? `已退出（退出码 ${result.exitCode ?? "无"}，killed=${result.killed}）` : "仍在运行"}`,
		`- 按钮：${result.buttonsSummary}`,
		formatWindowHideLine(result.windowHide),
	]
	if (result.state) {
		lines.push(`- 收尾实时状态（state 命令）：${formatStateSummary(result.state)}`)
	}
	if (result.waitsPassed && result.waitsPassed > 0) {
		lines.push(`- 连过纯 WAIT：${result.waitsPassed} 个（各步自动按 Enter 推进）`)
	}
	sections.push(`## 结果\n${lines.join("\n")}`)

	if (result.checks.length > 0) {
		sections.push(
			`## 检查项\n${result.checks.map((check) => `- [${check.ok ? "ok" : "FAIL"}] ${check.name}：${check.detail}`).join("\n")}`,
		)
	}
	if (result.actions.length > 0) {
		sections.push(`## 动作（末 ${result.actions.length} 步）\n${result.actions.map(formatActionLine).join("\n")}`)
	}
	if (result.answers && result.answers.length > 0) {
		// 答案序列（报告 44 §2.2 A1）：同 seed 重放法——BUG 报告把 seed 与它一起附上，按序重发即可复现同一路径
		sections.push(
			`## 答案序列（${result.answers.length} 条；复现 BUG 时把${result.scenario === "fuzz" ? ` seed 与` : ""}它一起附在报告里，按序重发给引擎即等价重放本场景）\n\`\`\`\n${result.answers.join("\n")}\n\`\`\``,
		)
	}
	if (result.notes.length > 0) {
		sections.push(`## Notes\n${result.notes.map((note) => `- ${note}`).join("\n")}`)
	}
	if (result.diagnostics.length > 0) {
		sections.push(
			`## 诊断样本（末 ${result.diagnostics.length} 条）\n${result.diagnostics.map((item) => `- ${item}`).join("\n")}`,
		)
	}
	if (result.logTail.trim()) {
		sections.push(`## 日志尾部（log 命令，读于本次运行收尾）\n\`\`\`\n${result.logTail}\n\`\`\``)
	}
	if (result.outTail.trim()) {
		sections.push(`## 引擎输出尾部\n\`\`\`\n${result.outTail}\n\`\`\``)
	}
	return sections.join("\n\n")
}

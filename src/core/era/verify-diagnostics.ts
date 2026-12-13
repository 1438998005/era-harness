import fs from "node:fs/promises"
import path from "node:path"
import { readTextFile } from "@eraharness/encoding/encoding"
import { parseDiagnosticLine } from "@eraharness/log/parser"

/**
 * 解析验证的诊断源（纯 Node，不 import vscode）。
 *
 * `--CliDebug` 解析模式下诊断有三个候选来源：
 * 1. **输出流**：`out` 事件逐行到达，全部诊断都在（本模块的聚合器在会话内边到边计数）；
 * 2. **`<引擎目录>/debug/console.log`**：完整控制台转储，无文件头、路径为绝对路径；
 *    但它在调试窗口关闭时才写出——引擎被强杀/崩溃时留下的是上一次的旧转储，
 *    必须核对 mtime 不早于本次启动（stale 判据与 Analysis.log 相同）。
 * 3. **`Analysis.log`**：显示缓冲的尾部窗口，只有最后约 9999 条，只作兜底。
 *
 * 聚合在「类别」粒度：身份 = 分类 + 级别 + 归一化文件 + 归一化消息。
 * 消息里内嵌的行号（如「函数@X已经被定义过(D:\...\B.ERB的552行)」）必须归一，
 * 否则在被引用文件上方插一行会把几千条旧警告误报成新增。
 */

/** 一个诊断类别（身份归一后的聚合条目）。 */
export interface DiagnosticClassEntry {
	kind: string
	severity: number
	/** 归一化文件：反斜杠→斜杠、剥工程根前缀、小写 */
	file: string
	/** 样本行号（首见；不参与身份，仅供显示） */
	line: number
	/** 归一化消息：工程根→`<root>`、行号→`N` */
	message: string
	count: number
}

/** 聚合结果：条数与类别清单（类别按稳定顺序排序）。 */
export interface AggregatedDiagnostics {
	total: number
	classes: DiagnosticClassEntry[]
}

/** 把文件路径归一为身份用形式：斜杠归一、剥工程根、小写。幂等。 */
export function normalizeDiagFile(file: string, gameRoot?: string): string {
	const slash = file.replace(/\\/g, "/")
	if (gameRoot) {
		const root = gameRoot.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
		const lower = slash.toLowerCase()
		if (lower === root) return ""
		if (lower.startsWith(`${root}/`)) return slash.slice(root.length + 1).toLowerCase()
	}
	return slash.toLowerCase()
}

/**
 * 把消息文本归一为身份用形式：工程根→`<root>`、`第N行`/`的N行`→`第N行`/`的N行`。
 * 幂等（重复归一结果不变）。
 */
export function normalizeDiagMessage(message: string, gameRoot?: string): string {
	let result = message
	if (gameRoot) {
		const slashNorm = gameRoot.replace(/\\/g, "/").replace(/\/+$/, "")
		const variants = new Set([gameRoot, slashNorm, gameRoot.replace(/\//g, "\\"), slashNorm.replace(/\//g, "\\")])
		for (const variant of variants) {
			if (!variant) continue
			const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
			result = result.replace(new RegExp(escaped, "gi"), "<root>")
		}
	}
	return result.replace(/第\d+行/g, "第N行").replace(/的\d+行/g, "的N行")
}

/** 诊断类别的身份键（verify-diagnostics 与 verify-baseline 共用同一实现）。 */
export function diagnosticIdentity(
	entry: Pick<DiagnosticClassEntry, "kind" | "severity" | "file" | "message">,
	gameRoot?: string,
): string {
	return [
		entry.kind,
		String(entry.severity),
		normalizeDiagFile(entry.file, gameRoot),
		normalizeDiagMessage(entry.message, gameRoot),
	].join("\u0000")
}

function compareEntries(a: DiagnosticClassEntry, b: DiagnosticClassEntry): number {
	return (
		a.file.localeCompare(b.file) ||
		b.count - a.count ||
		a.kind.localeCompare(b.kind) ||
		a.message.localeCompare(b.message) ||
		a.severity - b.severity
	)
}

/** 把一条结构化诊断聚合进 map（计数合并，样本取首见行号）。 */
function aggregateInto(
	map: Map<string, DiagnosticClassEntry>,
	diag: { kind: string; severity: number; file: string; line: number; message: string },
	gameRoot?: string,
): void {
	const entry: DiagnosticClassEntry = {
		kind: diag.kind,
		severity: diag.severity,
		file: normalizeDiagFile(diag.file, gameRoot),
		line: diag.line,
		message: normalizeDiagMessage(diag.message, gameRoot),
		count: 1,
	}
	const identity = diagnosticIdentity(entry, gameRoot)
	const existing = map.get(identity)
	if (existing) {
		existing.count += 1
	} else {
		map.set(identity, entry)
	}
}

function snapshotOf(map: Map<string, DiagnosticClassEntry>, total: number): AggregatedDiagnostics {
	return { total, classes: [...map.values()].sort(compareEntries) }
}

/**
 * 逐行聚合器：把引擎输出流（`out` 事件文本）边到边聚合成类别计数。
 * 非诊断行（正文、完成标志、字符画等）静默忽略。
 */
export function createDiagnosticSink(gameRoot?: string): {
	addLine: (text: string) => void
	addDiagnostic: (diag: { kind: string; severity: number; file: string; line: number; message: string }) => void
	snapshot: () => AggregatedDiagnostics
} {
	const map = new Map<string, DiagnosticClassEntry>()
	let total = 0
	return {
		addLine(text: string): void {
			const diag = parseDiagnosticLine(text)
			if (!diag) return
			total += 1
			aggregateInto(map, diag, gameRoot)
		},
		addDiagnostic(diag): void {
			total += 1
			aggregateInto(map, diag, gameRoot)
		},
		snapshot: () => snapshotOf(map, total),
	}
}

/** 把 parseLog 解析出的诊断列表聚合成类别计数（Analysis.log 路径用）。 */
export function aggregateParsedDiagnostics(
	diagnostics: ReadonlyArray<{ kind: string; severity: number; file: string; line: number; message: string }>,
	gameRoot?: string,
): AggregatedDiagnostics {
	const map = new Map<string, DiagnosticClassEntry>()
	for (const diag of diagnostics) {
		aggregateInto(map, diag, gameRoot)
	}
	return snapshotOf(map, diagnostics.length)
}

/** 一次 console.log 转储的解析结果。 */
export interface ConsoleLogDiagnostics {
	path: string
	mtimeMs: number
	/** mtime 早于本次启动 = 上一次运行留下的旧转储 */
	stale: boolean
	/** 超过 maxBytes 只读了前缀 */
	truncated: boolean
	diagnostics: AggregatedDiagnostics
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 读取并解析 `debug/console.log`。
 *
 * - 文件不存在返回 undefined（老引擎可能没有调试转储；进程退出与转储落盘之间的
 *   极小竞态用 retries 兜）。
 * - mtime 早于 startedAtMs 视为 stale：这是上一次的旧转储，**不解析**、诊断为空，
 *   调用方不得把它当本次结果。
 * - 截断按整行边界（readTextFile 保证），截断前的完整诊断全部计入。
 */
export async function collectConsoleLogDiagnostics(options: {
	consoleLogPath: string
	startedAtMs: number
	gameRoot?: string
	maxBytes?: number
	retries?: number
}): Promise<ConsoleLogDiagnostics | undefined> {
	const maxBytes = options.maxBytes ?? 48 * 1024 * 1024
	const retries = options.retries ?? 2
	let mtimeMs: number | undefined
	for (let attempt = 0; ; attempt++) {
		try {
			mtimeMs = (await fs.stat(options.consoleLogPath)).mtimeMs
			break
		} catch (error) {
			const code = (error as NodeJS.ErrnoException | undefined)?.code
			if (code !== "ENOENT" || attempt >= retries) return undefined
			await sleep(400)
		}
	}
	const stale = mtimeMs < options.startedAtMs
	if (stale) {
		return { path: options.consoleLogPath, mtimeMs, stale: true, truncated: false, diagnostics: { total: 0, classes: [] } }
	}
	const read = await readTextFile(options.consoleLogPath, { maxBytes })
	const sink = createDiagnosticSink(options.gameRoot)
	for (const line of read.text.split(/\r?\n/)) {
		sink.addLine(line)
	}
	return {
		path: options.consoleLogPath,
		mtimeMs,
		stale: false,
		truncated: read.truncated,
		diagnostics: sink.snapshot(),
	}
}

export type DiagnosticSourceKind = "stream" | "console-log" | "analysis-log"

/**
 * 来源选择：输出流与 console.log（非 stale）取条数多者；
 * 平手优先输出流（它一定属于本次会话）；两者都为空才退回 Analysis.log
 * （报告层会把 analysis-log 标注为「不完整，只有尾部窗口」）。
 */
export function chooseDiagnosticSource(inputs: {
	stream?: AggregatedDiagnostics
	consoleLog?: ConsoleLogDiagnostics
	analysisLog?: AggregatedDiagnostics
}): { kind: DiagnosticSourceKind; diagnostics: AggregatedDiagnostics } {
	const candidates: Array<{ kind: DiagnosticSourceKind; diagnostics: AggregatedDiagnostics }> = []
	const stream = inputs.stream
	if (stream && stream.total > 0) candidates.push({ kind: "stream", diagnostics: stream })
	const consoleDump = inputs.consoleLog
	if (consoleDump && !consoleDump.stale && consoleDump.diagnostics.total > 0) {
		candidates.push({ kind: "console-log", diagnostics: consoleDump.diagnostics })
	}
	const analysis = inputs.analysisLog
	if (analysis && analysis.total > 0) candidates.push({ kind: "analysis-log", diagnostics: analysis })
	if (candidates.length > 0) {
		// 稳定排序 + push 顺序即优先序：条数相同时保留先入的 stream
		candidates.sort((a, b) => b.diagnostics.total - a.diagnostics.total)
		return candidates[0]
	}
	return { kind: "analysis-log", diagnostics: inputs.analysisLog ?? { total: 0, classes: [] } }
}

/** console.log 在引擎目录下的固定位置。 */
export function consoleLogPathFor(engineDir: string): string {
	return path.join(engineDir, "debug", "console.log")
}

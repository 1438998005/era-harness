import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { type AggregatedDiagnostics, type DiagnosticClassEntry, diagnosticIdentity } from "./verify-diagnostics"

/**
 * 解析验证的基线（纯 Node，不 import vscode）。
 *
 * 真实工程的存量警告以万计（4.981 实测 6.5 万条 / 1.4 万类），每次把全量报一遍
 * 没有信息量；基线记录「已知状态」，之后只报新增与消失的类别——这才是
 * 「我这次改动有没有引入新错误」的直接答案。
 *
 * 身份与归一化复用 verify-diagnostics（verify-baseline 与聚合器必须用同一套身份）。
 */

export type BaselineMode = "auto" | "record" | "off"

/** 基线的归属上下文：三者共同决定基线文件名。 */
export interface BaselineContext {
	/** 原始工程根（不是临时目录；用于键与路径归一） */
	gameRoot: string
	/** 引擎文件名（basename） */
	engineFile: string
	/** 解析目标（绝对路径） */
	parseTarget: string
}

/** 落盘的基线文件。 */
export interface BaselineFile {
	version: 1
	createdAt: string
	gameRoot: string
	engineFile: string
	parseTarget: string
	/** 类别数（entries.length 的冗余字段，校验用） */
	classCount: number
	/** 诊断总条数 */
	diagnosticCount: number
	entries: DiagnosticClassEntry[]
}

/** 一次记录/比对的结果。 */
export interface BaselineComparison {
	mode: "record" | "compare" | "skipped" | "failed"
	/** 本次是否写入了基线 */
	created: boolean
	/** auto 模式下因基线缺失/损坏而重建 */
	recreated?: boolean
	/** skipped 的原因：incomplete=解析没跑完（残缺数据不进基线）／unreadable=基线文件读不出来（≠损坏，不覆盖） */
	skipReason?: "incomplete" | "unreadable"
	newCount: number
	removedCount: number
	unchangedCount: number
	/** 新增/消失的类别数（样本是截断的，类别数始终完整） */
	newClassCount: number
	removedClassCount: number
	/** 新增类别样本（截断；计数是完整的） */
	newSamples: DiagnosticClassEntry[]
	/** 消失类别样本（截断） */
	removedSamples: DiagnosticClassEntry[]
	currentClassCount: number
	currentTotal: number
	baselineClassCount?: number
	/** 两侧类别重合不足一半且基线足够大 → 多半是更新游戏/切换工程，提示重建 */
	driftSuspected?: boolean
	/** 读取/写入失败的原因 */
	error?: string
}

const NEW_SAMPLE_LIMIT = 20
const REMOVED_SAMPLE_LIMIT = 10
/** 类别数达到该值才做漂移判定（小基线的比例波动没有意义） */
const DRIFT_MIN_CLASSES = 100
/** 两侧重合类别占比低于该值视为漂移 */
const DRIFT_RATIO = 0.5

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

/** 基线键：sha256(工程根|引擎文件名|解析目标) 前 16 位。任一变化即换键，互不覆盖。 */
export function baselineKey(context: BaselineContext): string {
	const norm = (value: string) => value.replace(/\\/g, "/").toLowerCase()
	const material = `${norm(context.gameRoot)}|${path.basename(context.engineFile).toLowerCase()}|${norm(context.parseTarget)}`
	return createHash("sha256").update(material).digest("hex").slice(0, 16)
}

/** 基线文件的完整路径。 */
export function baselinePathFor(dir: string, context: BaselineContext): string {
	return path.join(dir, `${baselineKey(context)}.json`)
}

/** 由聚合结果构造基线文件（entries 已归一化，直接落盘）。 */
export function buildBaselineFile(
	current: AggregatedDiagnostics,
	context: BaselineContext,
	createdAt = new Date().toISOString(),
): BaselineFile {
	return {
		version: 1,
		createdAt,
		gameRoot: context.gameRoot,
		engineFile: context.engineFile,
		parseTarget: context.parseTarget,
		classCount: current.classes.length,
		diagnosticCount: current.total,
		entries: current.classes,
	}
}

/** 比对当前聚合与已存基线：按类别身份对计数做差。 */
export function diffBaseline(current: AggregatedDiagnostics, baseline: BaselineFile): BaselineComparison {
	const before = new Map<string, DiagnosticClassEntry>()
	for (const entry of baseline.entries) {
		before.set(diagnosticIdentity(entry, baseline.gameRoot), entry)
	}
	const after = new Map<string, DiagnosticClassEntry>()
	for (const entry of current.classes) {
		after.set(diagnosticIdentity(entry, baseline.gameRoot), entry)
	}

	const newSamples: DiagnosticClassEntry[] = []
	const removedSamples: DiagnosticClassEntry[] = []
	let newCount = 0
	let removedCount = 0
	let unchangedCount = 0
	let unchangedClassCount = 0
	let newClassCount = 0
	let removedClassCount = 0

	for (const [identity, entry] of after) {
		const previous = before.get(identity)
		const previousCount = previous?.count ?? 0
		const delta = entry.count - previousCount
		if (delta > 0) {
			newCount += delta
			newClassCount += 1
			if (newSamples.length < NEW_SAMPLE_LIMIT) newSamples.push({ ...entry, count: delta })
		}
		if (previousCount > 0) {
			unchangedCount += Math.min(entry.count, previousCount)
			unchangedClassCount += 1
		}
	}
	for (const [identity, entry] of before) {
		const currentCount = after.get(identity)?.count ?? 0
		const removed = entry.count - currentCount
		if (removed > 0) {
			removedCount += removed
			removedClassCount += 1
			if (removedSamples.length < REMOVED_SAMPLE_LIMIT) removedSamples.push({ ...entry, count: removed })
		}
	}

	const comparison: BaselineComparison = {
		mode: "compare",
		created: false,
		newCount,
		removedCount,
		unchangedCount,
		newClassCount,
		removedClassCount,
		newSamples,
		removedSamples,
		currentClassCount: current.classes.length,
		currentTotal: current.total,
		baselineClassCount: baseline.classCount,
	}
	if (baseline.classCount >= DRIFT_MIN_CLASSES && unchangedClassCount / baseline.classCount < DRIFT_RATIO) {
		comparison.driftSuspected = true
	}
	return comparison
}

/**
 * 读取基线。缺失返回 `{}`（既无 data 也无 error，auto 据此决定首次记录）；
 * 内容损坏（JSON/结构无效）返回 error；读不出来（被占用/无权限等，非 ENOENT）
 * 返回 error + `unreadable: true`——**读不出 ≠ 损坏**，调用方不得据此覆盖基线。
 */
export async function loadBaseline(filePath: string): Promise<{ data?: BaselineFile; error?: string; unreadable?: boolean }> {
	let text: string
	try {
		text = await fs.readFile(filePath, "utf8")
	} catch (error) {
		if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return {}
		return { error: `读取基线失败：${errorText(error)}`, unreadable: true }
	}
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch (error) {
		return { error: `解析基线失败：${errorText(error)}` }
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		// null/数组/数字在下面的字段访问会直接 TypeError（#319），先收口为「损坏」
		return { error: "基线格式无效（内容不是 JSON 对象）" }
	}
	const data = parsed as Partial<BaselineFile>
	if (data.version !== 1 || !Array.isArray(data.entries)) {
		return { error: "基线格式无效（version/entries 不匹配）" }
	}
	const entries: DiagnosticClassEntry[] = []
	for (const entry of data.entries) {
		const candidate = entry as Partial<DiagnosticClassEntry>
		if (
			typeof candidate?.kind !== "string" ||
			typeof candidate.severity !== "number" ||
			typeof candidate.file !== "string" ||
			typeof candidate.line !== "number" ||
			typeof candidate.message !== "string" ||
			typeof candidate.count !== "number"
		) {
			return { error: "基线格式无效（条目字段缺失）" }
		}
		entries.push({
			kind: candidate.kind,
			severity: candidate.severity,
			file: candidate.file,
			line: candidate.line,
			message: candidate.message,
			count: candidate.count,
		})
	}
	return {
		data: {
			version: 1,
			createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
			gameRoot: typeof data.gameRoot === "string" ? data.gameRoot : "",
			engineFile: typeof data.engineFile === "string" ? data.engineFile : "",
			parseTarget: typeof data.parseTarget === "string" ? data.parseTarget : "",
			classCount: typeof data.classCount === "number" ? data.classCount : entries.length,
			diagnosticCount:
				typeof data.diagnosticCount === "number"
					? data.diagnosticCount
					: entries.reduce((sum, entry) => sum + entry.count, 0),
			entries,
		},
	}
}

export interface BaselineWriteDeps {
	/** 测试注入点：默认 fs.rename */
	rename?: (from: string, to: string) => Promise<void>
}

/** 原子写基线：临时文件 + 改名；目录不存在则先建；失败清掉临时文件再抛。 */
export async function saveBaseline(filePath: string, data: BaselineFile, deps?: BaselineWriteDeps): Promise<void> {
	const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
	try {
		// 基线目录（扩展全局存储下的 verify-baselines/）不随扩展创建，首次记录时按需建
		await fs.mkdir(path.dirname(filePath), { recursive: true })
		await fs.writeFile(tmp, JSON.stringify(data), "utf8")
		await (deps?.rename ?? fs.rename)(tmp, filePath)
	} catch (error) {
		await fs.rm(tmp, { force: true }).catch(() => undefined)
		throw error
	}
}

/** 零值比较结果（record / skipped / failed 共用：本次没有可比对的差量）。 */
function zeroComparison(current: AggregatedDiagnostics) {
	return {
		newCount: 0,
		removedCount: 0,
		unchangedCount: 0,
		newClassCount: 0,
		removedClassCount: 0,
		newSamples: [] as DiagnosticClassEntry[],
		removedSamples: [] as DiagnosticClassEntry[],
		currentClassCount: current.classes.length,
		currentTotal: current.total,
	}
}

/**
 * 跳过基线处理的结果。两种原因：
 * - `incomplete`：解析没跑完（超时/崩溃/被中止）——残缺数据既不能当基线也不能判新增，
 *   记进去会让之后每次完整运行都误报「新增」（#317）；
 * - `unreadable`：基线文件读不出来（被占用/无权限/目录未配置）——覆盖会毁掉用户积累的
 *   基线，宁可本次不比对。
 */
export function skippedBaseline(
	reason: "incomplete" | "unreadable",
	current: AggregatedDiagnostics,
	error?: string,
): BaselineComparison {
	return {
		mode: "skipped",
		created: false,
		skipReason: reason,
		...(error !== undefined ? { error } : {}),
		...zeroComparison(current),
	}
}

/**
 * `applyBaseline` 的「永不抛」包装：基线写盘失败（目录建不了/写不进/改名失败）只降级为
 * `mode: "failed"` + error，绝不向上抛——解析本身已经跑完，诊断主结果不能被基线环节吞掉（#318）。
 */
export async function tryApplyBaseline(options: Parameters<typeof applyBaseline>[0]): Promise<BaselineComparison> {
	try {
		return await applyBaseline(options)
	} catch (error) {
		return { mode: "failed", created: false, error: `基线写入失败：${errorText(error)}`, ...zeroComparison(options.current) }
	}
}

/**
 * 按 auto / record 语义落一次基线。
 *
 * - `record`：无条件重建基线；
 * - `auto`：无基线 → 记录（created）；基线读不出来 → 跳过（skipped/unreadable，不覆盖）；
 *   基线损坏 → 重建（recreated，error 带原因）；基线可用 → 比对。
 * `off` 不进入本函数（调用方跳过）。写盘失败由 tryApplyBaseline 收口为 failed。
 */
export async function applyBaseline(options: {
	mode: "auto" | "record"
	path: string
	current: AggregatedDiagnostics
	context: BaselineContext
	deps?: BaselineWriteDeps
}): Promise<BaselineComparison> {
	const zero = zeroComparison(options.current)
	if (options.mode === "record") {
		await saveBaseline(options.path, buildBaselineFile(options.current, options.context), options.deps)
		return { mode: "record", created: true, ...zero }
	}
	const loaded = await loadBaseline(options.path)
	if (loaded.error !== undefined) {
		if (loaded.unreadable) {
			// 读不出来（被占用/无权限）：覆盖会把用户积累的基线毁掉，本次跳过比对（#317 口径裁定）
			return { mode: "skipped", created: false, skipReason: "unreadable", error: loaded.error, ...zero }
		}
		// 基线损坏：重建而不是让后续每次比对都失败
		await saveBaseline(options.path, buildBaselineFile(options.current, options.context), options.deps)
		return { mode: "record", created: true, recreated: true, error: loaded.error, ...zero }
	}
	if (loaded.data === undefined) {
		// 首次运行：记录现状
		await saveBaseline(options.path, buildBaselineFile(options.current, options.context), options.deps)
		return { mode: "record", created: true, ...zero }
	}
	return diffBaseline(options.current, loaded.data)
}

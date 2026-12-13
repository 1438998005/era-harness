/**
 * 解析验证报告（verify-report）与接线的回归测试。
 *
 * 核心不变式：
 * 1. 「诊断」段如实标注来源——退回 Analysis.log 时必须写出「不完整」，
 *    过期的 Analysis.log / console.log 必须点名，不得让模型把旧文件当本次结果。
 * 2. 「基线」段：记录 / 一致 / 新增三种形态各自可判读；新增样本按文件分组、
 *    截断时给出完整类别数；漂移时提示重建。
 * 3. 接线：`baseline` 参数在 XML 白名单（toolParamNames）与提示词 spec 里都存在，
 *    缺一处模型就传不进来。
 */

import assert from "node:assert/strict"
import test from "node:test"
import { toolParamNames } from "../../src/core/assistant-message/index"
import { type BaselineComparison, type BaselineFile, diffBaseline } from "../../src/core/era/verify-baseline"
import { createDiagnosticSink } from "../../src/core/era/verify-diagnostics"
import {
	describeBaselineForApproval,
	formatBaselineSection,
	formatDiagnosticsSection,
	formatVerdictLine,
} from "../../src/core/era/verify-report"
import { readRaw } from "./source-probe"

const GAME_ROOT = "D:\\proj\\game"

function sinkOf(lines: string[]) {
	const sink = createDiagnosticSink(GAME_ROOT)
	for (const line of lines) sink.addLine(line)
	return sink.snapshot()
}

const WARN = (file: string, line: number, message = "%%中的表达式结果不是字符串") =>
	`警告Lv2:${GAME_ROOT}\\ERB\\${file}:第${line}行:${message}`

function baselineOf(entries: BaselineFile["entries"]): BaselineFile {
	return {
		version: 1,
		createdAt: "2026-12-12T00:00:00.000Z",
		gameRoot: GAME_ROOT,
		engineFile: "engine.exe",
		parseTarget: `${GAME_ROOT}\\ERB`,
		classCount: entries.length,
		diagnosticCount: entries.reduce((sum, entry) => sum + entry.count, 0),
		entries,
	}
}

/** 便捷构造：零值比较结果 + 覆盖字段（skipped/failed 用例用） */
function zeroCmp(over: Partial<BaselineComparison>): BaselineComparison {
	return {
		mode: "compare",
		created: false,
		newCount: 0,
		removedCount: 0,
		unchangedCount: 0,
		newClassCount: 0,
		removedClassCount: 0,
		newSamples: [],
		removedSamples: [],
		currentClassCount: 0,
		currentTotal: 0,
		...over,
	}
}

// —— 诊断段 ——

test("诊断段：输出流来源给出来源、规模、级别分布与 Top 类别", () => {
	const text = formatDiagnosticsSection({
		source: {
			kind: "stream",
			diagnostics: sinkOf([
				WARN("A.ERB", 141),
				WARN("A.ERB", 143),
				`警告Lv1:${GAME_ROOT}\\ERB\\B.ERB:第7行:无法解析的标识符"x"`,
			]),
		},
	})
	assert.match(text, /^## 诊断/)
	assert.match(text, /来源：引擎输出流/)
	assert.match(text, /规模：3 条（2 类）/)
	assert.match(text, /级别分布：Lv1 1／Lv2 2/)
	assert.match(text, /条数最多的类别/)
	assert.match(text, /×2 \[Lv2 percent-expr-not-string\]/)
})

test("诊断段：退回 Analysis.log 时标注不完整，过期文件点名警告", () => {
	const text = formatDiagnosticsSection({
		source: { kind: "analysis-log", diagnostics: sinkOf([WARN("A.ERB", 1)]) },
		analysisLog: { path: "D:\\game\\Analysis.log", stale: true, truncated: false, byteLength: 1024 * 1024 },
		consoleLog: { path: "D:\\game\\debug\\console.log", stale: true, truncated: false },
	})
	assert.match(text, /Analysis\.log（⚠️ 不完整/)
	assert.match(text, /上一次解析留下的旧文件/)
	assert.match(text, /console\.log 是上一次运行留下的旧转储/)
	// 断言两条日志备注互相独立出现，防止「有 stale console.log 就吞掉 Analysis 备注」的回归
	assert.match(text, /Analysis\.log：D:\/game\/Analysis\.log/)
})

// —— 基线段 ——

test("基线段：记录形态给出类别/条数与下一步指引", () => {
	const text = formatBaselineSection({
		mode: "record",
		created: true,
		newCount: 0,
		removedCount: 0,
		unchangedCount: 0,
		newClassCount: 0,
		removedClassCount: 0,
		newSamples: [],
		removedSamples: [],
		currentClassCount: 1837,
		currentTotal: 9999,
	})
	assert.match(text, /已记录基线：1837 类 \/ 9999 条/)
	assert.match(text, /下次运行改为只报新增与消失/)
	assert.match(text, /^## 基线/)
})

test("基线段：对比一致时无新增样本段；有新增时按文件分组并给完整类别数", () => {
	const baseline = baselineOf([
		{
			kind: "percent-expr-not-string",
			severity: 2,
			file: "erb/a.erb",
			line: 1,
			message: "%%中的表达式结果不是字符串",
			count: 2,
		},
	])
	const same = diffBaseline(sinkOf([WARN("A.ERB", 141), WARN("A.ERB", 143)]), baseline)
	const sameText = formatBaselineSection(same)
	assert.match(sameText, /新增 0 条（0 类）/)
	assert.match(sameText, /未变 2 条/)
	assert.doesNotMatch(sameText, /### 新增样本/)

	const drifted = diffBaseline(
		sinkOf([
			WARN("A.ERB", 141),
			WARN("NEW1.ERB", 10),
			WARN("NEW1.ERB", 12),
			WARN("NEW2.ERB", 20, "case的议论型selectcase一致吗"),
			`警告Lv1:${GAME_ROOT}\\ERB\\NEW3.ERB:第1行:无法解析的标识符"NEW"`,
		]),
		baseline,
	)
	const driftedText = formatBaselineSection(drifted)
	assert.match(driftedText, /新增 4 条（3 类）/)
	assert.match(driftedText, /### 新增样本/)
	assert.match(driftedText, /- erb\/new1\.erb/)
	assert.match(driftedText, /×2 \[Lv2 percent-expr-not-string\]/)
	assert.match(driftedText, /消失样本/)
})

test("基线段：漂移提示与重建建议；off（undefined）返回空串", () => {
	const drifted: BaselineComparison = {
		mode: "compare",
		created: false,
		newCount: 5000,
		removedCount: 6000,
		unchangedCount: 10,
		newClassCount: 900,
		removedClassCount: 950,
		newSamples: [],
		removedSamples: [],
		currentClassCount: 910,
		currentTotal: 5010,
		baselineClassCount: 960,
		driftSuspected: true,
	}
	const text = formatBaselineSection(drifted)
	assert.match(text, /多半是更新了游戏或切换了解析目标/)
	assert.match(text, /baseline=record/)

	assert.equal(formatBaselineSection(undefined), "")
})

// —— 接线 ——

test("接线：baseline 在 toolParamNames 白名单与 era_verify 提示词 spec 里都存在", () => {
	assert.ok(
		(toolParamNames as readonly string[]).includes("baseline"),
		"XML 协议只解析 toolParamNames 里登记过的参数名，缺登记模型传了也收不到",
	)
	const promptSource = readRaw("src/core/prompts/system-prompt/tools/era_verify.ts")
	assert.match(promptSource, /name: "baseline"/, "提示词 spec 必须声明 baseline 参数")
})

// —— 审查批 #317–#320：skipped / failed 段、结论行、提示语开关、审批四态 ——

test("基线段：skipped（没跑完 / 读不出）与 failed 各给出可判读的状态与原因", () => {
	const incomplete = formatBaselineSection(zeroCmp({ mode: "skipped", skipReason: "incomplete" }))
	assert.match(incomplete, /解析没跑完/)
	assert.match(incomplete, /未记录也未比对/)
	assert.match(incomplete, /不能当基线/)

	const unreadable = formatBaselineSection(
		zeroCmp({ mode: "skipped", skipReason: "unreadable", error: "读取基线失败：EACCES" }),
	)
	assert.match(unreadable, /读不出来/)
	assert.match(unreadable, /跳过比对/)
	assert.match(unreadable, /未被覆盖/)
	assert.match(unreadable, /EACCES/)

	const failed = formatBaselineSection(zeroCmp({ mode: "failed", error: "基线写入失败：ENOTDIR" }))
	assert.match(failed, /基线环节出错/)
	assert.match(failed, /诊断.*不受影响/)
	assert.match(failed, /ENOTDIR/)
})

test("结论行：八种形态各说对话（#320）", () => {
	// ① 没跑完 → 无法判定（哪怕基线已 skipped/incomplete）
	assert.match(
		formatVerdictLine({
			completionSeen: false,
			sourceKind: "stream",
			baselineMode: "auto",
			baseline: zeroCmp({ mode: "skipped", skipReason: "incomplete" }),
		}),
		/无法判定/,
	)
	// ② 基线失败 → 未做基线处理，但诊断完整
	assert.match(
		formatVerdictLine({
			completionSeen: true,
			sourceKind: "stream",
			baselineMode: "auto",
			baseline: zeroCmp({ mode: "failed", error: "x" }),
		}),
		/未做基线处理/,
	)
	// ③ record → 只记录未比对
	assert.match(
		formatVerdictLine({
			completionSeen: true,
			sourceKind: "stream",
			baselineMode: "record",
			baseline: zeroCmp({ mode: "record", created: true }),
		}),
		/只记录了基线/,
	)
	// ④ compare 新增>0 → 未通过
	const failed = formatVerdictLine({
		completionSeen: true,
		sourceKind: "stream",
		baselineMode: "auto",
		baseline: zeroCmp({ mode: "compare", newCount: 3, newClassCount: 2 }),
	})
	assert.match(failed, /未通过/)
	assert.match(failed, /3 条（2 类）/)
	// ⑤ compare 0 但来源是 analysis-log → 不能当作通过
	assert.match(
		formatVerdictLine({
			completionSeen: true,
			sourceKind: "analysis-log",
			baselineMode: "auto",
			baseline: zeroCmp({ mode: "compare" }),
		}),
		/不能当作通过/,
	)
	// ⑥ compare 0 + 完整来源 → 通过
	assert.match(
		formatVerdictLine({
			completionSeen: true,
			sourceKind: "stream",
			baselineMode: "auto",
			baseline: zeroCmp({ mode: "compare" }),
		}),
		/无新增/,
	)
	// ⑦ off → 没做比对
	assert.match(formatVerdictLine({ completionSeen: true, sourceKind: "stream", baselineMode: "off" }), /没有做比对/)
	// ⑧ skipped/unreadable → 跳过比对且基线未被覆盖
	assert.match(
		formatVerdictLine({
			completionSeen: true,
			sourceKind: "stream",
			baselineMode: "auto",
			baseline: zeroCmp({ mode: "skipped", skipReason: "unreadable" }),
		}),
		/未被覆盖/,
	)
})

test("诊断段：baselineCompared=false 时不得指向不存在的基线段（#320）", () => {
	const text = formatDiagnosticsSection({
		source: { kind: "stream", diagnostics: sinkOf([WARN("A.ERB", 1)]) },
		baselineCompared: false,
	})
	assert.doesNotMatch(text, /基线对比里的新增项/)
	// 默认（undefined，有基线段）仍保留指引
	const withBaseline = formatDiagnosticsSection({ source: { kind: "stream", diagnostics: sinkOf([WARN("A.ERB", 1)]) } })
	assert.match(withBaseline, /基线对比里的新增项/)
})

test("审批文案：四态各说对话，写盘动作如实告知（#320）", () => {
	assert.match(describeBaselineForApproval("record-first"), /首次记录基线/)
	assert.match(describeBaselineForApproval("record-first"), /全局存储/)
	assert.match(describeBaselineForApproval("compare"), /比对/)
	assert.match(describeBaselineForApproval("recreate"), /重建/)
	assert.match(describeBaselineForApproval("recreate"), /覆盖/)
	assert.match(describeBaselineForApproval("off"), /不读写基线|回显全量/)
})

/**
 * 启动观察（boot）报告（报告 43 §5.1 P0-1 / P0-2 / A1、A2、A4）。
 *
 * 关键语义：取完 `log` 之后必须再做一次实时 `state` 复核——
 * - 报告写「此刻状态」时引用的是**终态复核**（state 命令）而不是取 log 前的旧事件；
 * - 写「是否已移动」（moved）回答「引擎是不是已经推进/切状态了」；
 * - 没稳定在输入等待时按 `settled=false` 的实时读措辞展示，并提示先再读一次，
 *   绝不把超时读数说成「启动流程走完了」；
 * - `log` 文本与 stdout 尾部注明产生时刻/来源（早于终态复核），防止模型当此刻。
 */

import { formatBytes } from "@shared/content-limits"
import type { BootWatchResult } from "./clidebug"
import { formatStateSummary } from "./clidebug-proto"
import { OUTPUT_BUDGETS } from "./output-budget"
import { stampReading } from "./reading-stamp"
import { formatWindowHideLine } from "./window"

export interface BootEngineInfo {
	fileName: string
	filePath: string
	sizeBytes: number
}

const MAX_DIALOG_SAMPLES = 10

function tail(text: string, maxChars: number): string {
	const condensed = text.replace(/\n{3,}/g, "\n\n").trimEnd()
	if (condensed.length <= maxChars) {
		return condensed
	}
	return `……（前面已略）\n${condensed.slice(-maxChars)}`
}

/** 「此刻状态 + 是否已移动」两行（终态复核语义）。导出供测试断言。 */
export function describeBootFinalState(result: BootWatchResult): string[] {
	const lines: string[] = []
	if (result.finalState) {
		lines.push(`- 此刻状态（取完 log 后实时 state）：${formatStateSummary(result.finalState)}`)
		lines.push(
			`- 读数时刻：${stampReading({ source: "state 命令（本次运行，终态复核）", atMs: result.finalState.atMs, stale: false }).label}`,
		)
	} else {
		lines.push(
			`- 此刻状态：未能读到（${result.finalStateNote ?? "引擎已退出或 state 请求失败"}）——上面「最后状态」是取 log 前的旧事件，不是此刻状态`,
		)
	}
	if (result.moved === true) {
		lines.push("- 是否已移动：是——取 log 前的状态与终态复核不同（引擎在推进/已切状态）")
	} else if (result.moved === false) {
		lines.push("- 是否已移动：否——取 log 前与终态复核一致")
	} else {
		lines.push("- 是否已移动：无法比较（缺少可比对的基线状态或终态）——不要把旧状态当此刻")
	}
	return lines
}

export function formatBootResult(engine: BootEngineInfo, result: BootWatchResult): string {
	const sections: string[] = []

	sections.push(
		[
			"## 引擎",
			`${engine.fileName}（${formatBytes(engine.sizeBytes)}）`,
			`路径：${engine.filePath.replace(/\\/g, "/")}`,
			"模式：启动观察（--CliDebug，完整启动到标题画面）",
			`耗时：${(result.durationMs / 1000).toFixed(1)} 秒`,
		].join("\n"),
	)

	const bootLines: string[] = []
	if (result.settled) {
		bootLines.push("- 引擎已走到**输入等待**并确认稳定（settled=true）。")
	} else if (result.reachedInputWait) {
		bootLines.push(
			"- ⚠️ 收到过输入等待事件，但终态复核没有确认稳定（settled=false）：下面按**实时读**展示，不是稳定回合——先再读一次（或加大 timeout_seconds）再判断。",
		)
	} else {
		bootLines.push(
			"- ⚠️ 等待超时，没有看到输入等待事件——引擎可能停在加载中、报错对话框或直接崩溃。下面是实时读到的状态，**不是稳定回合**；先再读一次（或加大 timeout_seconds），并看下面的控制台内容。",
		)
	}
	if (result.stateName) {
		bootLines.push(`- 取 log 前最后一次 state 事件：${result.stateName}`)
	}
	bootLines.push(...describeBootFinalState(result))
	bootLines.push(
		`- 结束方式：${result.endedBy === "quit" ? "干净退出（quit，日志已刷盘）" : result.endedBy === "exit" ? `自行退出（退出码 ${result.exitCode ?? "无"}）` : result.endedBy === "killed" ? "超时强杀（不会保存进度）" : "引擎进程启动失败"}`,
	)
	bootLines.push(formatWindowHideLine(result.windowHide))
	sections.push(`## 结果\n${bootLines.join("\n")}`)

	if (result.dialogs.length > 0) {
		const dialogLines = result.dialogs
			.slice(0, MAX_DIALOG_SAMPLES)
			.map((dialog) => `- [${dialog.title ?? dialog.dialog ?? "对话框"}] ${(dialog.text ?? "").trim()}`)
		sections.push(
			`## 模态对话框（${result.dialogs.length} 个）\n这是 GUI 下会弹窗卡死的东西，**最可靠的出错信号**：\n${dialogLines.join("\n")}`,
		)
	}

	const consoleSections: string[] = []
	if (result.logText?.trim()) {
		const stamp = stampReading(
			{
				source: "log 命令（本次运行取回，早于上方终态复核）",
				atMs: result.logAtMs ?? result.finalState?.atMs,
				stale: false,
			},
			Date.now(),
		)
		consoleSections.push(
			`### 控制台缓冲尾部（log 命令，窗口里被字符画刷掉的报错也在这里）\n读数说明：${stamp.label}——它是**取 log 那一刻**的缓冲，不是此刻状态。\n\`\`\`\n${tail(result.logText, OUTPUT_BUDGETS.consoleTailChars)}\n\`\`\``,
		)
	} else if (result.reachedInputWait) {
		consoleSections.push("### 控制台缓冲\nlog 命令没有返回内容（缓冲为空或请求失败），只有 out 流可用。")
	}
	if (result.outText.trim()) {
		consoleSections.push(`### stdout 输出尾部\n\`\`\`\n${tail(result.outText, OUTPUT_BUDGETS.outTailChars)}\n\`\`\``)
	}
	if (consoleSections.length > 0) {
		sections.push(`## 控制台\n${consoleSections.join("\n\n")}`)
	}

	return sections.join("\n\n")
}

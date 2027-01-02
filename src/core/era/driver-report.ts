/**
 * era_drive 的报告格式化（纯函数，报告 43 §5.1 P2 / P0-2 / P1-2）。
 * 每段都带读数时刻/来源注记；未稳定（settled=false）与旧读数都如实标注。
 */

import { formatButtonsSummary, formatStateSummary, formatWaitingDescription } from "./clidebug-proto"
import type { EngineNotice } from "./driver-engine"
import type { DriverSessionSummary, DriverStopResult } from "./driver-registry"
import type { DriverActResult, DriverLogRead, DriverSyncResult } from "./driver-session"
import { stampReading } from "./reading-stamp"
import { formatWindowHideLine, type WindowHideResult } from "./window"

function stampLine(source: string, atMs: number | undefined, stale?: boolean): string {
	return stampReading({ source, atMs, stale }).label
}

function formatNotices(notices: readonly EngineNotice[]): string[] {
	if (notices.length === 0) {
		return []
	}
	return notices.map((notice) =>
		notice.kind === "wait"
			? `- wait 事件：inputType=${notice.inputType ?? "未知"}`
			: `- dialog 事件：[${notice.title ?? "对话框"}] ${(notice.text ?? "").trim()}`,
	)
}

export function formatDriveStartReport(summary: DriverSessionSummary, exePath: string, windowHide?: WindowHideResult): string {
	return [
		"## 驱动会话已启动",
		`- 会话 ID：${summary.id}（后续调用用 session=${summary.id}；省略则用当前任务最新的会话）`,
		`- 引擎：${summary.engineFile}（PID ${summary.pid ?? "未知"}）`,
		`- 路径：${exePath.replace(/\\/g, "/")}`,
		`- 启动时刻：${stampLine("驱动会话启动", summary.startedAt, false)}`,
		formatWindowHideLine(windowHide),
		"",
		"下一步：action=sync 只读当前状态/画面/按钮（不按键、不耗回合）；`action=act op=key|input|click` 发送输入（每次动作后自动实时 state 复核并报告 moved/settled）；action=stop 结束会话。",
	].join("\n")
}

export function formatDriveSyncReport(result: DriverSyncResult): string {
	const lines = ["## 当前状态（只读同步，不按键、不消耗回合）"]
	if (result.state) {
		lines.push(`- 此刻状态：${formatStateSummary(result.state)}`)
		lines.push(`- 读数时刻：${stampLine("state 命令（本次调用实时读）", result.stateAtMs, false)}`)
	} else {
		lines.push(`- 此刻状态：读取失败（${result.stateError ?? "没有 state 读数"}）`)
	}
	if (result.screenError) {
		lines.push(`- 画面读取失败：${result.screenError}`)
	}
	lines.push(
		`- 按钮（${result.buttons.length} 个）：${formatButtonsSummary(result.buttons)}${result.buttonsError ? `（读取失败：${result.buttonsError}）` : ""}`,
	)
	if (result.waiting) {
		lines.push(`- 等待：${result.waiting}`)
	}
	const replayed = formatNotices(result.replayed)
	if (replayed.length > 0) {
		lines.push("- 回放上次未领取的事件：", ...replayed)
	}
	const sections = [lines.join("\n")]
	sections.push(
		`### 画面（screen，读数时刻：${stampLine("screen 命令（本次调用实时读）", result.screenAtMs, false)}；共 ${result.screen.lineCount} 行）\n\`\`\`\n${result.screen.text || "（空画面）"}\n\`\`\``,
	)
	return sections.join("\n\n")
}

export function formatDriveActReport(result: DriverActResult): string {
	const lines = ["## 动作结果"]
	lines.push(`- 动作：${result.detail}`)
	if (result.actionError) {
		lines.push(`- ⚠️ 动作请求失败：${result.actionError}（下面仍给出实时读）`)
	}
	lines.push(
		`- 稳定性（settled）：${result.settled ? "true（已等到新的 wait 事件或实时 state.isWaitInput=true）" : "false——未稳定：这是实时读，不是稳定回合；先 action=sync 再读一次，不要连续按键"}`,
	)
	lines.push(
		`- 状态是否已变（moved）：${result.moved === true ? "是" : result.moved === false ? "否" : "未知（缺少可比对的基线）"}`,
	)
	lines.push(`- 画面是否已变：${result.screenChanged === true ? "是" : result.screenChanged === false ? "否" : "未知"}`)
	lines.push(`- 丢键重试：${result.retried ? "已重试一次（见 notes）" : "未触发（只有状态与画面都未变才重试）"}`)
	if (result.state) {
		lines.push(
			`- 状态变化：${result.stateBefore ? formatStateSummary(result.stateBefore) : "（无动作前状态）"} → ${formatStateSummary(result.state)}`,
		)
		lines.push(`- 读数时刻：${stampLine("state 命令（动作后实时复核）", result.stateAtMs, false)}`)
	} else {
		lines.push(`- 动作后状态：读取失败（${result.stateError ?? "没有 state 读数"}）`)
	}
	if (result.waitsPassed > 0) {
		lines.push(`- 连过纯 WAIT：${result.waitsPassed} 个（每个自动按 Enter 推进，不计入本次动作）`)
	}
	if (result.waitEvent) {
		lines.push(`- 新 wait 事件：inputType=${result.waitEvent.inputType ?? "未知"}`)
	}
	const notices = formatNotices(result.notices)
	if (notices.length > 0) {
		lines.push("- 本次驱动期间收到的引擎事件：", ...notices)
	}
	if (result.replayed.length > 0) {
		lines.push("- 回放上次未领取的事件：", ...formatNotices(result.replayed))
	}
	if (result.notes.length > 0) {
		lines.push("- Notes：", ...result.notes.map((note) => `  - ${note}`))
	}
	const sections = [lines.join("\n")]
	// 状态尾巴（报告 44 §2.1 B1）：「下一步在等什么 + 按钮」固定附在答案末尾，agent 不必再 sync 一次才知道怎么给
	sections.push(
		[
			`### 下一步等待（动作后实时，buttons 读数时刻：${stampLine("buttons 命令（动作后尾巴）", result.buttonsAtMs, false)}）`,
			`- waiting for: ${result.waiting ?? formatWaitingDescription(result.state)}`,
			`- buttons（${result.buttons.length} 个）：${formatButtonsSummary(result.buttons)}${result.buttonsError ? `（读取失败：${result.buttonsError}）` : ""}`,
		].join("\n"),
	)
	sections.push(
		`### 此刻画面（screen，读数时刻：${stampLine("screen 命令（动作后实时复核）", result.screenAtMs, false)}；共 ${result.screen.lineCount} 行）\n\`\`\`\n${result.screen.text || "（空画面）"}\n\`\`\``,
	)
	return sections.join("\n\n")
}

export function formatDriveLogReport(result: DriverLogRead): string {
	const lines = ["## 控制台日志（CliDebug log 命令）"]
	lines.push(`- 读数时刻：${stampLine("log 命令（本次调用实时取回）", result.atMs, false)}`)
	if (result.error) {
		lines.push(`- ⚠️ 读取失败：${result.error}`)
		return lines.join("\n")
	}
	const kind = result.reset
		? "缓冲被重置/缩短（不再以旧全文开头，回放尾部）"
		: result.delta
			? "增量（只含上次之后新增的内容）"
			: "首次读取（尾部）"
	lines.push(`- 类型：${kind}`)
	lines.push(
		`- 全文 ${result.totalChars} 字符；本次返回 ${result.text.length} 字符${result.truncated ? `（已省略 ${result.omittedChars} 字符 / ${result.omittedLines} 行，见下方标注）` : ""}`,
	)
	lines.push("")
	if (!result.text.trim()) {
		lines.push("（没有新增内容）")
	} else {
		lines.push("```", result.text, "```")
	}
	return lines.join("\n")
}

export function formatDriveStopReport(summary: DriverSessionSummary, stop: DriverStopResult): string {
	return [
		"## 驱动会话已结束",
		`- 会话 ID：${summary.id}`,
		`- 引擎：${summary.engineFile}（PID ${summary.pid ?? "未知"}）`,
		`- 结束方式：${stop.exited ? "已退出" : "未能确认退出"}${stop.killed ? "（超时强杀，未保存进度）" : "（quit，干净退出）"}，退出码 ${stop.exitCode ?? "无"}`,
		"- 后续可重新 action=start，或用 run_game / era_verify 验证（同一引擎仍互斥）。",
	].join("\n")
}

export function formatDriveSessionList(sessions: readonly DriverSessionSummary[]): string {
	if (sessions.length === 0) {
		return "## 驱动会话\n当前任务没有驱动会话。用 action=start 启动（会开 --CliDebug 引擎并可能推进剧情）。"
	}
	return [
		"## 驱动会话",
		...sessions.map(
			(session) =>
				`- ${session.id}：${session.engineFile}（PID ${session.pid ?? "未知"}，${session.alive ? "运行中" : "已退出"}，启动于 ${stampReading({ source: "驱动会话启动", atMs: session.startedAt, stale: false }).label}）`,
		),
	].join("\n")
}

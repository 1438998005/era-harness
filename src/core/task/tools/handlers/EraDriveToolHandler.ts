import path from "node:path"
import type { ToolUse } from "@core/assistant-message"
import { type BlockingRun, findBlockingRun, supportsCliDebug } from "@core/era/clidebug"
import { describeAction } from "@core/era/clidebug-proto"
import {
	type DriverSession,
	findDriverSessionByCliSession,
	getDriverSession,
	listDriverSessions,
	releaseDriverSessionsForOwner,
	startDriverSession,
	stopDriverSession,
	summarizeDriverSession,
} from "@core/era/driver-registry"
import {
	formatDriveActReport,
	formatDriveLogReport,
	formatDriveSessionList,
	formatDriveStartReport,
	formatDriveStopReport,
	formatDriveSyncReport,
} from "@core/era/driver-report"
import {
	actOnEngine,
	DRIVER_SETTLE_TIMEOUT_MS,
	type DriverInputAction,
	MAX_AUTO_PASS_WAITS,
	readEngineLog,
	syncEngine,
} from "@core/era/driver-session"
import { type EngineCandidate, listEngineCandidates, pickEngine } from "@core/era/game-runner"
import { runHideWindow } from "@core/era/window"
import { getExtraWorkspaceRoots } from "@core/era/workspace-extra-roots"
import { formatResponse } from "@core/prompts/responses"
import { showApprovalNotification } from "@integrations/notifications"
import type { ClineSayTool } from "@shared/ExtensionMessage"
import { getReadablePath, isLocatedInWorkspace } from "@utils/path"
import { telemetryService } from "@/services/telemetry"
import { formatBytes, truncateContent } from "@/shared/content-limits"
import { ClineDefaultTool } from "@/shared/tools"
import type { ToolResponse } from "../../index"
import type { IFullyManagedTool } from "../ToolExecutorCoordinator"
import type { ToolValidator } from "../ToolValidator"
import type { TaskConfig } from "../types/TaskConfig"
import type { StronglyTypedUIHelpers } from "../types/UIHelpers"
import { ToolResultUtils } from "../utils/ToolResultUtils"

const MAX_OUTPUT_BYTES = 10 * 1024
const MIN_TIMEOUT_SECONDS = 3
const MAX_TIMEOUT_SECONDS = 120
const DEFAULT_ACT_TIMEOUT_SECONDS = DRIVER_SETTLE_TIMEOUT_MS / 1000
const DEFAULT_LOG_LINES = 500
const MAX_LOG_LINES = 2000

type DriveAction = "start" | "act" | "sync" | "stop" | "status"
type DriveActOp = "key" | "input" | "click" | "log"

/** 一次 era_drive 调用的计划：只描述会发生什么，不产生副作用（#111 三段式）。 */
type DrivePlan =
	| { kind: "message"; text: string }
	| { kind: "start"; engine: EngineCandidate; candidates: readonly EngineCandidate[] }
	| { kind: "sync"; entry: DriverSession }
	| { kind: "act"; entry: DriverSession; action: DriverInputAction; timeoutSeconds: number; passWaits: boolean }
	| { kind: "log"; entry: DriverSession; lines: number; timeoutSeconds: number }
	| { kind: "stop"; entry: DriverSession }

function parseTimeoutSeconds(raw: string | undefined): number {
	const value = Number.parseInt((raw || "").trim(), 10)
	if (!Number.isFinite(value)) return DEFAULT_ACT_TIMEOUT_SECONDS
	return Math.min(MAX_TIMEOUT_SECONDS, Math.max(MIN_TIMEOUT_SECONDS, value))
}

function parseLines(raw: string | undefined): number {
	const value = Number.parseInt((raw || "").trim(), 10)
	if (!Number.isFinite(value)) return DEFAULT_LOG_LINES
	return Math.min(MAX_LOG_LINES, Math.max(1, value))
}

/** 与 EraVerifyToolHandler 同款：true / 1 / yes 都算真 */
function parseBoolParam(raw: string | undefined): boolean {
	const lowered = (raw || "").trim().toLowerCase()
	return lowered === "true" || lowered === "1" || lowered === "yes"
}

function formatCandidate(candidate: EngineCandidate): string {
	const version = candidate.version ? ` V${candidate.version}` : ""
	return `- ${candidate.fileName}${version}（${formatBytes(candidate.sizeBytes)}）`
}

function keyOfExe(exePath: string): string {
	return exePath.replace(/\\/g, "/").toLowerCase()
}

export class EraDriveToolHandler implements IFullyManagedTool {
	readonly name = ClineDefaultTool.ERA_DRIVE

	constructor(_validator: ToolValidator) {}

	getDescription(block: ToolUse): string {
		const action = (block.params.action || "status").trim()
		const op = (block.params.op || "").trim()
		return `[${block.name} for '${action}${op ? ` ${op}` : ""}']`
	}

	async handlePartialBlock(_block: ToolUse, _uiHelpers: StronglyTypedUIHelpers): Promise<void> {
		// 驱动有副作用（会推进剧情并写 sav），等完整块再说
	}

	async execute(config: TaskConfig, block: ToolUse): Promise<ToolResponse> {
		const owner = config.taskId || config.ulid

		// 子代理没有审批通道；era_drive 与 run_game / era_verify 同级（驱动引擎进程、会推进剧情并写 sav）
		if (config.isSubagentExecution) {
			return formatResponse.toolError("era_drive 需要用户当面确认，不能在子代理里使用。请回到主对话执行。")
		}

		try {
			// ── 阶段一：只读探查，无副作用 ──────────────
			const plan = await this.planDrive(config, block, owner)

			if (plan.kind === "message") {
				const text = truncateContent(plan.text, MAX_OUTPUT_BYTES)
				await config.callbacks.say("tool", JSON.stringify(await this.buildPayload(config, plan, text)))
				config.taskState.consecutiveMistakeCount = 0
				return text
			}

			// ── 阶段二：审批（autoApprove 对 ERA_DRIVE 是硬闸，必然弹卡片）──────────
			const approvalBody = JSON.stringify(await this.buildPayload(config, plan))
			const autoApprovePath = plan.kind === "start" ? plan.engine.filePath : config.cwd
			if (!(await config.callbacks.shouldAutoApproveToolWithPath(block.name, autoApprovePath))) {
				void showApprovalNotification(
					{
						message: `era harness 想要驱动游戏引擎（${plan.kind}）`,
						requiresExplicitApproval: true,
					},
					config.autoApprovalSettings.enableNotifications,
				)
				await config.callbacks.removeLastPartialMessageIfExistsWithType("say", "tool")
				const didApprove = await ToolResultUtils.askApprovalAndPushFeedback("tool", approvalBody, config)
				if (!didApprove) {
					return formatResponse.toolDenied()
				}
			}

			// ── 阶段三：执行（从这里开始才有副作用）─────────────
			let body: string
			if (plan.kind === "start") {
				// 审批期间可能已有验证/游戏占上：执行前复查互斥
				const blocking = findBlockingRun(plan.engine.filePath)
				if (blocking) {
					const text = truncateContent(this.blockingMessage(blocking, plan.engine), MAX_OUTPUT_BYTES)
					const payload = await this.buildPayload(config, { kind: "message", text }, text)
					await config.callbacks.say(
						"tool",
						JSON.stringify({
							...payload,
							command: `era_drive start ${plan.engine.fileName}（未执行）`,
							note: plan.engine.fileName,
						}),
					)
					config.taskState.consecutiveMistakeCount = 0
					return text
				}
				const entry = await startDriverSession(owner, plan.engine.filePath)
				const windowHide = await runHideWindow(undefined, entry.session.pid)
				body = formatDriveStartReport(summarizeDriverSession(entry), plan.engine.filePath, windowHide)
			} else if (plan.kind === "sync") {
				const sync = await syncEngine(plan.entry.engine, plan.entry.memory)
				body = formatDriveSyncReport(sync)
			} else if (plan.kind === "act") {
				const act = await actOnEngine(plan.entry.engine, plan.entry.memory, plan.action, {
					settleTimeoutMs: plan.timeoutSeconds * 1000,
					autoPassWaits: plan.passWaits ? MAX_AUTO_PASS_WAITS : 0,
				})
				body = formatDriveActReport(act)
			} else if (plan.kind === "log") {
				const log = await readEngineLog(plan.entry.engine, plan.entry.memory, {
					lines: plan.lines,
					timeoutMs: plan.timeoutSeconds * 1000,
				})
				body = formatDriveLogReport(log)
			} else {
				const summary = summarizeDriverSession(plan.entry)
				const stop = await stopDriverSession(plan.entry)
				body = formatDriveStopReport(summary, stop)
			}

			const result = truncateContent(body, MAX_OUTPUT_BYTES)
			await config.callbacks.say("tool", JSON.stringify(await this.buildPayload(config, plan, result)))

			telemetryService.captureToolUsage(
				config.ulid,
				block.name,
				config.api.getModel().id,
				config.services.stateManager.getApiConfiguration().actModeApiProvider as string,
				true,
				true,
				{
					isMultiRootEnabled: config.isMultiRootEnabled || false,
					usedWorkspaceHint: false,
					resolvedToNonPrimary: false,
					resolutionMethod: "primary_fallback",
				},
				block.isNativeToolCall,
			)

			config.taskState.consecutiveMistakeCount = 0
			return result
		} catch (error) {
			if (error instanceof Error && error.message === "Cline instance aborted") {
				// 中止清理：任务被中止时其驱动会话一并结束，不留孤儿引擎进程（A8）
				await releaseDriverSessionsForOwner(owner)
				throw error
			}
			config.taskState.consecutiveMistakeCount++
			const errorMessage = error instanceof Error ? error.message : String(error)
			return formatResponse.toolError(`驱动失败：${errorMessage}`)
		}
	}

	/** 审批卡片与结果卡片共用的载荷。`content` 只有结果阶段才有。 */
	private async buildPayload(config: TaskConfig, plan: DrivePlan, content?: string): Promise<ClineSayTool> {
		const withContent = content === undefined ? {} : { content }
		const base = { tool: "runGame" as const, action: "drive" as const, ...withContent }
		if (plan.kind === "message") {
			return {
				...base,
				command: "era_drive（未启动/未执行）",
				path: getReadablePath(config.cwd, "."),
				operationIsLocatedInWorkspace: true,
			}
		}
		if (plan.kind === "start") {
			return {
				...base,
				path: getReadablePath(config.cwd, plan.engine.filePath),
				command: `${plan.engine.fileName} --CliDebug（era_drive start）`,
				cwd: path.dirname(plan.engine.filePath).replace(/\\/g, "/"),
				operationIsLocatedInWorkspace: await isLocatedInWorkspace(plan.engine.filePath),
				note: "启动驱动会话并保持引擎运行：输入会推进剧情并写入存档（sav/）；同一引擎与 run_game / era_verify 互斥",
			}
		}
		if (plan.kind === "sync") {
			return {
				...base,
				path: getReadablePath(config.cwd, "."),
				command: `era_drive sync（会话 ${plan.entry.id}：${plan.entry.engineFile}）`,
				operationIsLocatedInWorkspace: true,
				note: "只读：读取 state/screen/buttons，不按键、不推进剧情",
			}
		}
		if (plan.kind === "act") {
			return {
				...base,
				path: getReadablePath(config.cwd, plan.entry.exePath),
				command: `era_drive act ${describeAction(plan.action)}（会话 ${plan.entry.id}）`,
				note: "发送输入：会推进剧情并可能写 sav；动作后自动实时 state 复核（moved/settled），未稳定会标 settled=false",
			}
		}
		if (plan.kind === "log") {
			return {
				...base,
				path: getReadablePath(config.cwd, "."),
				command: `era_drive act log（会话 ${plan.entry.id}：${plan.entry.engineFile}）`,
				operationIsLocatedInWorkspace: true,
				note: "只读：增量读取控制台缓冲（CliDebug log 命令）",
			}
		}
		return {
			...base,
			path: getReadablePath(config.cwd, plan.entry.exePath),
			command: `era_drive stop（会话 ${plan.entry.id}：${plan.entry.engineFile}）`,
			note: "结束驱动会话（quit 干净退出并关闭引擎窗口）",
		}
	}

	private blockingMessage(blocking: BlockingRun, engine: EngineCandidate): string {
		if (blocking.kind === "verify") {
			const drive = findDriverSessionByCliSession(blocking.session)
			if (drive) {
				return [
					"## 引擎正被另一个 era_drive 驱动会话占用",
					`${engine.fileName} 已有一个活动中的驱动会话（ID ${drive.id}，PID ${drive.session.pid ?? "未知"}）。驱动会话不会自动关闭，会一直保持到 action=stop、任务中止或扩展卸载。`,
					"",
					"同一个引擎不能同时两路驱动。如果是本任务的会话，直接 action=status / sync / act 续用，或 action=stop 结束它；如果是其他任务的会话，请用户用「era harness: 结束游戏」命令结束它后再 action=start。",
				].join("\n")
			}
			return [
				"## 引擎正被 era_verify 占用",
				`${engine.fileName} 正在被一次 era_verify 驱动（解析/启动验证，跑完会自动关闭）。`,
				"",
				"同一个引擎不能同时两路驱动。等这次验证结束再发起新的；卡住时用户可用「era harness: 结束游戏」命令结束它。",
			].join("\n")
		}
		return [
			"## 游戏正在运行，无法启动驱动会话",
			`${engine.fileName} 已有一个活着的实例（PID ${blocking.run.pid ?? "未知"}，由 run_game 或「启动游戏」命令拉起）。`,
			"",
			"驱动会话需要独占引擎（避免互抢写存档与懒加载索引）。请先用 run_game 的 `action=stop` 或「era harness: 结束游戏」命令结束它，再 action=start。",
		].join("\n")
	}

	private async planDrive(config: TaskConfig, block: ToolUse, owner: string): Promise<DrivePlan> {
		const rawAction = (block.params.action || "status").trim().toLowerCase()
		const action: DriveAction =
			rawAction === "start" || rawAction === "act" || rawAction === "sync" || rawAction === "stop" ? rawAction : "status"

		if (action === "status") {
			return { kind: "message", text: formatDriveSessionList(listDriverSessions(owner)) }
		}

		const sessionId = (block.params.session || "").trim() || undefined
		const entry = getDriverSession(owner, sessionId)

		if (action === "start") {
			const extraRoots = await getExtraWorkspaceRoots(config.cwd)
			const candidates = await listEngineCandidates(config.cwd, extraRoots)
			if (candidates.length === 0) {
				return {
					kind: "message",
					text: [
						"## 没有找到引擎",
						"已在探测到的工程根下按 `Emuera*.exe` 查找，没有匹配。请确认：",
						"- 引擎 exe 确实在工程根或其一层子目录里；",
						"- 文件名以 Emuera 开头（必要时用 exe 参数给出完整路径）。",
					].join("\n"),
				}
			}
			const preferred = (block.params.exe || "").trim()
			const engine = pickEngine(candidates, preferred || undefined)
			if (!engine) {
				return {
					kind: "message",
					text: [
						`## 找到 ${candidates.length} 个引擎，但「${preferred}」无法唯一匹配`,
						candidates.map(formatCandidate).join("\n"),
						"",
						"用 exe 参数指定其中一个的文件名（或更精确的片段）再试。",
					].join("\n"),
				}
			}
			if (!supportsCliDebug(engine.fileName)) {
				return {
					kind: "message",
					text: `## 引擎版本过旧，无法驱动\n${engine.fileName} 的主版本号低于 15：\`--CliDebug\` 协议是引擎 **15.0.0** 才引入的，era_drive 依赖它。请换成新引擎或用 exe 指定新版本。`,
				}
			}
			const ownSame = listDriverSessions(owner).find(
				(session) => session.alive && keyOfExe(session.exePath) === keyOfExe(engine.filePath),
			)
			if (ownSame) {
				return {
					kind: "message",
					text: `## 当前任务已有该引擎的驱动会话\n会话 ${ownSame.id}（${ownSame.engineFile}，PID ${ownSame.pid ?? "未知"}）还活着：直接 \`action=sync\` / \`action=act\` 续用，或先 \`action=stop\` 结束它。`,
				}
			}
			const blocking = findBlockingRun(engine.filePath)
			if (blocking) {
				return { kind: "message", text: this.blockingMessage(blocking, engine) }
			}
			return { kind: "start", engine, candidates }
		}

		const noSessionMessage = [
			"## 当前任务没有可用的驱动会话",
			sessionId ? `会话 ${sessionId} 不存在或不属于当前任务。` : "还没有 start 过驱动会话。",
			sessionId ? "" : "先调用 `action=start`（会开 --CliDebug 引擎，输入会推进剧情并可能写 sav）。",
			"",
			formatDriveSessionList(listDriverSessions(owner)),
		]
			.filter((line, index, list) => line !== "" || list[index - 1] !== "")
			.join("\n")

		if (!entry) {
			return { kind: "message", text: noSessionMessage }
		}
		if (action === "sync") {
			return { kind: "sync", entry }
		}
		if (action === "stop") {
			return { kind: "stop", entry }
		}

		// action === "act"
		const rawOp = (block.params.op || "").trim().toLowerCase()
		const timeoutSeconds = parseTimeoutSeconds(block.params.timeout_seconds)
		const passWaits = parseBoolParam(block.params.pass_waits)
		if (rawOp === "log") {
			return { kind: "log", entry, lines: parseLines(block.params.lines), timeoutSeconds }
		}
		if (rawOp === "key" || rawOp === "") {
			const key = (block.params.key || "enter").trim() || "enter"
			return { kind: "act", entry, action: { kind: "key", key }, timeoutSeconds, passWaits }
		}
		if (rawOp === "input") {
			if (block.params.text === undefined) {
				return { kind: "message", text: "## op=input 缺少 text 参数\n请传 `text`（要输入的字符串，例如 `1` 或 `a`）。" }
			}
			return { kind: "act", entry, action: { kind: "input", text: block.params.text }, timeoutSeconds, passWaits }
		}
		if (rawOp === "click") {
			const rawIndex = (block.params.index || "").trim()
			const index = Number.parseInt(rawIndex, 10)
			if (!rawIndex || !Number.isFinite(index) || index < 0) {
				return {
					kind: "message",
					text: "## op=click 缺少合法 index 参数\n请传 `index`（先用 action=sync 看当前 buttons 列表里的 index，如 `0`）。",
				}
			}
			return { kind: "act", entry, action: { kind: "click", index }, timeoutSeconds, passWaits }
		}
		return {
			kind: "message",
			text: [
				"## op 参数无效",
				`\`${rawOp || "（空）"}\` 不是 act 支持的 op。op 只能是：`,
				"- `key`：按键（`key` 参数，默认 enter）；",
				"- `input`：输入文本（`text` 参数）；",
				"- `click`：点击按钮（`index` 参数，取自 sync 的 buttons）；",
				"- `log`：增量读控制台缓冲。",
			].join("\n"),
		}
	}
}

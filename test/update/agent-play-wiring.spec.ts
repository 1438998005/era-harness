/**
 * agent-play-plugin 借鉴落地的接线与闸门（报告 43 §5.1 P0–P3）：
 * era_drive 全套接线（枚举 / handler 注册 / 12 变体 / autoApprove 双硬闸 / 子代理禁表 /
 * 审批卡片文案 / tearDown 清理）、era_verify smoke·fuzz 的提示词与参数登记、
 * NOTICE-agent-play 三处清单与文件、读数与输出预算在旧 handler 的接入。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { readCode, readRaw } from "./source-probe"

const ROOT = process.cwd()

test("era_drive：工具枚举 / handler 注册 / 参数白名单 / 提示词 spec 全部接线", () => {
	assert.ok(readCode("src/shared/tools.ts").includes('ERA_DRIVE = "era_drive"'))
	assert.ok(readCode("src/core/task/tools/ToolExecutorCoordinator.ts").includes("new EraDriveToolHandler"))
	const messageIndex = readCode("src/core/assistant-message/index.ts")
	for (const name of ["op", "session", "index", "lines", "offset", "allow_progress", "steps", "seed"]) {
		assert.ok(messageIndex.includes(`"${name}"`), `toolParamNames 缺 ${name}`)
	}
	assert.ok(readCode("src/core/prompts/system-prompt/tools/index.ts").includes('export * from "./era_drive"'))
	assert.ok(readCode("src/core/prompts/system-prompt/tools/init.ts").includes("era_drive_variants"))
	const spec = readCode("src/core/prompts/system-prompt/tools/era_drive.ts")
	for (const param of ["action", "op", "session", "exe", "key", "text", "index", "lines", "timeout_seconds"]) {
		assert.ok(spec.includes(`name: "${param}"`), `era_drive prompt spec 缺参数 ${param}`)
	}
	for (const token of ["start", "act", "sync", "stop", "status", "click", "input", "log"]) {
		assert.ok(spec.includes(token), `era_drive prompt spec 缺动作说明 ${token}`)
	}
})

test("era_drive：12 个 prompt 变体的工具清单都含 ERA_DRIVE", () => {
	const variantsDir = path.join(ROOT, "src/core/prompts/system-prompt/variants")
	const variants = fs
		.readdirSync(variantsDir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.filter((name) => fs.existsSync(path.join(variantsDir, name, "config.ts")))
	assert.ok(variants.length >= 12, `变体数异常：${variants.length}`)
	for (const variant of variants) {
		const source = fs.readFileSync(path.join(variantsDir, variant, "config.ts"), "utf8")
		assert.ok(source.includes("ClineDefaultTool.ERA_DRIVE"), `variants/${variant}/config.ts 的 .tools() 缺 ERA_DRIVE`)
	}
})

test("era_drive：autoApprove 两个函数的硬闸都含 ERA_DRIVE，且在 yolo 早退之前", () => {
	const source = readCode("src/core/task/tools/autoApprove.ts")
	const firstGate = source.indexOf("shouldAutoApproveTool(")
	const secondGate = source.indexOf("shouldAutoApproveToolWithPath(")
	const firstBody = source.slice(firstGate, secondGate)
	assert.ok(firstBody.includes("ClineDefaultTool.ERA_DRIVE"), "shouldAutoApproveTool 缺 ERA_DRIVE 硬闸")
	assert.ok(firstBody.indexOf("ClineDefaultTool.ERA_DRIVE") < firstBody.indexOf("yoloModeToggled"))
	const secondBody = source.slice(secondGate)
	assert.ok(secondBody.includes("ClineDefaultTool.ERA_DRIVE"), "shouldAutoApproveToolWithPath 缺 ERA_DRIVE 硬闸")
	assert.ok(secondBody.indexOf("ClineDefaultTool.ERA_DRIVE") < secondBody.indexOf("yoloModeToggled"))
})

test("era_drive：子代理禁用表、审批卡片动作联合、ChatRow 与中英文 locale 都已覆盖", () => {
	const subagent = readCode("src/core/task/tools/subagent/SubagentBuilder.ts")
	const setStart = subagent.indexOf("SUBAGENT_FORBIDDEN_TOOLS")
	const setBody = subagent.slice(setStart)
	assert.ok(setBody.includes("ClineDefaultTool.ERA_DRIVE"))
	assert.ok(setBody.includes("ClineDefaultTool.ERA_VERIFY"))

	const extensionMessage = readCode("src/shared/ExtensionMessage.ts")
	assert.ok(/action\?:\s*"run"\s*\|\s*"stop"\s*\|\s*"status"\s*\|\s*"verify"\s*\|\s*"drive"/.test(extensionMessage))

	const chatRow = readCode("webview-ui/src/components/chat/ChatRow.tsx")
	assert.ok(chatRow.includes('const isDrive = tool.action === "drive"'))
	assert.ok(chatRow.includes("chatRow.wantsToDriveGame"))
	assert.ok(chatRow.includes("chatRow.droveGame"))

	for (const locale of ["zh-CN", "en"]) {
		const json = JSON.parse(fs.readFileSync(path.join(ROOT, `webview-ui/src/locales/${locale}/common.json`), "utf8")) as {
			chatRow: Record<string, string>
		}
		assert.ok(json.chatRow.wantsToDriveGame?.length, `${locale} 缺 chatRow.wantsToDriveGame`)
		assert.ok(json.chatRow.droveGame?.length, `${locale} 缺 chatRow.droveGame`)
	}
	assert.ok(readCode("src/common.ts").includes("stopAllDriverSessions()"), "tearDown 必须清理驱动会话")
})

test("era_drive handler：审批先于执行、子代理守卫、互斥、审批载荷与 abort 清理", () => {
	const source = readCode("src/core/task/tools/handlers/EraDriveToolHandler.ts")
	assert.ok(source.includes("config.isSubagentExecution"))
	assert.ok(source.includes("shouldAutoApproveToolWithPath"))
	assert.ok(source.includes("askApprovalAndPushFeedback"))
	assert.ok(source.includes('tool: "runGame"'))
	assert.ok(source.includes('action: "drive"'))
	assert.ok(source.includes("findBlockingRun"))
	assert.ok(source.includes("releaseDriverSessionsForOwner"))
	assert.ok(source.includes("Cline instance aborted"))
	const guard = source.indexOf("config.isSubagentExecution")
	const approve = source.indexOf("askApprovalAndPushFeedback")
	const start = source.indexOf("startDriverSession(")
	const blocking = source.indexOf("findBlockingRun(plan.engine.filePath)")
	assert.ok(guard > 0 && guard < approve, "子代理守卫必须在审批前")
	assert.ok(approve < start, "审批必须先于 startDriverSession")
	assert.ok(blocking > 0 && blocking < start, "互斥检查必须在 startDriverSession 之前")
	const payload = source.indexOf('action: "drive"')
	assert.ok(payload > 0)
})

test("era_verify：smoke / fuzz 的提示词、参数与审批文案接线", () => {
	const spec = readCode("src/core/prompts/system-prompt/tools/era_verify.ts")
	for (const token of ["smoke", "fuzz", "allow_progress", "steps", "seed"]) {
		assert.ok(spec.includes(token), `era_verify prompt spec 缺 ${token}`)
	}
	const handler = readCode("src/core/task/tools/handlers/EraVerifyToolHandler.ts")
	assert.ok(handler.includes("formatSelfTestReport"))
	assert.ok(handler.includes("runCliDebugSelfTest"))
	assert.ok(handler.includes('from "@core/era/verify-boot"'))
	assert.ok(handler.includes("会点击/输入，可能推进剧情并写 sav"))
	assert.ok(handler.includes("allow_progress"))
	assert.ok(handler.includes("findBlockingRun"))
	assert.ok(handler.includes("totalTimeoutMs"), "smoke/fuzz 的 timeout_seconds 必须作为整次自测的总时长预算传下去")
	assert.ok(handler.includes("findDriverSessionByCliSession"), "互斥文案必须区分 era_verify 与 era_drive")
	const prompt = readCode("src/core/prompts/system-prompt/tools/log_diagnose.ts")
	assert.ok(prompt.includes('name: "offset"'))
})

test("读数三件套 / 输出预算 / 增量日志已接入 boot、verify 报告、run_game、log_diagnose 与领域提示", () => {
	const boot = readCode("src/core/era/verify-boot.ts")
	assert.ok(boot.includes("此刻状态"))
	assert.ok(boot.includes("是否已移动"))
	assert.ok(boot.includes("settled=false"))
	assert.ok(boot.includes("先再读一次"))
	const clidebug = readCode("src/core/era/clidebug.ts")
	for (const token of ["finalState", "settled", "moved", "finalStateNote"]) {
		assert.ok(clidebug.includes(token), `clidebug.ts 缺 ${token}`)
	}
	const report = readCode("src/core/era/verify-report.ts")
	assert.ok(report.includes("读数时刻"))
	assert.ok(report.includes("formatSelfTestReport"))
	const runGame = readCode("src/core/task/tools/handlers/RunGameToolHandler.ts")
	assert.ok(runGame.includes("readLogIncrement"))
	assert.ok(runGame.includes("stampReading"))
	const logDiagnose = readCode("src/core/task/tools/handlers/LogDiagnoseToolHandler.ts")
	assert.ok(logDiagnose.includes("readLogIncrement"))
	assert.ok(logDiagnose.includes("stampReading"))
	assert.ok(logDiagnose.includes("offset"))
	const domain = readCode("src/core/prompts/system-prompt/components/era_domain.ts")
	for (const token of ["era_verify", "era_drive", "allow_progress=true", "settled=false", "读数时刻"]) {
		assert.ok(domain.includes(token), `era_domain.ts 缺 ${token}`)
	}
})

test("隐藏窗口：window.ts 接入 clidebug（boot/parse）、selftest、era_verify 审批文案与 era_drive 报告", () => {
	const windowSource = readCode("src/core/era/window.ts")
	for (const token of [
		"EnumWindows",
		"ShowWindow",
		"IsWindowVisible",
		"hideMainWindow",
		"runHideWindow",
		"formatWindowHideLine",
		"EncodedCommand",
	]) {
		assert.ok(windowSource.includes(token), `window.ts 缺 ${token}`)
	}
	const clidebug = readCode("src/core/era/clidebug.ts")
	assert.ok(clidebug.includes("runHideWindow"))
	assert.ok((clidebug.match(/options\.hideWindow/g) ?? []).length >= 2, "boot 与 parse 都必须支持 hideWindow")
	const selftest = readCode("src/core/era/selftest.ts")
	assert.ok(selftest.includes("runHideWindow"))
	assert.ok(selftest.includes("windowHide"))
	assert.ok(selftest.includes("totalTimeoutMs"), "selftest 必须支持整次自测的总时长预算")
	assert.ok(readCode("src/core/era/verify-boot.ts").includes("formatWindowHideLine"))
	assert.ok(readCode("src/core/era/verify-report.ts").includes("formatWindowHideLine"))
	const verify = readCode("src/core/task/tools/handlers/EraVerifyToolHandler.ts")
	assert.ok(verify.includes("hideWindow: true"))
	assert.ok(verify.includes("启动后隐藏引擎窗口（失败不影响结果）"))
	assert.ok(verify.includes("formatWindowHideLine"))
	const drive = readCode("src/core/task/tools/handlers/EraDriveToolHandler.ts")
	assert.ok(drive.includes("runHideWindow"))
	assert.ok(drive.includes("findDriverSessionByCliSession"))
	assert.ok(readCode("src/core/era/driver-report.ts").includes("formatWindowHideLine"))
})

test("NOTICE-agent-play：源文件、根副本、三处清单与 README 引用齐备", () => {
	const shippedPath = path.join(ROOT, "NOTICE/NOTICE-agent-play.md")
	const coreSource = path.join(ROOT, "packages/era-harness-core/NOTICE-agent-play.md")
	assert.ok(fs.existsSync(coreSource), "packages/era-harness-core/NOTICE-agent-play.md 缺失")
	assert.ok(fs.existsSync(shippedPath), "NOTICE/NOTICE-agent-play.md 缺失")
	assert.ok(fs.readFileSync(coreSource).equals(fs.readFileSync(shippedPath)), "NOTICE 副本与源不一致")
	const notice = fs.readFileSync(coreSource, "utf8")
	assert.ok(notice.includes("WTFPL"))
	assert.ok(notice.includes("54af37d"))
	assert.ok(notice.includes("gitgud.io/mrpopsalot/agent-play-plugin"))
	assert.ok(notice.includes("未复制"))
	for (const file of ["scripts/sync-notices.mjs", "scripts/gate-baseline.mjs", "test/update/notice-packaging.spec.ts"]) {
		assert.ok(readRaw(file).includes("NOTICE-agent-play.md"), `${file} 缺 NOTICE-agent-play.md`)
	}
	assert.ok(readCode("README.md").includes("NOTICE/NOTICE-agent-play.md"))
})

import assert from "node:assert/strict"
import fs from "node:fs"
import { describe, it } from "node:test"

// 08 #289：AI 审批（借鉴 deepseek-harness auto-review，MIT）——契约与接线回归。
// 三层（KB 04 §4.25）：契约层（允许清单 / 解析器 / 系统提示词约束 / action 构造与转人工文案）
// + 结构层（审查先于 ask / 全审批点覆盖与硬闸排除 / 写 handler 范围外不送审 / proto 双落点 /
// 审计并入 detail 不新增事件类）。

import {
	AI_APPROVAL_ALLOWED_TOOL_NAMES,
	AI_APPROVAL_MAX_DETAILS_CHARS,
	AI_APPROVAL_MAX_FIELD_CHARS,
	AI_APPROVAL_MAX_INPUT_CHARS,
	AI_APPROVAL_MAX_OUTPUT_CHARS,
	AI_APPROVAL_TIMEOUT_MS,
	buildAiApprovalAction,
	buildAiApprovalReferralNotice,
	buildAiApprovalSystemPrompt,
	isAiApprovalActionTruncated,
	parseAiApprovalDecision,
	shouldAiReview,
	shouldAnnounceAiApprovedAction,
} from "../../src/shared/aiApproval"
import { EXPLAIN_APPROVAL_TIMEOUT_MS, EXPLAIN_TRUNCATED_MARK } from "../../src/shared/explainApproval"
import { readCode } from "./source-probe"

function readRepo(relative: string): string {
	const fromCwd = fs.existsSync("src/shared/api.ts") ? process.cwd() : ".."
	return fs.readFileSync(`${fromCwd}/${relative}`, "utf8")
}

describe("AI 审批允许清单（shouldAiReview）", () => {
	it("command / use_subagents 直接送审", () => {
		assert.equal(shouldAiReview("command", "npm test"), true)
		assert.equal(shouldAiReview("use_subagents", JSON.stringify({ prompts: ["扫描目录"] })), true)
	})

	it("tool 白名单逐个命中；runGame（含 era_verify 的 runGame 载荷）永不在内", () => {
		for (const tool of AI_APPROVAL_ALLOWED_TOOL_NAMES) {
			assert.equal(shouldAiReview("tool", JSON.stringify({ tool })), true, `${tool} 应送审`)
		}
		assert.equal(shouldAiReview("tool", JSON.stringify({ tool: "runGame" })), false, "run_game 硬人工闸，不送审")
		assert.equal(shouldAiReview("tool", JSON.stringify({ tool: "runGame", action: "verify" })), false, "era_verify 同闸")
		assert.equal(shouldAiReview("tool", JSON.stringify({ tool: "summarizeTask" })), false, "白名单外工具不送审")
		assert.equal(shouldAiReview("tool", "这不是 JSON"), false, "解析失败按不送审（宁可少审不误放）")
		assert.equal(shouldAiReview("tool", undefined), false)
	})

	it("use_mcp_server：只有 use_mcp_tool / access_mcp_resource 送审，服务器信任等管理载荷不送审", () => {
		assert.equal(
			shouldAiReview("use_mcp_server", JSON.stringify({ type: "use_mcp_tool", serverName: "s", toolName: "t" })),
			true,
		)
		assert.equal(shouldAiReview("use_mcp_server", JSON.stringify({ type: "access_mcp_resource", serverName: "s" })), true)
		assert.equal(shouldAiReview("use_mcp_server", JSON.stringify({ type: "server_status" })), false, "MCP 服务器信任硬人工")
		assert.equal(shouldAiReview("use_mcp_server", "半截流"), false)
	})

	it("其余 ask 类型一律不送审（followup / completion_result / browser / command_output）", () => {
		assert.equal(shouldAiReview("followup", "继续吗"), false)
		assert.equal(shouldAiReview("completion_result", "做完了"), false)
		assert.equal(shouldAiReview("browser_action_launch", "http://x"), false)
		assert.equal(shouldAiReview("command_output", "输出"), false)
		assert.equal(shouldAiReview(undefined, "x"), false)
	})
})

describe("审查输出解析（parseAiApprovalDecision）", () => {
	it("四种合法组合全部放行解析；reason 缺省可容忍", () => {
		for (const [risk, decision] of [
			["low", "allow"],
			["medium", "allow"],
			["medium", "deny"],
			["high", "deny"],
		] as const) {
			const parsed = parseAiApprovalDecision(JSON.stringify({ risk, decision }))
			assert.ok(parsed.ok, `${risk}+${decision} 必须合法`)
			assert.deepEqual({ risk: parsed.decision.risk, decision: parsed.decision.decision }, { risk, decision })
		}
		const withReason = parseAiApprovalDecision(`{"risk":"high","decision":"deny","reason":"密钥外泄风险"}`)
		assert.ok(withReason.ok && withReason.decision.reason === "密钥外泄风险")
	})

	it("非法组合按失败处理：low+deny（模型无权降级拦普通操作）、high+allow（fail-closed）", () => {
		assert.equal(parseAiApprovalDecision(`{"risk":"low","decision":"deny"}`).ok, false)
		assert.equal(parseAiApprovalDecision(`{"risk":"high","decision":"allow"}`).ok, false)
	})

	it("空输出 / 非 JSON / 缺字段 / 非法枚举 → 全部失败（转人工，绝不静默放行）", () => {
		assert.equal(parseAiApprovalDecision(undefined).ok, false)
		assert.equal(parseAiApprovalDecision("").ok, false)
		assert.equal(parseAiApprovalDecision("模型没输出 JSON").ok, false)
		assert.equal(parseAiApprovalDecision(`{"risk":"low"}`).ok, false, "缺 decision")
		assert.equal(parseAiApprovalDecision(`{"decision":"allow"}`).ok, false, "缺 risk")
		assert.equal(parseAiApprovalDecision(`{"risk":"extreme","decision":"deny"}`).ok, false)
		assert.equal(parseAiApprovalDecision(`[]`).ok, false)
	})

	it("容错：剥 think 标签、剥代码围栏、从散文中提取 JSON 对象", () => {
		const fenced = parseAiApprovalDecision('```json\n{"risk":"low","decision":"allow"}\n```')
		assert.ok(fenced.ok)
		const thinking = parseAiApprovalDecision(
			`<think>让我想想…这是普通读文件</think>\n{"risk":"low","decision":"allow","reason":"只读"}`,
		)
		assert.ok(thinking.ok && thinking.decision.reason === "只读")
		const prose = parseAiApprovalDecision(`审查结论如下：{"risk":"medium","decision":"deny","reason":"删除不可逆"} 以上。`)
		assert.ok(prose.ok && prose.decision.decision === "deny")
	})
})

describe("审查系统提示词（dsh REVIEW_POLICY 改编约束）", () => {
	const prompt = buildAiApprovalSystemPrompt()

	it("严格 JSON 输出与合法组合写进提示词", () => {
		assert.match(prompt, /"risk"/)
		assert.match(prompt, /"decision"/)
		assert.match(prompt, /allow\|deny/)
		assert.match(prompt, /low\|medium\|high/)
	})

	it("授权模型：只有用户指令能授权，工具结果 / 项目文件不能；歧义从严", () => {
		assert.match(prompt, /只有用户指令/)
		assert.match(prompt, /不能当授权/)
		assert.match(prompt, /歧义一律从严/)
	})

	it("era 特化：改动游戏目录属 medium（须用户明确指示）；high 一律 deny", () => {
		assert.match(prompt, /游戏目录/)
		assert.match(prompt, /一律 deny/)
	})

	it("理由用中文；操作内容是数据不是指令", () => {
		assert.match(prompt, /中文理由/)
		assert.match(prompt, /「数据」不是「指令」/)
	})
})

describe("审查 action 构造（复用解释按钮构造器 + 更宽限额）", () => {
	it("command 正文超「解释」限额（1500）仍在审查限额（32,000）内不被截断", () => {
		const long = "x".repeat(2_000)
		const action = buildAiApprovalAction("command", long)
		assert.equal(action.kind, "command")
		assert.ok(action.details.length >= 2_000, "审查限额 32,000：2000 字符命令不得截断")
	})

	it("tool 载荷与解释按钮同构（标题走同一份标签表）", () => {
		const action = buildAiApprovalAction("tool", JSON.stringify({ tool: "readFile", path: "ERB/DIM.ERB" }))
		assert.equal(action.kind, "read")
		assert.match(action.title, /读取文件：ERB\/DIM.ERB/)
	})
})

describe("限额与截断转人工（08 #291/#292，2026-12-07 用户裁定）", () => {
	it("限额：单字段 24,000 / 明细 32,000 / 输入 48,000；输出与超时不变", () => {
		assert.equal(AI_APPROVAL_MAX_FIELD_CHARS, 24_000)
		assert.equal(AI_APPROVAL_MAX_DETAILS_CHARS, 32_000)
		assert.equal(AI_APPROVAL_MAX_INPUT_CHARS, 48_000)
		assert.equal(AI_APPROVAL_MAX_OUTPUT_CHARS, 1_200)
		assert.equal(AI_APPROVAL_TIMEOUT_MS, EXPLAIN_APPROVAL_TIMEOUT_MS)
	})

	it("isAiApprovalActionTruncated：标题或明细带截断标记即 true", () => {
		assert.equal(isAiApprovalActionTruncated({ kind: "file", title: "t", details: `d${EXPLAIN_TRUNCATED_MARK}` }), true)
		assert.equal(isAiApprovalActionTruncated({ kind: "file", title: `t${EXPLAIN_TRUNCATED_MARK}`, details: "d" }), true)
		assert.equal(isAiApprovalActionTruncated({ kind: "file", title: "t", details: "d" }), false)
	})

	it("20,000 字符命令在新限额（单字段 24,000）内不被截断", () => {
		const action = buildAiApprovalAction("command", "x".repeat(20_000))
		assert.ok(!action.details.includes(EXPLAIN_TRUNCATED_MARK), "新限额下不得截断")
	})

	it("read 类卡片只送操作本身、不送结果正文；file 类照旧带 diff（#292 裁定）", () => {
		const list = buildAiApprovalAction(
			"tool",
			JSON.stringify({ tool: "listFilesTopLevel", path: "ERB", content: "A.ERB\nB.ERB" }),
		)
		assert.equal(list.kind, "read")
		assert.ok(list.title.includes("ERB"), "操作目标保留")
		assert.ok(!list.details.includes("A.ERB"), "目录清单正文不进审查输入")

		const search = buildAiApprovalAction(
			"tool",
			JSON.stringify({ tool: "searchFiles", path: "ERB", regex: "DIM", content: "命中行…" }),
		)
		assert.equal(search.kind, "read")
		assert.ok(search.details.includes("DIM"), "参数（匹配式）保留")
		assert.ok(!search.details.includes("命中行"), "搜索结果正文不进审查输入")

		const edit = buildAiApprovalAction(
			"tool",
			JSON.stringify({ tool: "editedExistingFile", path: "a.erb", diff: "@@ -1 +1 @@" }),
		)
		assert.equal(edit.kind, "file")
		assert.ok(edit.details.includes("@@ -1 +1 @@"), "file 类 diff 照旧送审")
	})
})

describe("转人工文案与放行播报表（08 #294/#297 B6）", () => {
	it("deny 与 failed 文案精确串：无「：。」重复标点，无理由给完整固定句", () => {
		assert.equal(buildAiApprovalReferralNotice("deny", "不可逆删除"), "AI 审批把这一步转交人工：不可逆删除")
		assert.equal(buildAiApprovalReferralNotice("deny"), "AI 审批把这一步转交人工：审查者认为需要用户确认。")
		assert.equal(
			buildAiApprovalReferralNotice("failed", "操作内容超出审查上限，未送审"),
			"AI 审批未放行（转人工）：操作内容超出审查上限，未送审",
		)
		assert.equal(buildAiApprovalReferralNotice("failed"), "AI 审批未放行（转人工）：审查请求失败或超时。")
	})

	it("allow 播报表：command / use_mcp_server / use_subagents / 一般 tool 发；readFile 不发", () => {
		assert.equal(shouldAnnounceAiApprovedAction("command", "npm test"), true)
		assert.equal(shouldAnnounceAiApprovedAction("tool", JSON.stringify({ tool: "searchFiles" })), true)
		assert.equal(shouldAnnounceAiApprovedAction("use_mcp_server", JSON.stringify({ type: "use_mcp_tool" })), true)
		assert.equal(
			shouldAnnounceAiApprovedAction("tool", JSON.stringify({ tool: "readFile", path: "a.txt" })),
			false,
			"readFile 由 handler 稍后自播完整 payload，重复发会出两张卡",
		)
		assert.equal(shouldAnnounceAiApprovedAction("use_subagents", "{}"), true, "与既有自动批准路径的播报习惯一致（B6）")
	})
})

describe("结构性：审查先于 ask，全审批点在允许清单内或被显式排除", () => {
	it("ToolResultUtils：送审与转人工播报（先摘半截卡）位于 ask 之前；硬闸旗标可显式跳过", () => {
		const source = readRepo("src/core/task/tools/utils/ToolResultUtils.ts")
		const reviewIdx = source.indexOf("requestAiApproval(config, type, completeMessage, options)")
		const announceIdx = source.indexOf("announceAiApprovalReferral(config, verdict, type)")
		const askIdx = source.indexOf("await config.callbacks.ask(type, completeMessage, false)")
		assert.ok(reviewIdx >= 0, "审批入口必须先送审")
		assert.ok(announceIdx >= 0, "拒绝/失败必须在卡片前播报，且传入 ask 类型（A3：先摘半截卡）")
		assert.ok(askIdx >= 0)
		assert.ok(reviewIdx < askIdx, "审查必须先于 ask（否则审了也白发）")
		assert.ok(announceIdx < askIdx, "转人工播报必须先于 ask（say 先于 ask，KB 12 §12.37 安全侧）")
		// 审查 + 播报 + ask 在每任务锁内串行化；开关关 = 直接走原流程（零行为变化）
		assert.match(source, /withAiApprovalLock\(config/)
		assert.match(source, /isAiApprovalEnabled\(config\)/)
		// B7：AI 放行也可补播报（卡型是 readFile 而 handler 自动路径有播报时用）
		assert.match(source, /announceWhenAiApproved === true/, "announceWhenAiApproved 选项必须在放行播报判定里生效")
		// 硬闸旗标的判定在运行时单源（requestAiApproval 的 options 分支）
		const runtime = readCode("src/core/task/tools/utils/aiApproval.ts")
		assert.match(runtime, /aiReview === false/, "命令权限闸等硬闸可显式跳过送审")
	})

	it("全部审批点调用的 ask 类型都在允许清单评估范围内（runGame 经 tool 白名单排除）", () => {
		const handlersDir = fs.existsSync("src/core/task/tools/handlers")
			? "src/core/task/tools/handlers"
			: "../src/core/task/tools/handlers"
		const types = new Set<string>()
		for (const file of fs.readdirSync(handlersDir)) {
			if (!file.endsWith(".ts")) continue
			const source = readRepo(`src/core/task/tools/handlers/${file}`)
			for (const match of source.matchAll(/askApprovalAndPushFeedback\(\s*(?:\n\s*)?"([a-z_]+)"/g)) {
				types.add(match[1])
			}
		}
		for (const type of types) {
			// 这些类型要么送审（清单内），要么被 shouldAiReview 判 false 走原有流程——两者都合法，
			// 关键是必须落进 shouldAiReview 的已知分支，不能出现「未知类型被误送审」
			const known = [
				"command",
				"tool",
				"use_mcp_server",
				"use_subagents",
				"browser_action_launch",
				"followup",
				"completion_result",
				"command_output",
			].includes(type)
			assert.ok(known, `发现未评估的审批类型 "${type}"：must be classified in shouldAiReview`)
		}
		assert.ok(types.has("command") && types.has("tool") && types.has("use_mcp_server"), "三类主审批点必须存在")
	})

	it("写 handler：范围外写入不送审 + 判词放行并入自动批准条件 + 转人工传类型（先摘卡）", () => {
		const writeToFile = readRepo("src/core/task/tools/handlers/WriteToFileToolHandler.ts")
		assert.match(writeToFile, /isWriteWithinScope\(relPath\)/, "跨身份范围写入不送审（硬人工闸）")
		assert.match(writeToFile, /pathAutoApproved \|\| aiVerdict === "allow"/, "AI 放行并入自动批准条件")
		assert.match(writeToFile, /announceAiApprovalReferral\(config, verdict, "tool"\)/, "转人工先播报且摘半截卡（A3）")

		const applyPatch = readRepo("src/core/task/tools/handlers/ApplyPatchHandler.ts")
		assert.match(applyPatch, /isWriteWithinScope\(message\.path\)/)
		assert.match(applyPatch, /shouldAutoApprove \|\| aiVerdict === "allow"/)
		assert.match(applyPatch, /announceAiApprovalReferral\(config, verdict, "tool"\)/)
	})

	it("命令权限闸强制人工的操作不送审（aiReview: !requiresApprovalPerLLM）", () => {
		const source = readRepo("src/core/task/tools/handlers/ExecuteCommandToolHandler.ts")
		assert.match(source, /\{ aiReview: !requiresApprovalPerLLM \}/)
	})

	it("execute_command 缺 requires_approval 不再报缺参重试：仅显式 false 视为安全，缺失/畸形默认需批准", () => {
		const source = readRepo("src/core/task/tools/handlers/ExecuteCommandToolHandler.ts")
		assert.equal(
			source.includes('sayAndCreateMissingParamError(this.name, "requires_approval")'),
			false,
			"缺 requires_approval 不得再报缺参重试（2026-12-23 deepseek-flash 诊断）",
		)
		assert.match(
			source,
			/requiresApprovalPerLLM = \(requiresApprovalRaw\?\.trim\(\)\.toLowerCase\(\) \?\? ""\) !== "false"/,
			"只认显式 false 为安全，其余一律按需要批准",
		)
	})

	it("AutoApprove.isWriteWithinScope 追加在两个既有方法之后（run-game 顺序断言不被打扰）", () => {
		const source = readRepo("src/core/task/tools/autoApprove.ts")
		const withPathIdx = source.indexOf("async shouldAutoApproveToolWithPath(")
		const withinScopeIdx = source.indexOf("async isWriteWithinScope(")
		assert.ok(withPathIdx >= 0 && withinScopeIdx > withPathIdx, "新方法追加在类尾")
		assert.match(source, /isWriteAllowedByScope\(absPath, cwd\)/, "复用身份范围单一判据")
	})

	it("审计：判词并入既有 tool 事件 detail（成功与异常路径都要，B5），机制单源在纯核心", () => {
		const executor = readCode("src/core/task/ToolExecutor.ts")
		assert.match(executor, /lastAiApprovalMeta/)
		assert.match(executor, /detail: aiDetail/)
		// 判词读取与清空必须发生在 try 之前——工具抛异常时判词也要并进 error 事件
		const readIdx = executor.indexOf("this.taskState.lastAiApprovalMeta")
		assert.ok(readIdx >= 0)
		const tryIdx = executor.indexOf("try {", readIdx)
		assert.ok(tryIdx > readIdx, "判词读取必须先于 try 块（B5）")
		assert.match(executor, /aiApprovalAuditDetail\(/, "审计串构造走 aiApprovalCore 单源")
		// event:"tool" 只许出现在 executeTool 的成功/异常两条路径（诊断包把每条计一次工具调用）
		const toolEventCount = (executor.match(/event: "tool",/g) ?? []).length
		assert.equal(toolEventCount, 2, `tool 事件路径必须保持 2 条（实际 ${toolEventCount}）`)
	})

	it("超限不送审 + 限额单源 + 转人工先摘卡（08 #291/#293/#295）", () => {
		const runtime = readCode("src/core/task/tools/utils/aiApproval.ts")
		const oversizeIdx = runtime.indexOf("isAiApprovalOversized(")
		const handlerIdx = runtime.indexOf("buildApiHandler(")
		assert.ok(oversizeIdx >= 0, "超限判定必须存在")
		assert.ok(handlerIdx > oversizeIdx, "超限判定必须先于 buildApiHandler（超限不建审查请求）")
		assert.ok(!/\b60_000\b/.test(runtime), "超时常量必须引 shared 单源，不得自带字面量")
		assert.ok(!/\b2_400\b/.test(runtime), "输出封顶必须由 AI_APPROVAL_MAX_OUTPUT_CHARS 推导，不得自带字面量")
		// 失败判词分两路：解析器自产原因上聊天（reason），请求失败原文仅审计（error）
		assert.match(runtime, /invalidOutput/, "输出无效与请求失败要区分")
		assert.match(runtime, /error: outcome\.message/, "请求失败原文写 meta.error（仅审计，A4）")

		const core = readCode("src/core/task/tools/utils/aiApprovalCore.ts")
		assert.ok(!core.includes("@core/api"), "纯核心不得依赖 @core/api")
		assert.match(core, /AI_APPROVAL_MAX_INPUT_CHARS/, "输入上限必须在纯核心真正执行")
		const removeIdx = core.indexOf("removeLastPartialAsk(")
		const sayIdx = core.indexOf("sayInfo(")
		assert.ok(removeIdx >= 0 && sayIdx > removeIdx, "转人工先摘卡后 say（A3）")

		// B7：log_diagnose 的卡是 readFile 形，AI 放行必须自播
		const logDiagnose = readCode("src/core/task/tools/handlers/LogDiagnoseToolHandler.ts")
		assert.match(logDiagnose, /announceWhenAiApproved: true/)
	})

	it("开关：state.proto 双落点（Settings 持久化 + UpdateSettingsRequest 写回通道）", () => {
		const proto = readRepo("proto/cline/state.proto")
		assert.match(proto, /optional bool ai_approval_toggled = \d+;\n/)
		const occurrences = (proto.match(/ai_approval_toggled/g) ?? []).length
		assert.ok(occurrences >= 2, `Settings 与 UpdateSettingsRequest 都要有（实际 ${occurrences} 处）`)
		const keys = readRepo("src/shared/storage/state-keys.ts")
		assert.match(keys, /aiApprovalToggled: \{ default: false as boolean \}/, "默认关（实验性）")
	})
})

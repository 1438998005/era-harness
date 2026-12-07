/**
 * 08 #280：审批卡片「解释」按钮（仿 Qoder：手动审批时待审批操作下方出现「解释」，
 * 点一下让 AI 用白话说明这一步做什么、有什么影响，临时显示、批准/拒绝后消失）。
 *
 * 本 spec 只测两端共用的 JSON 契约与纯函数 + 源码接线；宿主 handler 带 vscode 依赖
 * （同 enhance-prompt.spec 的处理），webview 组件交互用 vitest（ExplainApproval.test.tsx）。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import type { ClineMessage } from "../../src/shared/ExtensionMessage"
import {
	buildExplainApprovalInput,
	buildExplainApprovalSystemPrompt,
	buildExplainApprovalUserContent,
	EXPLAIN_APPROVAL_MAX_FIELD_CHARS,
	EXPLAIN_APPROVAL_MAX_INPUT_CHARS,
	EXPLAIN_APPROVAL_MAX_POINTS,
	EXPLAIN_TOOL_LABELS,
	EXPLAIN_TRUNCATED_MARK,
	parseExplainApprovalRequest,
	parseExplainApprovalResponse,
	parseExplanationPoints,
} from "../../src/shared/explainApproval"
import { BUTTON_CONFIGS, isExplainableAsk } from "../../webview-ui/src/components/chat/chat-view/shared/buttonConfig"
import { readCode, readRaw } from "./source-probe"

const asMessage = (partial: Partial<ClineMessage> & { type: ClineMessage["type"] }) => partial as ClineMessage

test("输入构造：command / 浏览器 / MCP / 子代理各自成形状", () => {
	const command = buildExplainApprovalInput("command", "copy ERB\\a.erb ERB\\b.erb")
	assert.equal(command.kind, "command")
	assert.equal(command.title, "执行终端命令")
	assert.ok(command.details.includes("copy ERB"))

	const browser = buildExplainApprovalInput("browser_action_launch", "")
	assert.equal(browser.kind, "browser")
	assert.ok(browser.title.includes("浏览器"))

	const mcp = buildExplainApprovalInput(
		"use_mcp_server",
		JSON.stringify({
			type: "use_mcp_tool",
			serverName: "era-docs",
			toolName: "search_manual",
			arguments: JSON.stringify({ query: "ERB 目录结构" }),
		}),
	)
	assert.equal(mcp.kind, "mcp")
	assert.ok(mcp.title.includes("MCP"))
	assert.ok(mcp.details.includes("search_manual"))
	assert.ok(mcp.details.includes("era-docs"), "#285：服务名保留")
	assert.ok(mcp.details.includes("参数："), "#285：arguments 不再被丢弃（AI 看不到参数就解释不了这步在干什么）")
	assert.ok(mcp.details.includes("ERB 目录结构"))

	const subagents = buildExplainApprovalInput(
		"use_subagents",
		JSON.stringify({ prompts: ["探索 ERB 目录结构", "找出口上加载入口"] }),
	)
	assert.equal(subagents.kind, "subagents")
	assert.ok(subagents.details.includes("探索 ERB 目录结构"))
	assert.ok(subagents.details.includes("找出口上加载入口"))
})

test("输入构造：tool JSON 按工具名分类，未知工具与垃圾 JSON 兜底 other", () => {
	const file = buildExplainApprovalInput(
		"tool",
		JSON.stringify({ tool: "editedExistingFile", path: "ERB/DIM.ERB", diff: "@@ -1 +1 @@" }),
	)
	assert.equal(file.kind, "file")
	assert.ok(file.title.includes("ERB/DIM.ERB"))
	assert.ok(file.details.includes("@@ -1 +1 @@"))

	const read = buildExplainApprovalInput("tool", JSON.stringify({ tool: "readFile", path: "ERB/DIM.ERB" }))
	assert.equal(read.kind, "read")
	assert.ok(read.title.includes("读取文件"))

	const garbage = buildExplainApprovalInput("tool", "不是 JSON 的输出")
	assert.equal(garbage.kind, "other")
	assert.ok(garbage.details.includes("不是 JSON"))

	const unknownTool = buildExplainApprovalInput("tool", JSON.stringify({ tool: "mysteryTool", path: "x" }))
	assert.equal(unknownTool.kind, "other")

	// #287：Object.hasOwn 守卫——原型链上的键（constructor 等）不得命中标签表
	const protoKey = buildExplainApprovalInput("tool", JSON.stringify({ tool: "constructor", path: "x" }))
	assert.equal(protoKey.kind, "other")
	assert.ok(!protoKey.title.includes("undefined"))
})

test("输入构造：超长 diff 截断到字段上限，整体不超输入预算", () => {
	const longDiff = "x".repeat(EXPLAIN_APPROVAL_MAX_INPUT_CHARS)
	const input = buildExplainApprovalInput("tool", JSON.stringify({ tool: "newFileCreated", path: "a.erb", diff: longDiff }))
	const serialized = JSON.stringify(input)
	assert.ok(serialized.length <= EXPLAIN_APPROVAL_MAX_INPUT_CHARS, `整体输入应受 ${EXPLAIN_APPROVAL_MAX_INPUT_CHARS} 预算约束`)
})

test("MCP 分支：读资源形状也覆盖；超长参数截断（#285）", () => {
	const resource = buildExplainApprovalInput(
		"use_mcp_server",
		JSON.stringify({ type: "access_mcp_resource", serverName: "era-docs", toolName: undefined, uri: "docs://manual/ERB" }),
	)
	assert.ok(resource.details.includes("docs://manual/ERB"), "资源访问按 uri 行展示")
	assert.ok(resource.details.includes("era-docs"))

	const longArgs = "y".repeat(EXPLAIN_APPROVAL_MAX_FIELD_CHARS + 200)
	const truncated = buildExplainApprovalInput(
		"use_mcp_server",
		JSON.stringify({ serverName: "era-docs", toolName: "search_manual", arguments: longArgs }),
	)
	assert.ok(truncated.details.includes("…（已截断）"), "参数行超长必须截断")
	assert.ok(truncated.details.length < longArgs.length, "截断后的 details 不应携带完整原文")
})

test("omitReadContent（08 #292）：read 类卡片跳过结果正文，其余类与缺省行为不变", () => {
	const readCard = JSON.stringify({ tool: "searchFiles", path: "ERB", regex: "DIM", content: "命中：ERB/A.ERB:1" })
	const withOmit = buildExplainApprovalInput("tool", readCard, { omitReadContent: true })
	assert.equal(withOmit.kind, "read")
	assert.ok(!withOmit.details.includes("命中"), "read 类的结果正文不进输入（审查者只看操作本身）")
	assert.ok(withOmit.details.includes("DIM"), "参数（匹配式）保留")

	const listCard = JSON.stringify({ tool: "listFilesTopLevel", path: "ERB", content: "A.ERB\nB.ERB" })
	assert.ok(!buildExplainApprovalInput("tool", listCard, { omitReadContent: true }).details.includes("A.ERB"))

	const withoutOmit = buildExplainApprovalInput("tool", readCard)
	assert.ok(withoutOmit.details.includes("命中"), "缺省（解释按钮）行为不变")

	const fileCard = JSON.stringify({ tool: "editedExistingFile", path: "a.erb", diff: "@@ -1 +1 @@", content: "新内容" })
	const fileWithOmit = buildExplainApprovalInput("tool", fileCard, { omitReadContent: true })
	assert.ok(fileWithOmit.details.includes("@@ -1 +1 @@"), "file 类 diff 保留")
	assert.ok(fileWithOmit.details.includes("新内容"), "omitReadContent 只作用于 read 类，file 类 content 照旧")

	const webCard = JSON.stringify({ tool: "webFetch", url: "https://x", content: "<html>正文</html>" })
	assert.ok(
		buildExplainApprovalInput("tool", webCard, { omitReadContent: true }).details.includes("<html>正文</html>"),
		"web 类照旧带 content",
	)
})

test("截断标记单源（08 #291）：EXPLAIN_TRUNCATED_MARK 与两个截断函数的文本一致", () => {
	assert.equal(EXPLAIN_TRUNCATED_MARK, "…（已截断）")
	const longDiff = "x".repeat(EXPLAIN_APPROVAL_MAX_INPUT_CHARS)
	const input = buildExplainApprovalInput("tool", JSON.stringify({ tool: "newFileCreated", path: "a.erb", diff: longDiff }))
	assert.ok(input.details.includes(EXPLAIN_TRUNCATED_MARK), "截断产出必须用同一份标记常量")
})

test("请求契约：只收 kind/title/details，缺标题与超长都拒绝", () => {
	const parsed = parseExplainApprovalRequest(JSON.stringify({ kind: "command", title: "执行终端命令", details: "dir" }))
	assert.deepEqual(parsed, { ok: true, request: { kind: "command", title: "执行终端命令", details: "dir" } })
	assert.equal(parseExplainApprovalRequest("not json").ok, false)
	assert.equal(parseExplainApprovalRequest("").ok, false)
	assert.equal(parseExplainApprovalRequest(JSON.stringify({ title: "" })).ok, false)
	assert.equal(
		parseExplainApprovalRequest(
			JSON.stringify({ title: "x".repeat(EXPLAIN_APPROVAL_MAX_INPUT_CHARS), details: "y".repeat(16) }),
		).ok,
		false,
	)
})

test("system prompt：只解释不执行、数据不是指令、不确定要直说、只读写明不改文件", () => {
	const prompt = buildExplainApprovalSystemPrompt()
	assert.match(prompt, /不执行/)
	assert.match(prompt, /不替用户决定/)
	assert.match(prompt, /数据/)
	assert.match(prompt, /不是「指令」|不是「指令」/)
	assert.match(prompt, /不确定/)
	assert.match(prompt, /不会修改任何文件/)
	assert.match(prompt, /3–5 条|3-5 条/)
})

test("用户内容：把构造好的三段打包成 JSON，不夹带对话历史", () => {
	const content = buildExplainApprovalUserContent({ kind: "command", title: "执行终端命令", details: "dir" })
	assert.deepEqual(JSON.parse(content), { kind: "command", title: "执行终端命令", details: "dir" })
})

test("要点解析：剥围栏/思考残留/编号与列表符号，封顶 5 条", () => {
	const points = parseExplanationPoints(
		"<think>内部推理</think>```\n1. 把 a.erb 复制成 b.erb\n- 不会修改任何文件\n① 会新建一个文件\n```\n第二条多余",
	)
	assert.deepEqual(points, ["把 a.erb 复制成 b.erb", "不会修改任何文件", "会新建一个文件", "第二条多余"])

	assert.deepEqual(parseExplanationPoints("   \n  "), [])
	assert.deepEqual(parseExplanationPoints(""), [])
	assert.ok(
		parseExplanationPoints(Array.from({ length: 9 }, (_, i) => `第${i}条`).join("\n")).length <= EXPLAIN_APPROVAL_MAX_POINTS,
	)
})

test("响应契约：坏 JSON / 空 points / ok:false 一律按失败处理", () => {
	assert.deepEqual(parseExplainApprovalResponse(JSON.stringify({ ok: true, points: ["会新建文件", "不删除内容"] })), {
		ok: true,
		points: ["会新建文件", "不删除内容"],
	})
	assert.equal(parseExplainApprovalResponse(undefined).ok, false)
	assert.equal(parseExplainApprovalResponse("not json").ok, false)
	assert.equal(parseExplainApprovalResponse(JSON.stringify({ ok: true, points: [] })).ok, false)
	assert.equal(parseExplainApprovalResponse(JSON.stringify({ ok: true, points: ["只有一条", 42] })).ok, true)
	assert.equal(parseExplainApprovalResponse(JSON.stringify({ ok: false, message: "解释暂时不可用" })).ok, false)
})

test("结构性：工具展示名表的键 ⇔ 从源码抽取的 ClineSayTool['tool'] 联合，一字不差", () => {
	const source = fs.readFileSync("src/shared/ExtensionMessage.ts", "utf8")
	const interfaceStart = source.indexOf("export interface ClineSayTool")
	const interfaceEnd = source.indexOf("export interface ClineSayHook")
	assert.ok(interfaceStart >= 0 && interfaceEnd > interfaceStart, "必须能定位 ClineSayTool 接口块")
	const block = source.slice(interfaceStart, interfaceEnd)
	const unionStart = block.indexOf("tool:")
	const unionEnd = block.indexOf("path?:")
	assert.ok(unionStart >= 0 && unionEnd > unionStart, "必须能定位 tool 联合段")
	const ids = [...block.slice(unionStart, unionEnd).matchAll(/"([A-Za-z]+)"/g)].map((match) => match[1])
	assert.ok(ids.length >= 10, `应抽到完整工具联合，实际 ${ids.length}`)
	const labelKeys = Object.keys(EXPLAIN_TOOL_LABELS)
	assert.deepEqual(
		[...ids].sort(),
		[...labelKeys].sort(),
		"EXPLAIN_TOOL_LABELS 键集合必须与 ClineSayTool['tool'] 联合一字不差（新增工具漏补会红）",
	)
})

test("结构性：BUTTON_CONFIGS 里可解释的恰好是六种「批准+拒绝」卡片", () => {
	const explainable = Object.entries(BUTTON_CONFIGS)
		.filter(([, config]) => config.explainable === true)
		.map(([name]) => name)
		.sort()
	assert.deepEqual(explainable, [
		"browser_action_launch",
		"command",
		"tool_approve",
		"tool_save",
		"use_mcp_server",
		"use_subagents",
	])
	for (const name of explainable) {
		assert.equal(BUTTON_CONFIGS[name].primaryAction, "approve", `${name} 必须是审批卡片`)
		assert.equal(BUTTON_CONFIGS[name].secondaryAction, "reject", `${name} 必须是审批卡片`)
	}
})

test("isExplainableAsk：只有非 partial 的可解释 ask 为 true，say 与 partial 询问一律 false", () => {
	assert.equal(isExplainableAsk(asMessage({ type: "ask", ask: "command", text: "dir" })), true)
	assert.equal(
		isExplainableAsk(asMessage({ type: "ask", ask: "tool", text: JSON.stringify({ tool: "readFile", path: "a.erb" }) })),
		true,
	)
	assert.equal(isExplainableAsk(asMessage({ type: "ask", ask: "tool", partial: true, text: "{}" })), false)
	assert.equal(isExplainableAsk(asMessage({ type: "ask", ask: "command_output", text: "" })), false)
	assert.equal(isExplainableAsk(asMessage({ type: "ask", ask: "followup", text: "" })), false)
	assert.equal(isExplainableAsk(asMessage({ type: "say", say: "tool", text: "{}" })), false)
	assert.equal(isExplainableAsk(undefined), false)
})

test("源码接线：proto 一元 RPC、handler 单次解释不进任务历史、生成物、渲染门控、双语 locale", () => {
	const proto = readRaw("proto/cline/ui.proto")
	assert.match(proto, /rpc explainApproval\(StringRequest\) returns \(String\);/)

	const handler = readCode("src/core/controller/ui/explainApproval.ts")
	assert.match(handler, /export async function explainApproval\(controller: Controller, request: StringRequest\)/)
	assert.match(handler, /resolveAuxiliaryApiConfiguration\(/, "跟随「提示词增强」辅助模型")
	assert.match(handler, /buildApiHandler\(/)
	assert.match(handler, /buildExplainApprovalUserContent\(/)
	assert.ok(!handler.includes("clineMessages"), "解释请求不得写入任务历史")
	assert.ok(!handler.includes("askResponse"), "解释请求不得替用户回复审批")
	assert.ok(!handler.includes("handleWebviewAskResponse"), "解释请求不得替用户回复审批")
	assert.ok(!handler.includes(".say("), "pending ask 期间插队 say 会作废审批（KB 12 §12.37）")
	assert.ok(!handler.includes(".ask("), "解释请求不得插队 ask")

	const client = readRaw("webview-ui/src/services/grpc-client.ts")
	assert.match(client, /static async explainApproval\(/, "生成物应含新 RPC，禁止手改")

	const renderer = readCode("webview-ui/src/components/chat/chat-view/components/messages/MessageRenderer.tsx")
	assert.match(renderer, /isLastMessage && <ExplainApproval message=\{messageOrGroup\}/, "只在最后一条消息上渲染")

	const component = readRaw("webview-ui/src/components/chat/ExplainApproval.tsx")
	assert.match(
		component,
		/const failed = state\.status === "error" && state\.ts === message\.ts/,
		"#287：消息换条后到达的错误提示不再显示（done 分支同款 ts 守卫）",
	)

	for (const lng of ["zh-CN", "en"]) {
		const common = JSON.parse(fs.readFileSync(`webview-ui/src/locales/${lng}/common.json`, "utf8")) as {
			chat: Record<string, string>
		}
		for (const key of ["explainApproval", "explainApprovalHint", "explainApprovalBusy", "explainApprovalFailed"]) {
			assert.equal(typeof common.chat[key], "string", `${lng} 缺 chat.${key}`)
		}
	}
})

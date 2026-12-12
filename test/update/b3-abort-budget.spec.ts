/**
 * KB 08 #308 / B3：
 * ① 发送前按「这一轮实际装配量」再估一次预算（已知模型才裁，未知模型不裁）；
 * ② 同一个任务的终止流程只跑一次（取消 / 清任务 / 流失败共用同一个 Promise）；
 * ③ 取消清理「一个失败不拖垮其余」，并把没做完的收尾单独报出来。
 *
 * 预算部分是纯函数直测；终止流程部分用源码结构断言——它需要完整的 Task 实例
 * （vscode、终端、MCP、影子 git）才能跑起来，替身成本远高于收益。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import {
	estimatePreSendBudget,
	estimateTokensFromText,
	shouldTruncateMessages,
} from "../../src/core/context/context-management/request-budget"

const REPO_ROOT = process.cwd()
const readCode = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")
const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")

/** 造一段纯 ASCII 文本，长度可控且不含换行以外的特殊字符 */
const ascii = (chars: number) => "a".repeat(chars)

test("① 文本→token 估算：空值归零，ASCII 4 字符≈1 token，中文 1 字≈1 token", () => {
	assert.equal(estimateTokensFromText(""), 0)
	assert.equal(estimateTokensFromText(ascii(4)), 1)
	assert.equal(estimateTokensFromText(ascii(400)), 100)
	assert.equal(estimateTokensFromText("中".repeat(100)), 100, "中文必须按 1 字 1 token 算，不能按 2 字符 1 token 低估")
	assert.ok(estimateTokensFromText("中文abc") >= 2, "中英混排至少要覆盖中文字数")
})

test("② 已知模型：装配量超预算要报「该裁」并给出超出多少", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: 64_000,
		maxTokens: 8_192,
		systemPrompt: ascii(80_000), // 20k token
		toolsJson: ascii(40_000), // 10k token
		messagesJson: ascii(400_000), // 100k token
	})

	assert.equal(estimate.modelKnown, true)
	assert.equal(estimate.effectiveInputBudget, 64_000, "输入输出独立的模型不扣预留")
	assert.equal(estimate.estimatedTokens, 130_000)
	assert.equal(estimate.exceeded, true)
	assert.equal(estimate.overBy, 130_000 - 64_000)
	assert.equal(estimate.nonMessageTokens, 30_000)
	assert.equal(estimate.messagesTokens, 100_000)
	assert.equal(shouldTruncateMessages(estimate), true)
})

test("③ 窗口含输出的模型：预算要先扣预留输出，再比较", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: 128_000,
		maxTokens: 96_000,
		contextWindowIncludesOutput: true,
		systemPrompt: ascii(80_000), // 20k token
		toolsJson: "",
		messagesJson: ascii(120_000), // 30k token
	})

	assert.equal(estimate.reservedOutput, 96_000)
	assert.equal(estimate.effectiveInputBudget, 32_000)
	assert.equal(estimate.estimatedTokens, 50_000)
	assert.equal(estimate.exceeded, true, "满窗口径会误判为够用，扣预留后必须报超")
})

test("④ 未知模型（目录没有可信窗口）：照常算数，但标记为「不可据此裁剪」", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: undefined,
		maxTokens: undefined,
		systemPrompt: ascii(1_600_000),
		toolsJson: ascii(400_000),
		messagesJson: ascii(8_000_000),
	})

	assert.equal(estimate.modelKnown, false)
	assert.equal(estimate.exceeded, true, "按兜底窗口算出来的超限也要如实报")
	assert.equal(shouldTruncateMessages(estimate), false, "未知模型绝不按估算裁")
})

test("⑤ 装配量在预算内时不制造多余的裁剪", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: 200_000,
		maxTokens: 8_192,
		systemPrompt: ascii(80_000),
		toolsJson: ascii(40_000),
		messagesJson: ascii(400_000),
	})
	assert.equal(estimate.exceeded, false)
	assert.equal(estimate.overBy, 0)
	assert.equal(shouldTruncateMessages(estimate), false)
})

test("⑤-b 系统提示+工具已吃掉九成预算：不裁对话（裁了也救不回来，只会白丢历史）", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: 64_000,
		maxTokens: 8_192,
		systemPrompt: ascii(230_000), // 57.5k token
		toolsJson: ascii(10_000), // 2.5k token
		messagesJson: ascii(80_000), // 20k token
	})
	assert.equal(estimate.exceeded, true)
	assert.equal(shouldTruncateMessages(estimate), false, "非对话部分占 93% 时，截断对话毫无意义")
})

test("⑤-c 非对话部分占一半：照常裁对话", () => {
	const estimate = estimatePreSendBudget({
		contextWindow: 64_000,
		maxTokens: 8_192,
		systemPrompt: ascii(80_000),
		toolsJson: ascii(40_000),
		messagesJson: ascii(400_000),
	})
	assert.equal(shouldTruncateMessages(estimate), true)
})

test("⑥ 终止流程：同一任务只跑一次，后来者等同一个 Promise", () => {
	const code = stripComments(readCode("src/core/task/index.ts"))
	const abortBody = code.slice(code.indexOf("async abortTask()"), code.indexOf("private abortPromise?"))

	assert.ok(abortBody.includes("if (!this.abortPromise)"), "abortTask 必须先看有没有在跑")
	assert.ok(abortBody.includes("this.abortPromise = this.performAbortTask()"), "第一次调用才真正启动清理")
	assert.ok(abortBody.includes("return this.abortPromise"), "后来者必须等同一个 Promise")
	assert.ok(!abortBody.includes("this.abortTask()"), "abortTask 不能递归调自己")
	assert.ok(code.includes("private async performAbortTask()"), "真正的清理体必须被单独命名")
})

test("⑦ 取消清理：撤回失败不阻断其余释放，并且要单独报出来", () => {
	const code = stripComments(readCode("src/core/task/index.ts"))
	// 注：注释已被剥离，这里只能用代码标记切片，不能用 "PHASE 7" 这类注释文案
	const phase7 = code.slice(code.indexOf("const cleanupErrors"), code.indexOf("releaseTaskLock(this.taskId)"))

	assert.match(phase7, /try\s*{\s*await this\.diffViewProvider\.revertChanges\(\)/, "撤回必须在自己的 try 里")
	assert.ok(phase7.includes("cleanupErrors.push"), "撤回失败要记进 cleanupErrors 而不能抛穿")
	assert.ok(
		phase7.indexOf("cleanupErrors.push") < phase7.indexOf("this.mcpHub.clearNotificationCallback()"),
		"顺序必须是「先兜住撤回错误」再继续释放 MCP 回调",
	)
	assert.ok(phase7.includes("this.FocusChainManager.dispose()"), "FocusChain 必须照常释放")
	assert.ok(phase7.includes("await this.presentationScheduler.dispose()"), "演示队列必须照常释放")
	assert.ok(phase7.includes("HostProvider.window"), "没做完的收尾要单独告诉用户，而不是只写日志")
	assert.ok(phase7.includes("cleanupErrors.join"), "报告里要能看到具体哪几项")
})

test("⑧ 发送前预算接在请求装配之后，且只在「可裁」时才裁", () => {
	const code = stripComments(readCode("src/core/task/index.ts"))
	assert.ok(code.includes("estimatePreSendBudget({"), "必须在装配完成后调用估算")
	assert.ok(code.includes("shouldTruncateMessages(preSendBudget)"), "裁剪开关必须走统一判据")

	const decision = code.slice(
		code.indexOf("if (shouldTruncateMessages(preSendBudget))"),
		code.indexOf("const lastUserMessageText"),
	)
	assert.ok(decision.includes("getNextTruncationRange"), "裁剪必须复用既有区间截断，而不是另造一套切片")
	assert.ok(decision.includes('"half"'), "一次只裁一半，与既有恢复口径一致")
	assert.ok(decision.includes("getTruncatedMessages"), "裁完要重新取截断后的历史")
})

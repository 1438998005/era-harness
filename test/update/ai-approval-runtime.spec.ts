/**
 * 08 #295/#298：AI 审批纯核心（aiApprovalCore.ts）的运行时行为回归。
 *
 * aiApprovalCore 不 import @core/api / vscode（照 ask-race.ts、taskBusy.ts 先例，
 * 依赖收成原始值 / 结构最小对象），本 spec 直接驱动它：每任务锁、用户指令收集、
 * 收流与超时、超限判定、转人工播报顺序、审计串。宿主接线（辅助模型 / buildApiHandler /
 * 判词落盘 / 播报选项）在 ai-approval.spec.ts 用源码结构断言守。
 */
import assert from "node:assert/strict"
import test from "node:test"
import {
	type AiApprovalMeta,
	aiApprovalAuditDetail,
	announceAiApprovalReferral,
	buildAiApprovalPayload,
	collectUserInstructions,
	isAiApprovalEnabled,
	isAiApprovalOversized,
	runAiReview,
	withAiApprovalLock,
} from "../../src/core/task/tools/utils/aiApprovalCore"
import { AI_APPROVAL_MAX_INPUT_CHARS } from "../../src/shared/aiApproval"
import { EXPLAIN_TRUNCATED_MARK } from "../../src/shared/explainApproval"

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

test("每任务锁：同一任务串行化（前一条完整结束才放后一条）", async () => {
	const events: string[] = []
	const p1 = withAiApprovalLock({ enabled: true, lockKey: "t1" }, async () => {
		events.push("a-start")
		await delay(20)
		events.push("a-end")
	})
	const p2 = withAiApprovalLock({ enabled: true, lockKey: "t1" }, async () => {
		events.push("b-start")
		events.push("b-end")
	})
	await Promise.all([p1, p2])
	assert.deepEqual(events, ["a-start", "a-end", "b-start", "b-end"])
})

test("每任务锁：前一条抛异常也必须释放（下一条照常执行），锁键不同互不阻塞", async () => {
	await assert.rejects(
		withAiApprovalLock({ enabled: true, lockKey: "t2" }, async () => {
			throw new Error("boom")
		}),
		/boom/,
	)
	const ran: string[] = []
	await withAiApprovalLock({ enabled: true, lockKey: "t2" }, async () => {
		ran.push("ran")
	})
	assert.deepEqual(ran, ["ran"], "异常后锁必须释放，否则该任务后续审批全部卡死")

	const events: string[] = []
	const p1 = withAiApprovalLock({ enabled: true, lockKey: "t2" }, async () => {
		events.push("a-start")
		await delay(20)
		events.push("a-end")
	})
	await withAiApprovalLock({ enabled: true, lockKey: "other-task" }, async () => {
		events.push("b-start")
	})
	await p1
	assert.ok(events.indexOf("b-start") <= events.indexOf("a-end"), "不同任务不排队")
})

test("每任务锁：开关关 = 不锁（并发照常交错，零行为变化）", async () => {
	const events: string[] = []
	const p1 = withAiApprovalLock({ enabled: false, lockKey: "t3" }, async () => {
		events.push("a-start")
		await delay(20)
		events.push("a-end")
	})
	const p2 = withAiApprovalLock({ enabled: false, lockKey: "t3" }, async () => {
		events.push("b-start")
		events.push("b-end")
	})
	await Promise.all([p1, p2])
	assert.ok(events.indexOf("b-start") < events.indexOf("a-end"), "开关关时后一条不等前一条")
})

test("开关判据：toggled 为 true 且非子代理才开；其余一律关", () => {
	assert.equal(isAiApprovalEnabled({ aiApprovalToggled: true }), true)
	assert.equal(isAiApprovalEnabled({ aiApprovalToggled: false }), false)
	assert.equal(isAiApprovalEnabled({ aiApprovalToggled: true, isSubagentExecution: true }), false, "子代理永不审")
	assert.equal(isAiApprovalEnabled({}), false, "读不到设置 = 关")
})

test("用户指令收集：只收 say=task / user_feedback 的非空文本，按时间序（旧→新）", () => {
	const messages = [
		{ say: "task", text: "第一条任务指令" },
		{ say: "text", text: "助手正文，不收" },
		{ say: "user_feedback", text: "用户反馈" },
		{ say: "user_feedback", text: "   " }, // 空白不收
		{ say: "task", text: "最新的任务指令" },
		{ type: "say", text: "没有 say 字段的杂讯" },
	]
	assert.deepEqual(collectUserInstructions(messages), ["第一条任务指令", "用户反馈", "最新的任务指令"])
})

test("用户指令收集：单条 2,000 封顶、总量 4,000 硬上限（装不下的整条丢弃，保最新）", () => {
	const long = "x".repeat(2_500)
	const collected = collectUserInstructions([{ say: "task", text: long }])
	assert.equal(collected.length, 1)
	assert.equal(collected[0]!.length, 2_000, "单条截到 2,000")

	// 三条各 1,500：只装得下最新两条（1,500 + 1,500 = 3,000 ≤ 4,000；再加一条就超）——
	// 丢弃最旧的一条而不是拦腰截半条（半条指令可能截掉关键限定语，比缺上下文更危险）
	const items = [1, 2, 3].map((n) => ({ say: "task", text: `第${n}条${"y".repeat(1_497)}` }))
	const three = collectUserInstructions(items)
	assert.deepEqual(
		three.map((t) => t.slice(0, 8)),
		["第2条yyyyy", "第3条yyyyy"],
		"最旧的一条整体丢弃，最新的完整保留",
	)
	assert.ok(three.join("").length <= 4_000, "总量硬上限 4,000")
})

test("payload 构造：环境 + 用户指令 + action 三段，形状不变", () => {
	const payload = buildAiApprovalPayload({ cwd: "D:/ws", platform: "win32" }, ["做 Y"], {
		kind: "file",
		title: "修改文件：a.erb",
		details: "diff：…",
	})
	assert.deepEqual(JSON.parse(payload), {
		environment: { cwd: "D:/ws", platform: "win32" },
		userInstructions: ["做 Y"],
		action: { kind: "file", title: "修改文件：a.erb", details: "diff：…" },
	})
})

test("超限判定：带截断标记或 payload 超输入预算即 true（08 #291）", () => {
	const clean = { kind: "file" as const, title: "t", details: "d" }
	assert.equal(isAiApprovalOversized(clean, JSON.stringify(clean)), false)

	assert.equal(
		isAiApprovalOversized({ kind: "file", title: "t", details: `d${EXPLAIN_TRUNCATED_MARK}` }, "{}"),
		true,
		"明细带截断标记 = 缺尾内容，不送审",
	)
	const big = { kind: "file" as const, title: "t", details: "a".repeat(AI_APPROVAL_MAX_INPUT_CHARS + 1) }
	assert.equal(isAiApprovalOversized(big, JSON.stringify(big)), true, "payload 超输入预算也不送审")
})

type Chunk = { type: string; text?: string }

async function* streamOf(chunks: Chunk[]) {
	for (const chunk of chunks) {
		yield chunk
	}
}

test("runAiReview：合法输出解析成判词；非 text 分块跳过", async () => {
	const outcome = await runAiReview({
		createStream: () =>
			streamOf([
				{ type: "usage", text: "杂讯" },
				{ type: "text", text: '{"risk":"low","decision":"allow"}' },
			]),
		timeoutMs: 1_000,
	})
	assert.ok(outcome.ok, `应解析成功：${outcome.ok ? "" : outcome.message}`)
	assert.equal(outcome.decision.risk, "low")
	assert.equal(outcome.decision.decision, "allow")
})

test("runAiReview：输出无效 → 失败并标记 invalidOutput（解析器自产原因可上聊天）", async () => {
	const outcome = await runAiReview({
		createStream: () => streamOf([{ type: "text", text: "模型没给 JSON" }]),
		timeoutMs: 1_000,
	})
	assert.ok(!outcome.ok)
	assert.equal(outcome.invalidOutput, true)
	assert.equal(outcome.message, "审查输出里没有 JSON")
})

test("runAiReview：流中途抛错 → 失败带回原始报错（不吞、不标 invalidOutput）", async () => {
	async function* throwing() {
		yield { type: "text", text: "前半" }
		throw new Error("流炸了")
	}
	const outcome = await runAiReview({ createStream: throwing, timeoutMs: 1_000 })
	assert.ok(!outcome.ok)
	assert.match(outcome.message, /流炸了/)
	assert.notEqual(outcome.invalidOutput, true, "请求失败类的原因只进审计，不上聊天")
})

test("runAiReview：超时触发 abort 并按失败返回", async () => {
	let aborted = 0
	async function* hanging() {
		await new Promise<void>(() => {})
		yield { type: "text", text: "永远不会到这里" }
	}
	const outcome = await runAiReview({
		createStream: hanging,
		abort: () => {
			aborted++
		},
		timeoutMs: 20,
	})
	assert.ok(!outcome.ok)
	assert.match(outcome.message, /超时/)
	assert.equal(aborted, 1, "超时必须触发 abort，不能让请求悬着")
})

test("runAiReview：输出封顶后停止消费（不无限拉流）", async () => {
	let produced = 0
	async function* endless() {
		while (true) {
			produced++
			yield { type: "text", text: "x".repeat(8) }
		}
	}
	const outcome = await runAiReview({ createStream: endless, timeoutMs: 5_000, outputCap: 10 })
	assert.equal(produced, 2, "buffer 超 10 后必须 break：只消费 2 块")
	assert.ok(!outcome.ok, "封顶后的 buffer 已不是合法 JSON，按失败转人工")
})

test("转人工播报：先摘半截审批卡再 say（顺序反了 ask 会另起一张卡）", async () => {
	const calls: string[] = []
	await announceAiApprovalReferral(
		{
			lastMeta: { verdict: "deny", reason: "不可逆删除" },
			removeLastPartialAsk: (type) => {
				calls.push(`remove:${type}`)
			},
			sayInfo: (text) => {
				calls.push(`say:${text}`)
			},
		},
		"deny",
		"tool",
	)
	assert.deepEqual(calls, ["remove:tool", "say:AI 审批把这一步转交人工：不可逆删除"])
})

test("转人工播报：只有 meta.reason 上聊天；失败无理由给完整固定句", async () => {
	const calls: string[] = []
	await announceAiApprovalReferral(
		{
			lastMeta: { verdict: "failed", error: "原始报错仅审计" },
			removeLastPartialAsk: () => {},
			sayInfo: (text) => {
				calls.push(text)
			},
		},
		"failed",
		"command",
	)
	assert.deepEqual(calls, ["AI 审批未放行（转人工）：审查请求失败或超时。"], "error 字段不得出现在聊天文案里")
})

test("审计串：verdict/risk/reason/error 全量并入，无 meta 时返回 undefined", () => {
	assert.equal(aiApprovalAuditDetail(undefined), undefined)
	assert.equal(aiApprovalAuditDetail({ verdict: "allow" }), "ai_approval=allow")
	assert.equal(
		aiApprovalAuditDetail({ verdict: "deny", risk: "high", reason: "不可逆", error: "网络错误" }),
		"ai_approval=deny;risk=high;reason=不可逆;error=网络错误",
	)
})

test("AiApprovalMeta 形状与类型导出可用（判词元数据三字段 + 审计 error）", () => {
	const meta: AiApprovalMeta = { verdict: "failed", error: "timeout" }
	assert.equal(meta.verdict, "failed")
})

/**
 * 解析验证诊断源（verify-diagnostics）的回归测试。
 *
 * 核心不变式：
 * 1. 聚合器逐行吃 `警告LvN:...` 文本，非诊断行忽略；文件/消息按工程根归一。
 * 2. `debug/console.log` 只有 mtime 不早于本次启动才算本次（调试窗口关闭时才写出，
 *    强杀会留下上一次的旧转储）；过期文件不解析。
 * 3. 来源选择：输出流与 console.log 取条数多者，两者都为空才退回 Analysis.log。
 *
 * 全程用临时目录，不碰真实游戏目录。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { chooseDiagnosticSource, collectConsoleLogDiagnostics, createDiagnosticSink } from "../../src/core/era/verify-diagnostics"

const GAME_ROOT = "D:\\proj\\game"

// —— 聚合器 ——

test("聚合器：逐行解析、非诊断行忽略、消息内行号归一", () => {
	const sink = createDiagnosticSink(GAME_ROOT)
	sink.addLine(`警告Lv2:${GAME_ROOT}\\ERB\\A.ERB:第141行:%%中的表达式结果不是字符串`)
	sink.addLine(`警告Lv2:${GAME_ROOT}\\ERB\\A.ERB:第143行:%%中的表达式结果不是字符串`)
	sink.addLine(`警告Lv2:${GAME_ROOT}\\ERB\\B.ERB:第3行:函数"@X"已经被定义过(${GAME_ROOT}\\ERB\\C.ERB的552行)`)
	sink.addLine("（字符画刷屏）")
	sink.addLine("文件解析完成：结果输出至Analysis.log")
	sink.addLine("")
	const snap = sink.snapshot()
	assert.equal(snap.total, 3)
	const dup = snap.classes.find((c) => c.message.includes("已经被定义过"))
	assert.ok(dup, "已被定义过类应被聚合")
	assert.equal(dup.count, 1)
	assert.equal(dup.message.includes("552"), false, "消息内嵌行号应归一")
	assert.match(dup.message, /<root>/, "消息里的工程根应替换为占位")
})

// —— console.log ——

test("collectConsoleLogDiagnostics：文件缺失返回 undefined（不重试拖慢）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-verifydiag-"))
	try {
		const result = await collectConsoleLogDiagnostics({
			consoleLogPath: path.join(dir, "debug", "console.log"),
			startedAtMs: Date.now(),
			retries: 0,
		})
		assert.equal(result, undefined)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("collectConsoleLogDiagnostics：本次写入的转储全量解析，不拼文件头", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-verifydiag-"))
	try {
		const logDir = path.join(dir, "debug")
		await fs.mkdir(logDir)
		const logPath = path.join(logDir, "console.log")
		// 带 BOM：首条诊断不得因 BOM 漏解析
		const body = [
			"警告Lv2:D:\\proj\\game\\ERB\\A.ERB:第141行:%%中的表达式结果不是字符串",
			"警告Lv2:D:\\proj\\game\\ERB\\A.ERB:第143行:%%中的表达式结果不是字符串",
			'警告Lv1:D:\\proj\\game\\ERB\\B.ERB:第7行:无法解析的标识符"x"',
		].join("\n")
		await fs.writeFile(logPath, `\uFEFF${body}`, "utf8")
		const result = await collectConsoleLogDiagnostics({
			consoleLogPath: logPath,
			startedAtMs: Date.now() - 60_000,
			retries: 0,
		})
		assert.ok(result)
		assert.equal(result.stale, false)
		assert.equal(result.truncated, false)
		assert.equal(result.diagnostics.total, 3, "BOM 不得吞掉首条诊断")
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("collectConsoleLogDiagnostics：过期转储（mtime 早于启动）标记 stale 且不解析", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-verifydiag-"))
	try {
		const logDir = path.join(dir, "debug")
		await fs.mkdir(logDir)
		const logPath = path.join(logDir, "console.log")
		await fs.writeFile(logPath, "警告Lv2:a.ERB:第1行:无法解析的行", "utf8")
		const past = new Date(Date.now() - 60_000)
		await fs.utimes(logPath, past, past)
		const result = await collectConsoleLogDiagnostics({
			consoleLogPath: logPath,
			startedAtMs: Date.now(),
			retries: 0,
		})
		assert.ok(result)
		assert.equal(result.stale, true)
		assert.equal(result.diagnostics.total, 0, "上一次的旧转储不得当本次结果")
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("collectConsoleLogDiagnostics：超过 maxBytes 截断并如实标记", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-verifydiag-"))
	try {
		const logDir = path.join(dir, "debug")
		await fs.mkdir(logDir)
		const logPath = path.join(logDir, "console.log")
		const line = "警告Lv2:a.ERB:第1行:%%中的表达式结果不是字符串"
		await fs.writeFile(logPath, Array.from({ length: 200 }, () => line).join("\n"), "utf8")
		const result = await collectConsoleLogDiagnostics({
			consoleLogPath: logPath,
			startedAtMs: Date.now() - 60_000,
			maxBytes: 200,
			retries: 0,
		})
		assert.ok(result)
		assert.equal(result.truncated, true)
		assert.ok(result.diagnostics.total > 0)
		assert.ok(result.diagnostics.total < 200, "只解析截断点前的整行")
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

// —— 来源选择 ——

test("来源选择：输出流与 console.log 取条数多者；平手选输出流", () => {
	const stream = createDiagnosticSink(GAME_ROOT)
	stream.addLine("警告Lv2:a.ERB:第1行:%%中的表达式结果不是字符串")
	stream.addLine("警告Lv2:b.ERB:第2行:%%中的表达式结果不是字符串")
	const consoleBigger = { path: "c", mtimeMs: 1, stale: false, truncated: false, diagnostics: aggregate3() }
	function aggregate3() {
		const sink = createDiagnosticSink(GAME_ROOT)
		for (let i = 0; i < 3; i++) sink.addLine(`警告Lv2:c${i}.ERB:第${i}行:%%中的表达式结果不是字符串`)
		return sink.snapshot()
	}
	const pickedConsole = chooseDiagnosticSource({ stream: stream.snapshot(), consoleLog: consoleBigger })
	assert.equal(pickedConsole.kind, "console-log")
	assert.equal(pickedConsole.diagnostics.total, 3)

	const pickedStream = chooseDiagnosticSource({
		stream: stream.snapshot(),
		consoleLog: { ...consoleBigger, diagnostics: stream.snapshot() },
	})
	assert.equal(pickedStream.kind, "stream", "平手时选输出流（它一定是本次会话的）")

	const smallerConsole = chooseDiagnosticSource({
		stream: stream.snapshot(),
		consoleLog: { ...consoleBigger, diagnostics: createDiagnosticSink(GAME_ROOT).snapshot() },
	})
	assert.equal(smallerConsole.kind, "stream")
})

test("来源选择：两者都空才退回 Analysis.log；全空退回空聚合", () => {
	const empty = createDiagnosticSink(GAME_ROOT).snapshot()
	const analysis = createDiagnosticSink(GAME_ROOT)
	analysis.addLine('警告Lv1:a.ERB:第1行:无法解析的标识符"x"')
	const fallback = chooseDiagnosticSource({ stream: empty, consoleLog: undefined, analysisLog: analysis.snapshot() })
	assert.equal(fallback.kind, "analysis-log")
	assert.equal(fallback.diagnostics.total, 1)

	const nothing = chooseDiagnosticSource({ stream: empty, analysisLog: empty })
	assert.equal(nothing.kind, "analysis-log")
	assert.equal(nothing.diagnostics.total, 0)
})

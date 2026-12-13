/**
 * 解析验证的诊断来源与基线（2026-12-12 批）的回归测试。
 *
 * 从 clidebug.spec.ts 拆出（20KB 闸门）：这里只覆盖 runCliDebugParse 的新能力——
 * 1. 输出流诊断边到边聚合（不受 getOutText 的行数上限影响）；
 * 2. debug/console.log：本次写出的完整转储按条数胜出；上一次的旧转储（mtime 早于
 *    本次启动）标 stale 且不参与；
 * 3. baseline=auto：首次记录 → 二次一致无新增 → 出现新警告判新增；
 * 4. 会话缓冲超限淘汰最旧（行为事件永不淘汰，getOutText 标注已略行数）。
 *
 * 假引擎夹具见 clidebug-fake-engine.ts。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { CliDebugSession, runCliDebugParse } from "../../src/core/era/clidebug"
import { FAKE_ENGINE_INTERACTIVE, fakeSpawn, makeFakeExe } from "./clidebug-fake-engine"

/** 两条同类 + 一条异类的输出流样本（文件用相对路径，归一化只做斜杠/小写） */
const PARSE_WARNING_LINES = `
	send({ type: "out", text: "警告Lv2:ERB\\\\A.ERB:第141行:%%中的表达式结果不是字符串" });
	send({ type: "out", text: "警告Lv2:ERB\\\\A.ERB:第143行:%%中的表达式结果不是字符串" });
	send({ type: "out", text: "警告Lv1:ERB\\\\B.ERB:第7行:无法解析的标识符\\"x\\"" });
	send({ type: "out", text: "文件解析完成：结果输出至Analysis.log" });
`

test("runCliDebugParse: 输出流诊断被聚合；无 console.log 时来源为输出流", async () => {
	const exePath = await makeFakeExe()
	const script = `
		${FAKE_ENGINE_INTERACTIVE}
		${PARSE_WARNING_LINES}
	`
	const result = await runCliDebugParse({
		exePath,
		targetPath: "D:/fake/ERB",
		timeoutMs: 30_000,
		spawnFn: fakeSpawn(script),
	})
	assert.equal(result.completionSeen, true)
	assert.equal(result.streamDiagnostics.total, 3, "out 行的全量计数不受 getOutText 上限影响")
	assert.equal(result.streamDiagnostics.classes.length, 2, "同类两条合并为一类")
	assert.equal(result.consoleLog, undefined, "没有 console.log 时如实为 undefined")
	assert.equal(result.diagnosticsSource.kind, "stream")
	assert.equal(result.diagnosticsSource.diagnostics.total, 3)
})

test("runCliDebugParse: 本次写出的 console.log 条数更多时成为来源", async () => {
	const exePath = await makeFakeExe()
	// 流上只发 1 条；收到 quit 时（模拟调试窗口关闭）先写出 4 条的完整转储再退出。
	// 不能复用 FAKE_ENGINE_INTERACTIVE：它的 quit 分支会 process.exit，抢在写文件之前
	const script = `
		const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
		send({ type: "hello", protocol: 1, version: "16.6.13", pid: process.pid });
		send({ type: "ready" });
		send({ type: "out", text: "警告Lv2:ERB\\\\A.ERB:第141行:%%中的表达式结果不是字符串" });
		send({ type: "out", text: "文件解析完成：结果输出至Analysis.log" });
		let buf = "";
		process.stdin.setEncoding("utf8");
		process.stdin.on("data", (d) => {
			buf += d;
			let i;
			while ((i = buf.indexOf("\\n")) >= 0) {
				const line = buf.slice(0, i);
				buf = buf.slice(i + 1);
				if (!line.trim()) continue;
				let cmd;
				try { cmd = JSON.parse(line) } catch { continue }
				if (cmd.cmd === "quit") {
					require("fs").mkdirSync("debug", { recursive: true });
					const lines = [];
					for (let n = 0; n < 4; n++) {
						lines.push("警告Lv2:ERB\\\\C" + n + ".ERB:第" + n + "行:%%中的表达式结果不是字符串");
					}
					require("fs").writeFileSync("debug/console.log", lines.join("\\n"));
					send({ type: "result", id: cmd.id, ok: true });
					send({ type: "exit" });
					process.exit(0);
				} else {
					send({ type: "result", id: cmd.id, ok: true });
				}
			}
		});
	`
	const result = await runCliDebugParse({
		exePath,
		targetPath: "D:/fake/ERB",
		timeoutMs: 30_000,
		spawnFn: fakeSpawn(script),
	})
	assert.ok(result.consoleLog, "本次写出的 console.log 应被读到")
	assert.equal(result.consoleLog.stale, false)
	assert.equal(result.consoleLog.diagnostics.total, 4)
	assert.equal(result.diagnosticsSource.kind, "console-log", "条数更多的完整转储应胜出")
})

test("runCliDebugParse: 过期的 console.log（上一次的转储）不作为来源，退回输出流", async () => {
	const exePath = await makeFakeExe()
	const debugDir = path.join(path.dirname(exePath), "debug")
	await fs.mkdir(debugDir)
	const staleDump = path.join(debugDir, "console.log")
	await fs.writeFile(staleDump, "警告Lv2:ERB\\\\OLD.ERB:第1行:%%中的表达式结果不是字符串", "utf8")
	const past = new Date(Date.now() - 60_000)
	await fs.utimes(staleDump, past, past)

	const script = `
		${FAKE_ENGINE_INTERACTIVE}
		${PARSE_WARNING_LINES}
	`
	const result = await runCliDebugParse({
		exePath,
		targetPath: "D:/fake/ERB",
		timeoutMs: 30_000,
		spawnFn: fakeSpawn(script),
	})
	assert.ok(result.consoleLog)
	assert.equal(result.consoleLog.stale, true, "mtime 早于本次启动的转储必须标 stale")
	assert.equal(result.consoleLog.diagnostics.total, 0, "旧转储不得解析为本次结果")
	assert.equal(result.diagnosticsSource.kind, "stream")
})

test("runCliDebugParse: baseline=auto 首次记录、二次一致无新增、出现新警告判新增", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-flow-"))
	try {
		const exePath = await makeFakeExe()
		const gameRoot = path.dirname(exePath)
		const runOnce = async (extraLine: string) => {
			const script = `
				${FAKE_ENGINE_INTERACTIVE}
				send({ type: "out", text: "警告Lv2:ERB\\\\A.ERB:第141行:%%中的表达式结果不是字符串" });
				${extraLine}
				send({ type: "out", text: "文件解析完成：结果输出至Analysis.log" });
			`
			return runCliDebugParse({
				exePath,
				targetPath: gameRoot,
				timeoutMs: 30_000,
				spawnFn: fakeSpawn(script),
				gameRoot,
				baseline: { mode: "auto", dir },
			})
		}

		const first = await runOnce("")
		assert.equal(first.baseline?.mode, "record")
		assert.equal(first.baseline?.created, true)

		const second = await runOnce("")
		assert.equal(second.baseline?.mode, "compare")
		assert.equal(second.baseline?.newCount, 0)
		assert.equal(second.baseline?.removedCount, 0)
		assert.equal(second.baseline?.unchangedCount, 1)

		const third = await runOnce(
			`send({ type: "out", text: "警告Lv1:ERB\\\\NEW.ERB:第1行:无法解析的标识符\\"NEW_SYMBOL\\"" });`,
		)
		assert.equal(third.baseline?.mode, "compare")
		assert.equal(third.baseline?.newCount, 1, "新警告应计为新增")
		assert.equal(third.baseline?.removedCount, 0)
	} finally {
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("CliDebugSession: 输出/事件缓冲超限淘汰最旧；行为事件永不淘汰；getOutText 标注已略行数", async () => {
	const exePath = await makeFakeExe()
	// 21,000 行 out（触发 20k 行上限，淘汰 1,000 行；同时触发 10k 事件上限，
	// 被淘汰的全是最旧的 out 事件），最后发一个 wait——它必须活着
	const script = `
		${FAKE_ENGINE_INTERACTIVE}
		for (let n = 0; n < 21000; n++) {
			send({ type: "out", text: "警告Lv2:ERB\\\\FLOOD" + n + ".ERB:第" + n + "行:%%中的表达式结果不是字符串" });
		}
		send({ type: "wait", inputType: "AnyKey" });
	`
	const session = await CliDebugSession.start(exePath, [], fakeSpawn(script))
	try {
		// 等 wait 事件落地（21k 行要排几秒）
		const wait = await session.waitForEvent((event) => event.type === "wait", 30_000)
		assert.ok(wait, "wait 事件必须在缓冲淘汰后仍然可达")
		assert.ok(session.getEvents().length <= 10_000, "事件缓冲不得超过上限")
		const outText = session.getOutText()
		assert.match(outText, /^（前面已略 1000 行）\n/, "被淘汰的行数要在开头如实标注")
		assert.ok(outText.includes("FLOOD20000"), "最新的行必须保留")
		assert.equal(outText.includes("FLOOD0.ERB"), false, "最旧的行已被淘汰")
	} finally {
		await session.quit(5000)
		session.dispose()
	}
})

// —— 审查批 #317–#320：基线只认完整解析；基线失败不吞主结果 ——

const WARN_LINE = "警告Lv2:ERB\\A.ERB:第141行:%%中的表达式结果不是字符串"
const WARN_LINE_2 = "警告Lv2:ERB\\A.ERB:第143行:%%中的表达式结果不是字符串"
const COMPLETE_MARK = "文件解析完成：结果输出至Analysis.log"
/** 只发 FAKE_LINES 里的 out 行、不理会 stdin 的假引擎（超时路径用；quit 只能靠强杀兜底）。
 * stdin 必须 resume 保住事件循环——否则发完行 node 就自行退出，强杀路径根本走不到 */
const FAKE_ENGINE_LINES_ONLY = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "16.6.13", pid: process.pid });
	send({ type: "ready" });
	process.stdin.resume();
	for (const l of JSON.parse(process.env.FAKE_LINES || "[]")) send({ type: "out", text: l });
`
/** 完整解析脚本：发 FAKE_LINES 里的行 + 完成标志，quit 时退出 */
const COMPLETE_PARSE_SCRIPT = `
	${FAKE_ENGINE_INTERACTIVE}
	for (const l of JSON.parse(process.env.FAKE_LINES || "[]")) send({ type: "out", text: l });
	send({ type: "out", text: "${COMPLETE_MARK}" });
`
/** 发完就自行退出、不发完成标志（残缺解析的最快复现） */
const SELF_EXIT_NO_COMPLETION = `${FAKE_ENGINE_LINES_ONLY}process.exit(0);`

test("runCliDebugParse: 解析没跑完（自行退出、无完成标志）→ 基线 skipped 且不落盘（#317）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-flow-"))
	try {
		const exePath = await makeFakeExe()
		process.env.FAKE_LINES = JSON.stringify([WARN_LINE])
		const result = await runCliDebugParse({
			exePath,
			targetPath: "D:/fake/ERB",
			timeoutMs: 30_000,
			spawnFn: fakeSpawn(SELF_EXIT_NO_COMPLETION),
			baseline: { mode: "auto", dir },
		})
		assert.equal(result.completionSeen, false)
		assert.equal(result.endedBy, "cleanly")
		assert.equal(result.diagnosticsSource.diagnostics.total, 1, "诊断本身照常聚合")
		assert.equal(result.baseline?.mode, "skipped", "残缺结果不得记成基线")
		assert.equal(result.baseline?.skipReason, "incomplete")
		assert.equal((await fs.readdir(dir)).length, 0, "残缺结果不得写成基线文件")
	} finally {
		delete process.env.FAKE_LINES
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("runCliDebugParse: 已有基线后解析没跑完——auto 与 record 都不得覆盖基线文件（#317）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-flow-"))
	try {
		const exePath = await makeFakeExe()
		const runOnce = (script: string, mode: "auto" | "record") =>
			runCliDebugParse({
				exePath,
				targetPath: "D:/fake/ERB",
				timeoutMs: 30_000,
				spawnFn: fakeSpawn(script),
				baseline: { mode, dir },
			})
		// 第一次：完整解析 → 记录基线
		process.env.FAKE_LINES = JSON.stringify([WARN_LINE, WARN_LINE_2])
		const first = await runOnce(COMPLETE_PARSE_SCRIPT, "auto")
		assert.equal(first.baseline?.mode, "record")
		const files = await fs.readdir(dir)
		assert.equal(files.length, 1, "首次记录应落一个基线文件")
		const baselinePath = path.join(dir, files[0] ?? "")
		const before = await fs.readFile(baselinePath)

		// 第二次：残缺解析 + auto → skipped，文件字节不变
		process.env.FAKE_LINES = JSON.stringify([WARN_LINE])
		const second = await runOnce(SELF_EXIT_NO_COMPLETION, "auto")
		assert.equal(second.baseline?.mode, "skipped")
		assert.ok(before.equals(await fs.readFile(baselinePath)), "auto 残缺跑不得动基线文件")

		// 第三次：残缺解析 + record → 同样 skipped（好基线不被残缺数据冲掉）
		const third = await runOnce(SELF_EXIT_NO_COMPLETION, "record")
		assert.equal(third.baseline?.mode, "skipped")
		assert.equal(third.baseline?.skipReason, "incomplete")
		const filesAfter = await fs.readdir(dir)
		assert.equal(filesAfter.length, 1)
		assert.ok(before.equals(await fs.readFile(baselinePath)), "record 残缺跑也不得覆盖基线文件")
	} finally {
		delete process.env.FAKE_LINES
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("runCliDebugParse: 解析超时强杀 → 基线 skipped，不落盘（#317）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-flow-"))
	try {
		const exePath = await makeFakeExe()
		process.env.FAKE_LINES = JSON.stringify([WARN_LINE])
		const result = await runCliDebugParse({
			exePath,
			targetPath: "D:/fake/ERB",
			timeoutMs: 10_000,
			quitGraceMs: 800,
			spawnFn: fakeSpawn(FAKE_ENGINE_LINES_ONLY),
			baseline: { mode: "auto", dir },
		})
		assert.equal(result.completionSeen, false)
		assert.equal(result.endedBy, "killed")
		assert.equal(result.baseline?.mode, "skipped")
		assert.equal(result.baseline?.skipReason, "incomplete")
		assert.equal((await fs.readdir(dir)).length, 0)
	} finally {
		delete process.env.FAKE_LINES
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("runCliDebugParse: 基线写盘失败 → baseline=failed，诊断结果完整返回（#318）", async () => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-baseline-flow-"))
	try {
		const exePath = await makeFakeExe()
		const blocker = path.join(dir, "not-a-dir")
		await fs.writeFile(blocker, "x")
		process.env.FAKE_LINES = JSON.stringify([WARN_LINE, WARN_LINE_2])
		const result = await runCliDebugParse({
			exePath,
			targetPath: "D:/fake/ERB",
			timeoutMs: 30_000,
			spawnFn: fakeSpawn(COMPLETE_PARSE_SCRIPT),
			baseline: { mode: "record", dir: path.join(blocker, "baselines") },
		})
		assert.equal(result.completionSeen, true)
		assert.equal(result.diagnosticsSource.diagnostics.total, 2, "诊断不受基线失败影响")
		assert.equal(result.baseline?.mode, "failed")
		assert.match(result.baseline?.error ?? "", /基线写入失败/)
	} finally {
		delete process.env.FAKE_LINES
		await fs.rm(dir, { recursive: true, force: true })
	}
})

test("CliDebugSession: onOutLine 回调抛错不影响会话与文本窗口（#320）", async () => {
	const exePath = await makeFakeExe()
	const script = `
		${FAKE_ENGINE_INTERACTIVE}
		${PARSE_WARNING_LINES}
	`
	const session = await CliDebugSession.start(exePath, [], fakeSpawn(script), 30_000, () => {
		throw new Error("聚合器炸了")
	})
	try {
		const done = await session.waitForEvent(
			(event) => event.type === "out" && /文件解析完成/.test(String(event.text ?? "")),
			15_000,
		)
		assert.ok(done, "完成标志必须照常到达")
		assert.equal(session.hasCompletionMark(), true)
		assert.ok(session.getOutText().includes("无法解析的标识符"), "out 文本不受回调抛错影响")
	} finally {
		await session.quit(5000)
		session.dispose()
	}
})

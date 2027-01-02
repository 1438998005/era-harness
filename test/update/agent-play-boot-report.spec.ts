/**
 * boot 终态复核（报告 43 §5.1 P0-1 / A1、A2）与读数三件套接入报告（P0-2 / A4）。
 *
 * 关键语义：取完 log 后必须再做一次实时 state 复核；报告写「此刻状态」引用的是
 * 终态复核结果，未稳定（settled=false）按实时读措辞并提示先再读一次。
 */

import assert from "node:assert/strict"
import test from "node:test"
import { runCliDebugBootWatch } from "../../src/core/era/clidebug"
import { describeBootFinalState, formatBootResult } from "../../src/core/era/verify-boot"
import { formatDiagnosticsSection } from "../../src/core/era/verify-report"
import {
	FAKE_ENGINE_BOOT_FINAL_STATE,
	FAKE_ENGINE_BOOT_NOT_SETTLED,
	FAKE_ENGINE_INTERACTIVE,
	fakeSpawn,
	makeFakeExe,
} from "./clidebug-fake-engine"

const engineInfo = (filePath: string) => ({ fileName: "Emuera_fake_engine.exe", filePath, sizeBytes: 1024 })

test("boot 终态复核：取完 log 后的 state 确认稳定，报告写此刻状态 + 已移动", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugBootWatch({
		exePath,
		settleTimeoutMs: 15_000,
		spawnFn: fakeSpawn(FAKE_ENGINE_BOOT_FINAL_STATE),
	})
	assert.equal(result.reachedInputWait, true)
	assert.equal(result.stateName, "Title")
	assert.equal(result.finalState?.state, "Main")
	assert.equal(result.finalState?.isWaitInput, true)
	assert.equal(typeof result.finalState?.atMs, "number")
	assert.equal(result.settled, true)
	assert.equal(result.moved, true)
	assert.equal(result.finalStateNote, undefined)
	assert.equal(result.endedBy, "quit")
	assert.equal(typeof result.logAtMs, "number", "log 命令的读数产生时刻必须单独记录（早于终态复核）")
	assert.ok((result.logAtMs ?? 0) <= (result.finalState?.atMs ?? 0), "log 取回时刻不得晚于终态复核时刻")

	const text = formatBootResult(engineInfo(exePath), result)
	assert.ok(text.includes("settled=true"))
	assert.ok(text.includes("此刻状态（取完 log 后实时 state）：state=Main"))
	assert.ok(text.includes("是否已移动：是"))
	assert.ok(text.includes("读数时刻：来源：state 命令（本次运行，终态复核）"))
	assert.ok(text.includes("取 log 那一刻"))
	assert.ok(!text.includes("settled=false"))
})

test("boot 终态复核：收到过 wait 但终态 isWaitInput=false → settled=false 按实时读措辞", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugBootWatch({
		exePath,
		settleTimeoutMs: 15_000,
		spawnFn: fakeSpawn(FAKE_ENGINE_BOOT_NOT_SETTLED),
	})
	assert.equal(result.reachedInputWait, true)
	assert.equal(result.finalState?.state, "Loading")
	assert.equal(result.finalState?.isWaitInput, false)
	assert.equal(result.settled, false)
	assert.equal(result.moved, true)

	const text = formatBootResult(engineInfo(exePath), result)
	assert.ok(text.includes("settled=false"))
	assert.ok(text.includes("实时读"))
	assert.ok(text.includes("先再读一次"))
	assert.ok(text.includes("此刻状态（取完 log 后实时 state）：state=Loading"))
	const lines = describeBootFinalState(result)
	assert.ok(lines.some((line) => line.includes("是否已移动：是")))
})

test("boot 终态复核：state 命令不被支持时如实标未能读到，moved 为无法比较", async () => {
	const exePath = await makeFakeExe()
	const script = `
		${FAKE_ENGINE_INTERACTIVE}
		setTimeout(() => send({ type: "wait", inputType: "AnyKey" }), 100);
	`
	const result = await runCliDebugBootWatch({
		exePath,
		settleTimeoutMs: 15_000,
		spawnFn: fakeSpawn(script),
	})
	assert.equal(result.reachedInputWait, true)
	assert.equal(result.finalState, undefined)
	assert.equal(result.settled, false)
	assert.equal(result.moved, undefined)
	assert.ok(result.finalStateNote?.includes("unknown cmd: state"))

	const lines = describeBootFinalState(result)
	assert.ok(lines.some((line) => line.includes("此刻状态：未能读到")))
	assert.ok(lines.some((line) => line.includes("取 log 前的旧事件，不是此刻状态")))
	assert.ok(lines.some((line) => line.includes("是否已移动：无法比较")))
})

test("诊断段读数三件套：Analysis.log 与 console.log 都标注产生时刻 / 来源 / 是否旧读数", () => {
	const old = Date.now() - 60_000
	const text = formatDiagnosticsSection({
		source: { kind: "stream", diagnostics: { total: 0, classes: [] } },
		analysisLog: { path: "D:\\game\\Analysis.log", stale: true, truncated: false, byteLength: 2048, mtimeMs: old },
		consoleLog: { path: "D:\\game\\debug\\console.log", stale: true, mtimeMs: old },
	})
	assert.ok(text.includes("Analysis.log：D:/game/Analysis.log"))
	assert.ok(text.includes("读数时刻：来源：Analysis.log 文件"))
	assert.ok(text.includes("旧读数"))
	assert.ok(text.includes("debug/console.log 读数时刻："))
	assert.ok(text.includes("debug/console.log 是上一次运行留下的旧转储"))
})

test("诊断段读数三件套：新鲜的 console.log 只标读数时刻，不误标旧读数", () => {
	const text = formatDiagnosticsSection({
		source: { kind: "console-log", diagnostics: { total: 0, classes: [] } },
		consoleLog: { path: "D:\\game\\debug\\console.log", stale: false, mtimeMs: Date.now() },
	})
	assert.ok(text.includes("读数时刻：来源：debug/console.log 文件"))
	assert.ok(!text.includes("旧读数"))
	assert.ok(!text.includes("是上一次运行留下的旧转储"))
})

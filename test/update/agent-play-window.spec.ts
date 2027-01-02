/**
 * 隐藏引擎 GUI 窗口（KB 33 §33.3 P0；报告 43 §5.1 P1）：
 * PowerShell 脚本生成 / 平台与 PID 守卫 / 多 shell 回退 / 失败如实降级 /
 * 以及 clidebug（boot、parse）与 selftest 的注入接线。
 */

import assert from "node:assert/strict"
import test from "node:test"
import { runCliDebugBootWatch, runCliDebugParse } from "../../src/core/era/clidebug"
import { runCliDebugSelfTest } from "../../src/core/era/selftest"
import { formatBootResult } from "../../src/core/era/verify-boot"
import { formatSelfTestReport } from "../../src/core/era/verify-report"
import {
	buildHideWindowScript,
	formatWindowHideLine,
	type HideWindowRunner,
	hideMainWindow,
	runHideWindow,
	type WindowHideResult,
} from "../../src/core/era/window"
import { FAKE_ENGINE_BOOT_FINAL_STATE, FAKE_ENGINE_DRIVER, fakeSpawn, makeFakeExe } from "./clidebug-fake-engine"

function okResult(pid = 4321, timeoutMs = 3000) {
	const script = buildHideWindowScript(pid, timeoutMs)
	return { script, encoded: Buffer.from(script, "utf16le").toString("base64") }
}

test("buildHideWindowScript：按 PID 枚举全部可见顶层窗口并 ShowWindow(SW_HIDE)", () => {
	const script = buildHideWindowScript(1234, 2500)
	for (const token of ["EnumWindows", "GetWindowThreadProcessId", "IsWindowVisible", "ShowWindow", "[uint32]1234", "2500"]) {
		assert.ok(script.includes(token), `脚本缺 ${token}`)
	}
	// 不依赖 MainWindowHandle（实测为 0）：脚本里不能出现它
	assert.equal(script.includes("MainWindowHandle"), false)
})

test("hideMainWindow：成功隐藏多个顶层窗口，UTF-16LE base64 命令与脚本一致", async () => {
	const calls: Array<{ shell: string; encoded: string; timeoutMs: number }> = []
	const runner: HideWindowRunner = async (shell, encoded, timeoutMs) => {
		calls.push({ shell, encoded, timeoutMs })
		return { stdout: 'WARNING: noise\n{"windows":2,"handles":[11,22],"visibleAfter":0}\n' }
	}
	const result = await hideMainWindow(4321, { platform: "win32", timeoutMs: 3000, runner })
	const expected = okResult()
	assert.equal(result.supported, true)
	assert.equal(result.hidden, true)
	assert.equal(result.windows, 2)
	assert.deepEqual(result.handles, [11, 22])
	assert.equal(result.shell, "powershell.exe")
	assert.equal(calls.length, 1)
	assert.equal(calls[0]?.shell, "powershell.exe")
	assert.equal(calls[0]?.encoded, expected.encoded)
	assert.equal(Buffer.from(calls[0]?.encoded ?? "", "base64").toString("utf16le"), expected.script)
	assert.equal(calls[0]?.timeoutMs, 5000)
})

test("hideMainWindow：hide 后仍有可见窗口 → still-visible（如实失败，不假装成功）", async () => {
	const runner: HideWindowRunner = async () => ({ stdout: '{"windows":2,"handles":[11,22],"visibleAfter":1}' })
	const result = await hideMainWindow(4321, { platform: "win32", runner })
	assert.equal(result.supported, true)
	assert.equal(result.hidden, false)
	assert.equal(result.reason, "still-visible")
	assert.equal(result.windows, 2)
	assert.ok(result.detail?.includes("1 个可见窗口"))
})

test("hideMainWindow：没找到任何可见窗口 → no-visible-window", async () => {
	const runner: HideWindowRunner = async () => ({ stdout: '{"windows":0,"handles":[],"visibleAfter":0}' })
	const result = await hideMainWindow(4321, { platform: "win32", runner })
	assert.equal(result.hidden, false)
	assert.equal(result.reason, "no-visible-window")
})

test("hideMainWindow：输出不是 JSON → parse-error（附输出片段）", async () => {
	const runner: HideWindowRunner = async () => ({ stdout: "not-json-at-all" })
	const result = await hideMainWindow(4321, { platform: "win32", runner })
	assert.equal(result.hidden, false)
	assert.equal(result.reason, "parse-error")
	assert.equal(result.detail, "not-json-at-all")
})

test("hideMainWindow：powershell.exe 不存在（ENOENT）时回退 pwsh.exe 并成功", async () => {
	const shells: string[] = []
	const runner: HideWindowRunner = async (shell) => {
		shells.push(shell)
		if (shell === "powershell.exe") {
			throw Object.assign(new Error("spawn powershell.exe ENOENT"), { code: "ENOENT" })
		}
		return { stdout: '{"windows":1,"handles":[7],"visibleAfter":0}' }
	}
	const result = await hideMainWindow(100, { platform: "win32", runner })
	assert.deepEqual(shells, ["powershell.exe", "pwsh.exe"])
	assert.equal(result.hidden, true)
	assert.equal(result.shell, "pwsh.exe")
	assert.deepEqual(result.handles, [7])
})

test("hideMainWindow：两个 shell 都失败 → no-powershell（不抛错）", async () => {
	const runner: HideWindowRunner = async (shell) => {
		throw Object.assign(new Error(`spawn ${shell} ENOENT`), { code: "ENOENT" })
	}
	const result = await hideMainWindow(100, { platform: "win32", runner })
	assert.equal(result.supported, true)
	assert.equal(result.hidden, false)
	assert.equal(result.reason, "no-powershell")
	assert.ok(result.detail?.includes("powershell.exe"))
})

test("hideMainWindow：非 Windows 直接 not-windows、非法 PID 直接 invalid-pid（都不调 runner）", async () => {
	let called = 0
	const runner: HideWindowRunner = async () => {
		called += 1
		return { stdout: '{"windows":0,"handles":[],"visibleAfter":0}' }
	}
	const darwin = await hideMainWindow(100, { platform: "darwin", runner })
	assert.deepEqual(darwin, { supported: false, hidden: false, windows: 0, handles: [], reason: "not-windows" })
	const zero = await hideMainWindow(0, { platform: "win32", runner })
	assert.equal(zero.supported, true)
	assert.equal(zero.hidden, false)
	assert.equal(zero.reason, "invalid-pid")
	const missing = await hideMainWindow(undefined, { platform: "win32", runner })
	assert.equal(missing.reason, "invalid-pid")
	assert.equal(called, 0)
})

test("runHideWindow：注入的 hideWindowFn 抛错时降级为 exception（不抛、不跳过会话清理）", async () => {
	const result = await runHideWindow(async () => {
		throw new Error("boom")
	}, 4321)
	assert.equal(result.supported, true)
	assert.equal(result.hidden, false)
	assert.equal(result.windows, 0)
	assert.deepEqual(result.handles, [])
	assert.equal(result.reason, "exception")
	assert.equal(result.detail, "boom")
	assert.ok(formatWindowHideLine(result).includes("未能隐藏（exception：boom）"))
})

test("selftest：注入的 hideWindowFn 抛错不影响自测结果，报告如实写 exception", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugSelfTest({
		exePath,
		scenario: "smoke",
		allowProgress: true,
		spawnFn: fakeSpawn(FAKE_ENGINE_DRIVER),
		bootTimeoutMs: 5000,
		settleTimeoutMs: 1500,
		requestTimeoutMs: 5000,
		hideWindow: true,
		hideWindowFn: async () => {
			throw new Error("powershell 炸了")
		},
	})
	assert.equal(result.ok, true)
	assert.equal(result.exited, true)
	assert.equal(result.windowHide?.reason, "exception")
	assert.ok(result.windowHide?.detail?.includes("powershell 炸了"))
	const report = formatSelfTestReport({ fileName: "Emuera_fake_engine.exe", filePath: exePath, sizeBytes: 123 }, result)
	assert.ok(report.includes("- 窗口：⚠️ 未能隐藏（exception：powershell 炸了）"))
})

test("formatWindowHideLine：未尝试 / 不支持 / 已隐藏 / 未能隐藏 四态措辞", () => {
	assert.equal(formatWindowHideLine(undefined), "- 窗口：未尝试隐藏")
	const unsupported: WindowHideResult = { supported: false, hidden: false, windows: 0, handles: [], reason: "not-windows" }
	assert.ok(formatWindowHideLine(unsupported).includes("当前平台不支持隐藏"))
	const hidden: WindowHideResult = { supported: true, hidden: true, windows: 2, handles: [1, 2], shell: "powershell.exe" }
	assert.equal(formatWindowHideLine(hidden), "- 窗口：已隐藏（2 个顶层窗口，powershell.exe）")
	const failed: WindowHideResult = {
		supported: true,
		hidden: false,
		windows: 0,
		handles: [],
		reason: "still-visible",
		detail: "隐藏后仍有 1 个可见窗口",
	}
	const line = formatWindowHideLine(failed)
	assert.ok(line.includes("未能隐藏（still-visible：隐藏后仍有 1 个可见窗口）"))
	assert.ok(line.includes("隐藏失败不影响本次运行结果"))
})

test("selftest：hideWindow=true 时调用注入的 hideWindowFn，结果进报告", async () => {
	const exePath = await makeFakeExe()
	const pids: Array<number | undefined> = []
	const result = await runCliDebugSelfTest({
		exePath,
		scenario: "smoke",
		allowProgress: true,
		spawnFn: fakeSpawn(FAKE_ENGINE_DRIVER),
		bootTimeoutMs: 5000,
		settleTimeoutMs: 1500,
		requestTimeoutMs: 5000,
		hideWindow: true,
		hideWindowFn: async (pid) => {
			pids.push(pid)
			return { supported: true, hidden: true, windows: 2, handles: [11, 22], shell: "powershell.exe" }
		},
	})
	assert.equal(pids.length, 1)
	assert.equal(pids[0], result.pid)
	assert.equal(result.windowHide?.hidden, true)
	const report = formatSelfTestReport({ fileName: "Emuera_fake_engine.exe", filePath: exePath, sizeBytes: 123 }, result)
	assert.ok(report.includes("- 窗口：已隐藏（2 个顶层窗口，powershell.exe）"))
})

test("boot：hideWindow=true 时调用注入的 hideWindowFn，报告带窗口行", async () => {
	const exePath = await makeFakeExe()
	const result = await runCliDebugBootWatch({
		exePath,
		settleTimeoutMs: 10_000,
		spawnFn: fakeSpawn(FAKE_ENGINE_BOOT_FINAL_STATE),
		hideWindow: true,
		hideWindowFn: async () => ({
			supported: true,
			hidden: false,
			windows: 0,
			handles: [],
			reason: "no-visible-window",
		}),
	})
	assert.equal(result.windowHide?.reason, "no-visible-window")
	const report = formatBootResult({ fileName: "Emuera_fake_engine.exe", filePath: exePath, sizeBytes: 123 }, result)
	assert.ok(report.includes("- 窗口：⚠️ 未能隐藏（no-visible-window）"))
})

test("parse：hideWindow=true 时调用注入的 hideWindowFn，结果带 windowHide", async () => {
	const exePath = await makeFakeExe()
	const script = `
		const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
		send({ type: "hello", protocol: 1, version: "19.0.1", pid: process.pid });
		send({ type: "ready" });
		setTimeout(() => process.exit(0), 300);
	`
	const pids: Array<number | undefined> = []
	const result = await runCliDebugParse({
		exePath,
		targetPath: exePath,
		timeoutMs: 15_000,
		spawnFn: fakeSpawn(script),
		hideWindow: true,
		hideWindowFn: async (pid) => {
			pids.push(pid)
			return { supported: true, hidden: true, windows: 1, handles: [5], shell: "powershell.exe" }
		},
	})
	assert.equal(pids.length, 1)
	assert.equal(result.windowHide?.hidden, true)
	assert.deepEqual(result.windowHide?.handles, [5])
})

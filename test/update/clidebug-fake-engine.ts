/**
 * clidebug 两份 spec 共用的假引擎夹具。
 *
 * 假引擎用 node 自身（process.execPath + -e）——不碰真实游戏目录。
 * node 不认 `--CliDebug` 参数，所以经 spawnFn 注入把该参数滤掉后再交给 node。
 */

import { spawn } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

/** 假引擎：会处理 stdin 命令（log / quit），echo id */
export const FAKE_ENGINE_INTERACTIVE = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "16.6.13", pid: process.pid });
	send({ type: "ready", });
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
			if (cmd.cmd === "log") {
				send({ type: "result", id: cmd.id, ok: true, log: "log-for-" + cmd.id });
			} else if (cmd.cmd === "quit") {
				send({ type: "result", id: cmd.id, ok: true });
				send({ type: "exit" });
				process.exit(0);
			} else {
				send({ type: "result", id: cmd.id, ok: false, error: "unknown cmd: " + cmd.cmd });
			}
		}
	});
`

/** 假引擎（stubborn 版）：收到任何命令都只回 result，**绝不退出**——逼 quit 走强杀兜底 */
export const FAKE_ENGINE_STUBBORN = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "16.6.13", pid: process.pid });
	send({ type: "ready" });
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
			send({ type: "result", id: cmd.id, ok: true });
		}
	});
`

/**
 * 可驱动的假引擎（报告 43 落地测试用）：完整处理 state / screen / buttons /
 * input / click / key / log / quit。每次收到动作会推进一次画面与状态（moved=true），
 * 并补发一个 wait 事件（settled=true）。
 */
export const FAKE_ENGINE_DRIVER = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "19.0.1", pid: process.pid });
	send({ type: "ready" });
	let taps = 0;
	let inputType = "AnyKey";
	const logs = ["boot log"];
	const buttons = [
		{ index: 0, text: "开始游戏", value: "1", isInteger: true },
		{ index: 1, text: "读取存档", value: "2", isInteger: true },
	];
	const screenLines = () => ["第 " + taps + " 回合", "输入类型：" + inputType];
	send({ type: "wait", inputType });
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
			const reply = (payload) => send({ type: "result", id: cmd.id, ok: true, ...(payload || {}) });
			if (cmd.cmd === "state") {
				reply({ state: "Main", isInProcess: false, isWaitInput: true, inputType });
			} else if (cmd.cmd === "screen") {
				reply({ lines: screenLines() });
			} else if (cmd.cmd === "buttons") {
				reply({ buttons });
			} else if (cmd.cmd === "key" || cmd.cmd === "input" || cmd.cmd === "click") {
				taps += 1;
				inputType = taps % 2 === 0 ? "AnyKey" : "Enter";
				logs.push("tap " + taps + " " + cmd.cmd + " " + (cmd.key || cmd.text || cmd.index));
				reply({});
				send({ type: "wait", inputType });
			} else if (cmd.cmd === "log") {
				reply({ log: logs.join("\\n") });
			} else if (cmd.cmd === "quit") {
				reply({});
				send({ type: "exit" });
				process.exit(0);
			} else {
				send({ type: "result", id: cmd.id, ok: false, error: "unknown cmd: " + cmd.cmd });
			}
		}
	});
`

/** 丢键版可驱动假引擎：动作会回 result 并补发 wait，但状态与画面纹丝不动（触发双未变重试） */
export const FAKE_ENGINE_DRIVER_STUBBORN = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "19.0.1", pid: process.pid });
	send({ type: "ready" });
	let taps = 0;
	const buttons = [{ index: 0, text: "开始游戏", value: "1", isInteger: true }];
	send({ type: "wait", inputType: "AnyKey" });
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
			const reply = (payload) => send({ type: "result", id: cmd.id, ok: true, ...(payload || {}) });
			if (cmd.cmd === "state") {
				reply({ state: "Main", isInProcess: false, isWaitInput: true, inputType: "AnyKey" });
			} else if (cmd.cmd === "screen") {
				reply({ lines: ["静止画面"] });
			} else if (cmd.cmd === "buttons") {
				reply({ buttons });
			} else if (cmd.cmd === "key" || cmd.cmd === "input" || cmd.cmd === "click") {
				taps += 1;
				reply({});
				send({ type: "wait", inputType: "AnyKey" });
			} else if (cmd.cmd === "log") {
				reply({ log: "ignored taps: " + taps });
			} else if (cmd.cmd === "quit") {
				reply({});
				send({ type: "exit" });
				process.exit(0);
			} else {
				send({ type: "result", id: cmd.id, ok: false, error: "unknown cmd: " + cmd.cmd });
			}
		}
	});
`

/** boot 终态复核假引擎：先报 Title，走到 wait 后 state 命令返回 Main / isWaitInput=true */
export const FAKE_ENGINE_BOOT_FINAL_STATE = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "19.0.1", pid: process.pid });
	send({ type: "ready" });
	send({ type: "state", state: "Title" });
	setTimeout(() => send({ type: "wait", inputType: "AnyKey" }), 80);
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
			const reply = (payload) => send({ type: "result", id: cmd.id, ok: true, ...(payload || {}) });
			if (cmd.cmd === "state") {
				reply({ state: "Main", isInProcess: false, isWaitInput: true, inputType: "AnyKey" });
			} else if (cmd.cmd === "log") {
				reply({ log: "console-ok" });
			} else if (cmd.cmd === "quit") {
				reply({});
				send({ type: "exit" });
				process.exit(0);
			} else {
				reply({});
			}
		}
	});
`

/** boot 未稳定假引擎：wait 事件到达过，但终态 state 显示 isWaitInput=false（settled=false） */
export const FAKE_ENGINE_BOOT_NOT_SETTLED = `
	const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
	send({ type: "hello", protocol: 1, version: "19.0.1", pid: process.pid });
	send({ type: "ready" });
	send({ type: "state", state: "Title" });
	setTimeout(() => send({ type: "wait", inputType: "AnyKey" }), 80);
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
			const reply = (payload) => send({ type: "result", id: cmd.id, ok: true, ...(payload || {}) });
			if (cmd.cmd === "state") {
				reply({ state: "Loading", isInProcess: true, isWaitInput: false });
			} else if (cmd.cmd === "log") {
				reply({ log: "still-loading" });
			} else if (cmd.cmd === "quit") {
				reply({});
				send({ type: "exit" });
				process.exit(0);
			} else {
				reply({});
			}
		}
	});
`

/** 把 `--CliDebug` 滤掉再交给 node（node 不认这个参数） */
export function fakeSpawn(script: string) {
	return (exePath: string, args: readonly string[], options: Parameters<typeof spawn>[2]) =>
		spawn(process.execPath, ["-e", script, ...args.filter((arg) => arg !== "--CliDebug")], options)
}

/**
 * 假引擎 exe 放在**独立**临时目录（dirname = 引擎 cwd）。
 * 不能共用一个固定路径：Analysis.log / console.log 相关测试靠这个目录隔离，
 * 否则会读到别的用例留下的文件。
 */
export async function makeFakeExe(): Promise<string> {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "era-clidebug-"))
	return path.join(dir, "Emuera_fake_engine.exe")
}

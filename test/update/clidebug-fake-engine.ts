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

/**
 * #316 销项闸（报告 44 §2.4 C1，emuera-tty `savesafe.rs` 四步写的「写 → sync → rename」步）：
 * 全仓「写临时文件 → rename」落点必须在 rename 前对句柄 fsync——断电/蓝屏窗口里
 * 不能留下「名字已换、内容还在页缓存里」的半截文件。
 *
 * 两层：
 * 1. 结构性元测试：每个落点文件里 `rename` 与 `sync` 的出现次数配平（新增 tmp+rename 忘 sync 在这里红）；
 * 2. 行为测试：`update/manifest.ts` 的 `writeState`（导出面）真实写盘——内容完好、无 .tmp 残留。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { writeState } from "../../src/core/update/manifest"

// run.mjs 会把 cwd 设为仓库根（打包成 CJS 后 import.meta.url 不可用）
const SRC = path.join(process.cwd(), "src")
const CORE_SRC = path.join(process.cwd(), "packages", "era-harness-core", "src")

async function readSource(root: string, rel: string): Promise<string> {
	return fs.readFile(path.join(root, rel), "utf8")
}

function count(haystack: string, needle: string): number {
	return haystack.split(needle).length - 1
}

test("#316 结构闸：disk.ts 的 atomicWriteFile 在 rename 前 sync", async () => {
	const source = await readSource(SRC, "core/storage/disk.ts")
	assert.ok(source.includes("await handle.sync()"), "disk.ts 缺 handle.sync()")
	assert.equal(count(source, "await fs.rename(tmpPath, filePath)"), 1)
})

test("#316 结构闸：update/apply.ts 三处 tmp+rename 全部 sync", async () => {
	const source = await readSource(SRC, "core/update/apply.ts")
	assert.equal(count(source, "await fs.rename("), 3, "apply.ts 的 rename 落点数变了——新增时必须同步 sync")
	assert.equal(count(source, "await handle.sync()"), 3, "apply.ts 缺 sync 配平")
})

test("#316 结构闸：update/manifest.ts writeState sync", async () => {
	const source = await readSource(SRC, "core/update/manifest.ts")
	assert.ok(source.includes("await handle.sync()"))
	assert.equal(count(source, "await fs.rename(tmp, target)"), 1)
})

test("#316 结构闸：reconstructTaskHistory.ts sync（读回校验保留）", async () => {
	const source = await readSource(SRC, "core/commands/reconstructTaskHistory.ts")
	assert.ok(source.includes("await handle.sync()"))
	assert.equal(count(source, "await fs.rename(tmp, target)"), 1)
	assert.ok(source.includes("回读内容与写入内容不一致"), "读回校验不能丢")
})

test("#316 结构闸：updateChecker.ts 下载 part 在 rename 前 sync", async () => {
	const source = await readSource(SRC, "hosts/vscode/updateChecker.ts")
	assert.ok(source.includes("await partHandle.sync()"))
	assert.equal(count(source, "await fs.rename(partPath, finalPath)"), 1)
})

test("#316 结构闸：ClineFileStorage.ts 同步原子写 fsyncSync", async () => {
	const source = await readSource(SRC, "shared/storage/ClineFileStorage.ts")
	assert.ok(source.includes("fs.fsyncSync(fd)"))
	assert.equal(count(source, "fs.renameSync(tmpPath, filePath)"), 1)
})

test("#316 结构闸：核心库 gamekb/store.ts 三处写盘走 writeFileDurable", async () => {
	const source = await readSource(CORE_SRC, "gamekb/store.ts")
	assert.ok(source.includes("await handle.sync()"), "writeFileDurable 缺 sync")
	assert.ok(
		count(source, "await writeFileDurable(") >= 3,
		"writeBuildState/writeUiState/writeManifest 三处都要走 writeFileDurable",
	)
})

test("#316 行为闸：writeState 真实写盘——内容完好、无 .tmp 残留", async () => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "era-fsync-"))
	try {
		const state = {
			schemaVersion: 2 as const,
			canonVersion: 1,
			gamebaseSha1: "a".repeat(40),
			files: { "ERB/SYSTEM/SYSTEM.ERB": { sha1: "b".repeat(40), canonBlobSha1: "c".repeat(64) } },
		}
		await writeState(root, state)
		// statePath = <root>/.era-harness/update-state.json（STATE_DIR/STATE_FILE，见 update/types.ts）
		const target = path.join(root, ".era-harness", "update-state.json")
		const raw = await fs.readFile(target, "utf8")
		assert.equal(JSON.parse(raw).files["ERB/SYSTEM/SYSTEM.ERB"].sha1, "b".repeat(40))
		const entries = await fs.readdir(path.join(root, ".era-harness"))
		assert.deepEqual(
			entries.filter((entry) => entry.includes(".tmp")),
			[],
			"rename 后目录里不允许残留 .tmp 文件",
		)
	} finally {
		await fs.rm(root, { recursive: true, force: true })
	}
})

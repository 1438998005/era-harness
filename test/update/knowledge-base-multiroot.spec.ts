/**
 * KB 08 #308 / A4：多根工作区里，每个知识库只能对比**自己绑定的那个根**的版本。
 *
 * 旧实现把所有库都拿去比 `profile.roots[0]`：一个工作区里放着本体 + 魔改时，
 * 后建的那个库会拿前一个游戏的版本比对，于是「过期提示」要么凭空出现、要么该出现时不出现。
 */

import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { createKnowledgeBase, updateKnowledgeBaseBuild } from "@eraharness/gamekb/index"
import { resetEraProjectProfileCache } from "../../src/core/era/project-profile"
import { loadKnowledgeBaseSection } from "../../src/core/knowledge/knowledgeBaseSection"

async function withTempDir(run: (root: string) => Promise<void>): Promise<void> {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "era-kb-multiroot-"))
	try {
		await run(root)
	} finally {
		await fs.rm(root, { recursive: true, force: true })
		resetEraProjectProfileCache()
	}
}

/** 造一个能被工程画像认出来的游戏根：Emuera.exe + ERB/ 下若干脚本 */
async function makeGameRoot(dir: string, nowVersion: string | null): Promise<void> {
	await fs.mkdir(path.join(dir, "ERB"), { recursive: true })
	await fs.writeFile(path.join(dir, "Emuera.exe"), "stub", "utf8")
	for (let i = 0; i < 6; i++) {
		await fs.writeFile(path.join(dir, "ERB", `FUNC${i}.ERB`), `@FUNC${i}\nPRINT 1\n`, "utf8")
	}
	if (nowVersion !== null) {
		await fs.writeFile(path.join(dir, "ERB", "DIM.ERH"), `#DEFINE NOW_VERSION = ${nowVersion}\n`, "utf8")
	}
}

/** 建一个 ready 库：manifest 带 gameRoot / gameVersion，索引换成可识别的正文 */
async function makeKb(
	workspaceRoot: string,
	options: {
		name: string
		gameRoot?: string
		gameVersion?: string
		now: Date
		suffix: string
		body: string
	},
): Promise<void> {
	const manifest = await createKnowledgeBase(workspaceRoot, {
		name: options.name,
		now: options.now,
		suffix: options.suffix,
		gameRoot: options.gameRoot,
		gameVersion: options.gameVersion,
		mode: "full",
	})
	const dir = path.join(workspaceRoot, ".era-harness", "knowledge", manifest.slug)
	await fs.writeFile(path.join(dir, "index.md"), options.body, "utf8")
	await updateKnowledgeBaseBuild(dir, { status: "ready" })
}

function blockOf(section: string, name: string): string {
	const start = section.indexOf(`### ${name}`)
	assert.notEqual(start, -1, `小节里应有「${name}」这一块`)
	const rest = section.slice(start + 4)
	const next = rest.indexOf("\n### ")
	return next === -1 ? rest : rest.slice(0, next)
}

test("① 两个库各读各的根：A 比 A 的版本，B 比 B 的版本", async () => {
	await withTempDir(async (root) => {
		const gameA = path.join(root, "gameA")
		const gameB = path.join(root, "gameB")
		await makeGameRoot(gameA, "20260101")
		await makeGameRoot(gameB, "20260202")

		await makeKb(root, {
			name: "本体库",
			gameRoot: gameA,
			gameVersion: "20250101",
			now: new Date(2026, 9, 31, 12, 0, 0),
			suffix: "aaaa",
			body: "- @COMBAT — 战斗 — ERB/COMBAT.ERB:1",
		})
		await makeKb(root, {
			name: "魔改库",
			gameRoot: gameB,
			gameVersion: "20260202",
			now: new Date(2026, 9, 31, 13, 0, 0),
			suffix: "bbbb",
			body: "- @BATTLE — 战斗 — ERB/BATTLE.ERB:1",
		})

		const section = await loadKnowledgeBaseSection(root)
		const a = blockOf(section, "本体库")
		const b = blockOf(section, "魔改库")

		assert.ok(a.includes("当前探测到 20260101"), `A 库应比 A 根：${a}`)
		assert.ok(a.includes("可能已过期"))
		assert.ok(b.includes("建库时的游戏版本：20260202"))
		assert.ok(!b.includes("可能已过期"), "B 库版本一致，不该被 A 根的版本带出过期提示")
	})
})

test("② 库绑定到工作区外的根（根离线）→ 说「判断不了」，不借用别人的版本", async () => {
	await withTempDir(async (root) => {
		const gameA = path.join(root, "gameA")
		await makeGameRoot(gameA, "20260101")
		await makeKb(root, {
			name: "外部库",
			gameRoot: path.join(root, "not-in-workspace"),
			gameVersion: "20250101",
			now: new Date(2026, 9, 31, 12, 0, 0),
			suffix: "cccc",
			body: "- @X — 测试 — ERB/X.ERB:1",
		})

		const section = await loadKnowledgeBaseSection(root)
		assert.ok(section.includes("当前版本未知，无法判断是否过期"), section)
		assert.ok(!section.includes("当前探测到 20260101"), "不能拿工作区里另一个根的版本顶替")
	})
})

test("③ 根在、但读不到 NOW_VERSION → 同样是「判断不了」", async () => {
	await withTempDir(async (root) => {
		const gameA = path.join(root, "gameA")
		await makeGameRoot(gameA, null)
		await makeKb(root, {
			name: "无版本库",
			gameRoot: gameA,
			gameVersion: "20250101",
			now: new Date(2026, 9, 31, 12, 0, 0),
			suffix: "dddd",
			body: "- @Y — 测试 — ERB/Y.ERB:1",
		})

		const section = await loadKnowledgeBaseSection(root)
		assert.ok(section.includes("建库时的游戏版本：20250101"))
		assert.ok(section.includes("当前版本未知，无法判断是否过期"), section)
	})
})

test("④ 旧库没有 gameRoot 字段（迁移前的库）→ 不比较版本，也不报错", async () => {
	await withTempDir(async (root) => {
		const gameA = path.join(root, "gameA")
		await makeGameRoot(gameA, "20260101")
		await makeKb(root, {
			name: "旧库",
			gameVersion: "20250101",
			now: new Date(2026, 9, 31, 12, 0, 0),
			suffix: "eeee",
			body: "- @Z — 测试 — ERB/Z.ERB:1",
		})

		const section = await loadKnowledgeBaseSection(root)
		assert.ok(section.includes("建库时的游戏版本：20250101"))
		assert.ok(!section.includes("当前探测到"))
		assert.ok(section.includes("当前版本未知，无法判断是否过期"), "没有绑定关系的库不能假装能判断")
	})
})

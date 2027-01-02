/**
 * KB 08 #308 / C3：许可声明必须随包分发。
 *
 * 事实源在 `packages/era-harness-core/NOTICE-*.md`，但 `.vscodeignore` 把 `packages/**`
 * 整目录排除（核心库源码被 esbuild 内联，运行时不需要）。于是：
 * - marketplace 包里的 README 指向 `packages/era-harness-core/NOTICE-emuera-sk-doc.md` → 404；
 * - 更严重的是 **CC BY-NC 4.0 要求的署名文件没有随包发出**（再分发条件是原样保留）。
 *
 * `!` 否定规则救不了（父目录被排除后子项捞不回来），所以用根 `NOTICE/` 副本 + 打包前同步，
 * 这里锁「副本与源逐字节一致」与「README 链接可达」。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

const ROOT = process.cwd()
const NOTICE_FILES = [
	"NOTICE-emuera-sk-doc.md",
	"NOTICE-knowledge-sources.md",
	"NOTICE-emuera-lsp-port.md",
	"NOTICE-era-core-dialect.md",
	"NOTICE-agent-play.md",
]

test("① 根 NOTICE/ 副本存在，且与源文件逐字节一致", () => {
	for (const name of NOTICE_FILES) {
		const source = path.join(ROOT, "packages/era-harness-core", name)
		const shipped = path.join(ROOT, "NOTICE", name)
		assert.ok(fs.existsSync(source), `源文件缺失：packages/era-harness-core/${name}`)
		assert.ok(fs.existsSync(shipped), `NOTICE/${name} 不存在（跑 npm run sync:notices）`)
		assert.ok(
			fs.readFileSync(source).equals(fs.readFileSync(shipped)),
			`NOTICE/${name} 与源文件不一致（改完源文件要跑 npm run sync:notices）`,
		)
	}
})

test("② README 里的 NOTICE 链接都指向仓库中真实存在的文件", () => {
	const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8")
	const links = [...readme.matchAll(/\]\(([^)]*NOTICE[^)]*)\)/g)].map((match) => match[1])
	assert.ok(links.length >= 1, "README 至少应链接一份许可声明")
	for (const link of links) {
		const target = link.split("#")[0]
		if (/^https?:/i.test(target)) continue
		assert.ok(fs.existsSync(path.join(ROOT, target)), `README 链接指向不存在的文件：${target}`)
	}
})

test("③ .vscodeignore 不会把 NOTICE/ 排除掉（否则副本也进不了包）", () => {
	const ignore = fs.readFileSync(path.join(ROOT, ".vscodeignore"), "utf8")
	const lines = ignore
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith("#"))
	const blocksNotice = lines.some((line) => line === "NOTICE" || line === "NOTICE/**" || line === "**/NOTICE" || line === "**")
	assert.equal(blocksNotice, false, "`.vscodeignore` 里有规则会排除 NOTICE/：署名声明的副本进不了包")
})

test("④ 打包脚本会先刷新副本（package / vsix 都接 sync:notices）", () => {
	const scripts = (JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { scripts?: Record<string, string> })
		.scripts
	assert.ok(scripts?.["sync:notices"], "package.json 缺 sync:notices 脚本")
	assert.ok(scripts.package?.includes("sync:notices"), "npm run package 必须先跑 sync:notices")
	assert.ok(scripts.vsix?.includes("sync:notices"), "npm run vsix 必须先跑 sync:notices")
})

test("⑤ 根许可为 MITNC-1.1，同时保留上游 Apache-2.0 全文与元数据声明", () => {
	const license = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8")
	assert.match(license, /MIT \+ No Capture License \(MITNC-1\.1\)/)
	assert.match(license, /SPDX-License-Identifier: LicenseRef-MITNC-1\.1/)
	assert.match(license, /Copyright \(c\) 2026 era harness contributors/)
	const apache = fs.readFileSync(path.join(ROOT, "LICENSE-APACHE"), "utf8")
	assert.match(apache, /Apache License/)
	assert.match(apache, /Version 2\.0/)
	assert.match(apache, /Cline\.chinese|Cline Chinese/)
	const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { license?: string }
	const corePkg = JSON.parse(fs.readFileSync(path.join(ROOT, "packages/era-harness-core/package.json"), "utf8")) as {
		license?: string
	}
	assert.equal(pkg.license, "SEE LICENSE IN LICENSE")
	assert.equal(corePkg.license, "SEE LICENSE IN LICENSE")
})

/**
 * 把许可声明文件同步到会被打进 vsix 的位置（KB 08 #308 / C3）。
 *
 * 为什么需要这一步：NOTICE 的事实源在 `packages/era-harness-core/`，而 `.vscodeignore`
 * 为了不把核心库源码带进包，整目录 `packages/**` 排除。于是 marketplace 包里有 README
 * 指向 `packages/era-harness-core/NOTICE-emuera-sk-doc.md`，点开却是 404；更关键的是
 * **CC BY-NC 4.0 的署名文件根本没随包分发**（再分发条件是「原样保留该文件」）。
 *
 * `!` 否定规则救不了这个问题（父目录被排除后子项捞不回来，与 codicon 注释同理），
 * 所以改成在仓库根 `NOTICE/` 放一份逐字节相同的副本，由本脚本在打包前刷新。
 * 一致性由 `npm run gate`（许可声明随包）与 `test/update/notice-packaging.spec.ts` 双向校验：
 * 只改源文件没重跑同步 = 红。
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const SOURCE_DIR = path.join(root, "packages", "era-harness-core")
const TARGET_DIR = path.join(root, "NOTICE")

const FILES = [
	"NOTICE-emuera-sk-doc.md",
	"NOTICE-knowledge-sources.md",
	"NOTICE-emuera-lsp-port.md",
	"NOTICE-era-core-dialect.md",
	"NOTICE-agent-play.md",
]

fs.mkdirSync(TARGET_DIR, { recursive: true })

let changed = 0
for (const name of FILES) {
	const source = path.join(SOURCE_DIR, name)
	const target = path.join(TARGET_DIR, name)
	if (!fs.existsSync(source)) {
		console.error(`[sync-notices] 缺少源文件：${path.relative(root, source)}`)
		process.exitCode = 1
		continue
	}
	const bytes = fs.readFileSync(source)
	const same = fs.existsSync(target) && fs.readFileSync(target).equals(bytes)
	if (!same) {
		fs.writeFileSync(target, bytes)
		changed++
		console.log(`[sync-notices] 已更新 NOTICE/${name}`)
	}
}

if (changed === 0) {
	console.log(`[sync-notices] ${FILES.length} 份声明已是最新`)
}

/**
 * 08 #308 / 外部报告 B2（终端部分）：没有换行的输出原先一直憋在行缓冲里。
 *
 * 进度条或一次性大块输出（如 `git clone --progress`、base64 转储）没有 `\n`，
 * 只有等命令结束才 `emitRemainingBuffer`，期间界面一片空白且内存持续上涨。
 * 这里锁两处实现（VS Code 外壳集成 / 独立终端）都按字节阈值先吐块。
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { MAX_UNTERMINATED_LINE_CHARS } from "../../src/integrations/terminal/constants"

const repoRoot = process.cwd()
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), "utf8")

function stripComments(src: string): string {
	return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
}

const targets = [
	["src/hosts/vscode/terminal/VscodeTerminalProcess.ts", "private emitIfEol("],
	["src/integrations/terminal/standalone/StandaloneTerminalProcess.ts", "private emitLines("],
] as const

test("B2：无换行阈值是有限的（16KB 量级），不是「等到结束」", () => {
	assert.equal(MAX_UNTERMINATED_LINE_CHARS, 16 * 1024)
	assert.ok(MAX_UNTERMINATED_LINE_CHARS > 0 && MAX_UNTERMINATED_LINE_CHARS < 1024 * 1024)
})

for (const [file, anchor] of targets) {
	test(`B2：${path.basename(file)} 在无换行时按阈值吐块`, () => {
		const src = stripComments(read(file))
		const start = src.indexOf(anchor)
		assert.ok(start > 0, `找不到行缓冲实现：${anchor}`)
		const body = src.slice(start, start + 1400)
		assert.match(body, /this\.buffer\.length >= MAX_UNTERMINATED_LINE_CHARS/, "缺无换行吐块判据")
		assert.match(
			body,
			/this\.buffer = this\.buffer\.slice\(MAX_UNTERMINATED_LINE_CHARS\)/,
			"吐块后必须推进缓冲，否则会重复吐同一段",
		)
		assert.match(body, /this\.emit\("line", chunkText\)/, "应当把块作为一行推出")
	})
}

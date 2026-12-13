/**
 * KB 08 #304：同一份字节在三个入口必须解出同一段文本。
 *
 * 三个入口：
 * ① 核心库 `@eraharness/encoding`（BOM → 严格 UTF-8 → CP932）——写路径与 readTextFile 的判据；
 * ② 更新器 `decodeLikeEngine`——闸门与标签索引；
 * ③ 聊天读取 `extractTextFromFile`——模型看到的正文（旧实现交给 chardet）。
 *
 * 旧实现的第三个入口对短日文 CP932 样本会判成 windows-1252（西欧乱码）或 ISO-2022-JP
 * （iconv 直接抛），于是「核心库 9 份一致、更新器 9 份一致、聊天 9 份三种结果」。
 */

import assert from "node:assert/strict"
import fsSync from "node:fs"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import * as iconv from "iconv-lite"
import { decodeToUtf8, readTextFile } from "../../packages/era-harness-core/src/encoding/encoding"
import { decodeLikeEngine } from "../../src/core/update/decode"
import { extractTextFromFile } from "../../src/integrations/misc/extract-text"

const TMP = fsSync.mkdtempSync(path.join(os.tmpdir(), "era-encoding-"))

const utf8 = (text: string) => Buffer.from(text, "utf8")
const cp932 = (text: string) => iconv.encode(text, "shift_jis")

/** 三个入口对同一份字节的结论 */
async function threePaths(fileName: string, bytes: Buffer): Promise<{ core: string; updater: string; chat: string }> {
	const filePath = path.join(TMP, fileName)
	await fs.writeFile(filePath, bytes)
	const chat = await extractTextFromFile(filePath)
	return { core: decodeToUtf8(bytes).text, updater: decodeLikeEngine(bytes), chat }
}

const SAMPLES: Array<{ name: string; file: string; bytes: Buffer; expect: string }> = [
	{
		name: "UTF-8 无 BOM",
		file: "utf8.ERB",
		bytes: utf8("@PRINTFORM 日本語テスト\nRETURN\n"),
		expect: "@PRINTFORM 日本語テスト\nRETURN\n",
	},
	{
		name: "UTF-8 带 BOM",
		file: "utf8bom.ERB",
		bytes: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8("@PRINTFORM 日本語①\n")]),
		expect: "@PRINTFORM 日本語①\n",
	},
	{
		name: "CP932 长样本（带换行）",
		file: "cp932.ERB",
		bytes: cp932("@PRINTFORM 日本語テスト\n@髙﨑\nRETURN\n"),
		expect: "@PRINTFORM 日本語テスト\n@髙﨑\nRETURN\n",
	},
	{
		name: "CP932 短样本（无换行，最容易被 chardet 判成西欧）",
		file: "cp932-short.ERB",
		bytes: cp932("日本"),
		expect: "日本",
	},
	{
		name: "CP932 半角片假名 + ①",
		file: "cp932-half.ERH",
		bytes: cp932("ｱｲｳ①"),
		expect: "ｱｲｳ①",
	},
	{
		name: "游戏 CSV（CP932）",
		file: "Chara.csv",
		bytes: cp932("名前,呼び名\n玲夢,れむ\n"),
		expect: "名前,呼び名\n玲夢,れむ\n",
	},
	{ name: "纯 ASCII", file: "ascii.ERB", bytes: utf8("@FOO\nRETURN\n"), expect: "@FOO\nRETURN\n" },
	{ name: "空文件", file: "empty.ERB", bytes: Buffer.alloc(0), expect: "" },
]

for (const sample of SAMPLES) {
	test(`三入口一致：${sample.name}`, async () => {
		const result = await threePaths(sample.file, sample.bytes)
		assert.equal(result.core, sample.expect, "核心库")
		assert.equal(result.updater, sample.expect, "更新器")
		assert.equal(result.chat, sample.expect, "聊天读取（旧实现在短 CP932 样本上会乱码）")
	})
}

test("UTF-16LE（带 BOM）三入口给同一段文本", async () => {
	const text = "@PRINTFORM 日本語\n"
	const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")])
	const result = await threePaths("utf16.ERB", bytes)
	// 更新器只认 UTF-8 / CP932（引擎口径），这里只要求核心库与聊天读取一致且不出错
	assert.equal(result.core, text)
	assert.equal(result.chat, text)
})

test("截断：无换行的长 UTF-8 前缀不得被切成 CP932 乱码（KB 08 #304）", async () => {
	const text = "日".repeat(400)
	const filePath = path.join(TMP, "long-nonl.ERB")
	await fs.writeFile(filePath, utf8(text))

	const read = await readTextFile(filePath, { maxBytes: 1024 })
	assert.equal(read.truncated, true)
	assert.equal(read.totalBytes, Buffer.byteLength(text, "utf8"))
	assert.ok(!read.text.includes("\uFFFD"), "截断处不得出现替换符")
	assert.ok(read.text.startsWith("日"), `开头必须是正常汉字，实际：${read.text.slice(0, 12)}`)
	assert.ok(!read.text.includes("“"), "不得退化成西欧字符")
	assert.equal(read.lossy, true, "丢掉了半个字符就必须如实标记有损")
	// 1024 字节 = 341 个完整「日」+ 1 个残字节 → 回退后 1023 字节
	assert.equal(read.text.split("\n[已截断")[0], "日".repeat(341))
})

test("截断：正好切在字符边界时不得白丢一字节（KB 08 #311 R8）", async () => {
	const text = "日".repeat(400)
	const filePath = path.join(TMP, "exact-boundary.ERB")
	await fs.writeFile(filePath, utf8(text))

	// 1023 = 341 × 3，正好是整个「日」的边界
	const read = await readTextFile(filePath, { maxBytes: 1023 })
	assert.equal(read.text.split("\n[已截断")[0], "日".repeat(341))
	assert.equal(read.lossy, false, "没有丢字符就不能误标有损")
})

test("截断：UTF-16LE 切在半个 code unit 上要按 2 字节对齐（KB 08 #311 R8）", async () => {
	const text = "日本語".repeat(100)
	const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")])
	const filePath = path.join(TMP, "utf16-odd.ERB")
	await fs.writeFile(filePath, bytes)

	const read = await readTextFile(filePath, { maxBytes: 2 + 2 * 10 + 1 })
	assert.equal(read.text.split("\n[已截断")[0], text.slice(0, 10), "半个 code unit 必须被丢掉")
	assert.ok(!read.text.includes("\uFFFD"), "不得把半个字符解成替换符")
	assert.equal(read.lossy, true, "丢了半个 code unit 就必须如实标记")
})

test("截断：UTF-16LE 切在代理对中间时整对丢弃（R8）", async () => {
	const text = "😀".repeat(10) // 每个 4 字节（高低代理各 2 字节）
	const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")])
	const filePath = path.join(TMP, "utf16-surrogate.ERB")
	await fs.writeFile(filePath, bytes)

	// 2（BOM）+ 3 个完整 emoji（12）+ 高代理（2）= 16
	const read = await readTextFile(filePath, { maxBytes: 2 + 12 + 2 })
	assert.equal(read.text.split("\n[已截断")[0], "😀".repeat(3))
	assert.ok(!read.text.includes("\uFFFD"), "落单的高代理不得进文本")
	assert.equal(read.lossy, true)
})

test("截断：UTF-16BE 同样按 code unit 对齐（R8）", async () => {
	const text = "日本語".repeat(100)
	const le = Buffer.from(text, "utf16le")
	const be = Buffer.from(le)
	be.swap16()
	const bytes = Buffer.concat([Buffer.from([0xfe, 0xff]), be])
	const filePath = path.join(TMP, "utf16be-odd.ERB")
	await fs.writeFile(filePath, bytes)

	const read = await readTextFile(filePath, { maxBytes: 2 + 2 * 10 + 1 })
	assert.equal(read.text.split("\n[已截断")[0], text.slice(0, 10))
	assert.ok(!read.text.includes("\uFFFD"))
})

test("截断：换行正好在第 0 字节时按换行边界处理（lastBreak >= 0）", async () => {
	const text = `\n${"日".repeat(400)}`
	const filePath = path.join(TMP, "leading-nl.ERB")
	await fs.writeFile(filePath, utf8(text))

	const read = await readTextFile(filePath, { maxBytes: 1024 })
	// 第一行只有一个换行符，截断后应只剩 "\n"
	assert.equal(read.text.split("\n[已截断")[0], "\n")
})

// —— UTF-32（Node 的 Buffer 没有 utf32 编码标签，fixture 手工编码）——

function utf32le(text: string): Buffer {
	const units = [...text].map((ch) => ch.codePointAt(0) ?? 0)
	const buf = Buffer.alloc(units.length * 4)
	units.forEach((cp, i) => buf.writeUInt32LE(cp, i * 4))
	return buf
}

test("三入口一致：UTF-32LE 带 BOM（核心库与聊天读取；更新器只认 UTF-8/CP932 不比对）", async () => {
	const text = "@PRINTFORM 日本語\n"
	const bytes = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x00]), utf32le(text)])
	const result = await threePaths("utf32.ERB", bytes)
	assert.equal(result.core, text)
	assert.equal(result.chat, text)
})

test("聊天读取：UTF-32LE 的 .txt 走 iconv 分流也不乱码", async () => {
	const text = "hello 日本語\n"
	const filePath = path.join(TMP, "utf32.txt")
	await fs.writeFile(filePath, Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x00]), utf32le(text)]))
	const chat = await extractTextFromFile(filePath)
	assert.ok(chat.includes("hello"), chat.slice(0, 60))
	assert.ok(chat.includes("日本語"), chat.slice(0, 60))
	assert.ok(!chat.includes("\uFFFD"), "不得出现替换符")
})

test("截断：UTF-32LE 切在残字节上按 4 字节对齐", async () => {
	const text = "日本語".repeat(100)
	const bytes = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x00]), utf32le(text)])
	const filePath = path.join(TMP, "utf32-odd.ERB")
	await fs.writeFile(filePath, bytes)

	// 4（BOM）+ 10 个完整字符（40）+ 2 个残字节
	const read = await readTextFile(filePath, { maxBytes: 4 + 40 + 2 })
	assert.equal(read.text.split("\n[已截断")[0], text.slice(0, 10), "残字节必须被丢掉")
	assert.ok(!read.text.includes("\uFFFD"), "不得把半个码位解成替换符")
	assert.equal(read.lossy, true, "丢了残字节就必须如实标记")
})

test("三入口一致：UTF-32BE 带 BOM（核心库与聊天读取；更新器只认 UTF-8/CP932 不比对）", async () => {
	const text = "@PRINTFORM 日本語\n"
	const bytes = Buffer.concat([Buffer.from([0x00, 0x00, 0xfe, 0xff]), utf32le(text).swap32()])
	const result = await threePaths("utf32be.ERB", bytes)
	assert.equal(result.core, text)
	assert.equal(result.chat, text)
})

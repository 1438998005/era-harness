/**
 * 增量日志读（报告 43 §5.1 P1-2 / A9）与 CliDebug `log` 命令的增量差量。
 *
 * 1. 文件日志（`run_game` / `log_diagnose`）：按字节 offset 读新增部分，
 *    不再只靠「mtime 判新」然后整份重读。文件被重写/缩短时标记 `restarted=true` 从 0 读。
 * 2. CliDebug `log` 命令返回的是整个控制台缓冲（引擎不支持 byte offset）：
 *    上层记住上次全文，新全文以旧全文为前缀时只返回追加的差量；
 *    否则（被清空/缩短）标记 `reset=true` 并返回尾部。
 */

import fs from "node:fs/promises"
import { clampContent, OUTPUT_BUDGETS } from "./output-budget"

export interface LogIncrementOptions {
	filePath: string
	/** 上次读到的字节位置；省略/0 表示从头读 */
	offset?: number
	/** 单次最多读多少字节（默认 OUTPUT_BUDGETS.incrementalLogBytes） */
	maxBytes?: number
}

export interface LogIncrementResult {
	text: string
	/** 读完后应记住的下一游标（字节） */
	nextOffset: number
	/** 本次是否读到了新字节 */
	grew: boolean
	/** 文件被重写/缩短（或没有给 offset 时从头读）→ 读的是开头 */
	restarted: boolean
	/** 本次因 maxBytes 上限截断（nextOffset 指向尚未读的位置，可继续增量） */
	truncated: boolean
	/** 文件当前总大小 */
	sizeBytes: number
	/** 文件是否存在；false 时其余字段无意义 */
	exists: boolean
}

function isContinuationByte(byte: number): boolean {
	return (byte & 0xc0) === 0x80
}

/** 起始字节若落在多字节字符中间（续字节），向后跳到下一个字符起点 */
function alignUtf8Start(slice: Buffer, length: number): number {
	let index = 0
	while (index < length && isContinuationByte(slice[index] as number)) {
		index++
	}
	return index
}

/**
 * 截断位置若切在 UTF-8 多字节字符中间，回退到该字符的起始字节：
 * 不完整的尾序列留给下一次增量读，避免两边各出一个 U+FFFD。
 */
function alignUtf8End(slice: Buffer, begin: number, end: number): number {
	let index = end - 1
	let continuationBytes = 0
	while (index >= begin && continuationBytes < 3 && isContinuationByte(slice[index] as number)) {
		index--
		continuationBytes++
	}
	if (index < begin) {
		return begin
	}
	const lead = slice[index] as number
	let expected = 1
	if ((lead & 0x80) === 0) expected = 1
	else if ((lead & 0xe0) === 0xc0) expected = 2
	else if ((lead & 0xf0) === 0xe0) expected = 3
	else if ((lead & 0xf8) === 0xf0) expected = 4
	else return end
	return end - index >= expected ? end : index
}

/**
 * 读文件自 `offset` 起的新增内容（UTF-8，offset=0 时剥 BOM）。
 * 文件不存在不抛错，返回 `exists:false`（引擎日志可能还没生成）。
 */
export async function readLogIncrement(options: LogIncrementOptions): Promise<LogIncrementResult> {
	const maxBytes = Math.max(1024, Math.floor(options.maxBytes ?? OUTPUT_BUDGETS.incrementalLogBytes))
	const requestedOffset = Math.max(0, Math.floor(options.offset ?? 0))
	let sizeBytes: number
	try {
		sizeBytes = (await fs.stat(options.filePath)).size
	} catch {
		return {
			text: "",
			nextOffset: requestedOffset,
			grew: false,
			restarted: false,
			truncated: false,
			sizeBytes: 0,
			exists: false,
		}
	}
	const restarted = requestedOffset === 0 || sizeBytes < requestedOffset
	const start = restarted ? 0 : requestedOffset
	if (sizeBytes === start) {
		return { text: "", nextOffset: start, grew: false, restarted, truncated: false, sizeBytes, exists: true }
	}
	const readLength = Math.min(sizeBytes - start, maxBytes)
	const handle = await fs.open(options.filePath, "r")
	try {
		const buffer = Buffer.alloc(readLength)
		const { bytesRead } = await handle.read(buffer, 0, readLength, start)
		const slice = buffer.subarray(0, bytesRead)
		const begin = alignUtf8Start(slice, bytesRead)
		const reachedEnd = start + bytesRead >= sizeBytes
		// 只有还有后续未读字节时才需要保住不完整尾序列；读到文件尾时照常解码（损坏数据给替换符）
		const end = reachedEnd ? Math.max(begin, bytesRead) : alignUtf8End(slice, begin, bytesRead)
		let text = slice.subarray(begin, end).toString("utf8")
		if (start === 0 && text.charCodeAt(0) === 0xfeff) {
			text = text.slice(1)
		}
		const nextOffset = start + end
		return {
			text,
			nextOffset,
			grew: nextOffset > start,
			restarted,
			truncated: nextOffset < sizeBytes,
			sizeBytes,
			exists: true,
		}
	} finally {
		await handle.close()
	}
}

export interface ConsoleLogDelta {
	/** 本次新增部分（尾部截断到 maxChars） */
	text: string
	/** 是否是纯增量（true）还是缓冲被重置/缩短后回放尾部（false） */
	delta: boolean
	/** 缓冲被重置/缩短（不再以旧全文开头） */
	reset: boolean
	truncated: boolean
	omittedChars: number
	omittedLines: number
	totalChars: number
}

/**
 * CliDebug `log` 全文的增量差量：新全文以旧全文开头 → 只返回追加部分；
 * 否则标记 `reset=true` 返回尾部（会明确标注省略）。
 */
export function diffConsoleLog(
	previous: string | undefined,
	next: string,
	maxChars: number = OUTPUT_BUDGETS.logTailChars,
): ConsoleLogDelta {
	const reset = previous !== undefined && !next.startsWith(previous)
	const base = previous !== undefined && !reset ? next.slice(previous.length) : next
	const clamped = clampContent(base, maxChars, { mode: "tail" })
	return {
		text: clamped.text,
		delta: previous !== undefined && !reset,
		reset,
		truncated: clamped.truncated,
		omittedChars: clamped.omittedChars,
		omittedLines: clamped.omittedLines,
		totalChars: next.length,
	}
}

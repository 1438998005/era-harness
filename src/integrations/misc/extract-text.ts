import { decodeToUtf8 } from "@eraharness/encoding/encoding"
import ExcelJS from "exceljs"
import fs from "fs/promises"
import * as iconv from "iconv-lite"
import { isBinaryFile } from "isbinaryfile"
import * as chardet from "jschardet"
import mammoth from "mammoth"
import * as path from "path"
// @ts-expect-error-next-line
import pdf from "pdf-parse/lib/pdf-parse"
import { truncateContent } from "@/shared/content-limits"
import { Logger } from "@/shared/services/Logger"
import { sanitizeNotebookForLLM } from "./notebook-utils"

/**
 * Emuera 脚本与已确认的游戏数据：判码必须与核心库/更新器同一口径
 * （BOM → 严格 UTF-8 → CP932，见 `@eraharness/encoding`）。
 *
 * 这些扩展名不能再交给 chardet（KB 08 #304）：短日文 CP932 样本会被它判成
 * windows-1252，读出来是西欧乱码；判成 ISO-2022-JP 时 iconv 还会直接抛，
 * 同一份字节在「核心库 / 更新器 / 聊天读取」三个入口出现三种结果。
 */
const ENGINE_DECODED_EXTENSIONS = new Set([".erb", ".erh", ".csv"])

/**
 * 严格判断一段字节是否是合法 UTF-8。
 * Emuera 生态的脚本绝大多数是 UTF-8，先做这一步可以避免 jschardet
 * 把日文 UTF-8 误判成 windows-1252 / GB2312 后产生乱码。
 */
function isStrictUtf8(fileBuffer: Buffer): boolean {
	try {
		const bufferWithIsUtf8 = Buffer as unknown as { isUtf8?: (input: Uint8Array) => boolean }
		if (typeof bufferWithIsUtf8.isUtf8 === "function") {
			return bufferWithIsUtf8.isUtf8(fileBuffer)
		}
		new TextDecoder("utf-8", { fatal: true }).decode(fileBuffer)
		return true
	} catch (_error) {
		return false
	}
}

export async function detectEncoding(fileBuffer: Buffer, fileExtension?: string): Promise<string> {
	// 1) BOM 直判：Emuera 靠 BOM 识别 UTF-8，必须优先于任何猜测。
	//    顺序照引擎口径：4 字节的 UTF-32 BOM（FF FE 00 00）必须先于 2 字节的 UTF-16 判断。
	if (fileBuffer.length >= 3 && fileBuffer[0] === 0xef && fileBuffer[1] === 0xbb && fileBuffer[2] === 0xbf) {
		return "utf8"
	}
	if (
		fileBuffer.length >= 4 &&
		fileBuffer[0] === 0xff &&
		fileBuffer[1] === 0xfe &&
		fileBuffer[2] === 0x00 &&
		fileBuffer[3] === 0x00
	) {
		return "utf-32le"
	}
	if (fileBuffer.length >= 2 && fileBuffer[0] === 0xff && fileBuffer[1] === 0xfe) {
		return "utf16le"
	}
	if (fileBuffer.length >= 2 && fileBuffer[0] === 0xfe && fileBuffer[1] === 0xff) {
		return "utf16be"
	}
	if (
		fileBuffer.length >= 4 &&
		fileBuffer[0] === 0x00 &&
		fileBuffer[1] === 0x00 &&
		fileBuffer[2] === 0xfe &&
		fileBuffer[3] === 0xff
	) {
		return "utf-32be"
	}

	// 2) 能严格按 UTF-8 解码就是 UTF-8
	if (isStrictUtf8(fileBuffer)) {
		return "utf8"
	}

	// 3) 只有解不出来时才交给 chardet 推断（例如旧版 .txt/.bat）
	const detected = chardet.detect(fileBuffer)
	if (typeof detected === "string") {
		return detected
	} else if (detected && (detected as any).encoding) {
		return (detected as any).encoding
	} else {
		if (fileExtension) {
			const isBinary = await isBinaryFile(fileBuffer).catch(() => false)
			if (isBinary) {
				throw new Error(`Cannot read text for file type: ${fileExtension}`)
			}
		}
		return "utf8"
	}
}

export async function extractTextFromFile(filePath: string): Promise<string> {
	try {
		await fs.access(filePath)
	} catch (_error) {
		throw new Error(`File not found: ${filePath}`)
	}

	return callTextExtractionFunctions(filePath)
}

export interface TextExtractionOptions {
	/**
	 * 是否在抽取后立即截断到 400KB。默认 true（保持既有行为）。
	 * read_file 需要传 false：先按 start_line/end_line 切片，再对切片结果截断，
	 * 否则超大 ERB 的后半段永远读不到。
	 */
	truncate?: boolean
}

/**
 * Expects the fs.access call to have already been performed prior to calling.
 * Content is automatically truncated if it exceeds 400KB unless `truncate: false` is passed.
 */
export async function callTextExtractionFunctions(filePath: string, options?: TextExtractionOptions): Promise<string> {
	const fileExtension = path.extname(filePath).toLowerCase()

	// #167：20MB 限流原来只在 default 文本分支——PDF/DOCX/XLSX/IPYNB 会直接全量
	// 读盘 + 同步解析。前置到所有分支之前。
	const fileStat = await fs.stat(filePath)
	if (fileStat.size > 20 * 1000 * 1024) {
		// 20MB limit (20 * 1000 * 1024 bytes, decimal MB)
		throw new Error(`File is too large to read into context.`)
	}

	let content: string

	switch (fileExtension) {
		case ".pdf":
			content = await extractTextFromPDF(filePath)
			break
		case ".docx":
			content = await extractTextFromDOCX(filePath)
			break
		case ".ipynb":
			content = await extractTextFromIPYNB(filePath)
			break
		case ".xlsx":
			content = await extractTextFromExcel(filePath)
			break
		default:
			const fileBuffer = await fs.readFile(filePath)
			if (ENGINE_DECODED_EXTENSIONS.has(fileExtension)) {
				// 与核心库/更新器同一口径；lossy 必须让模型看见，否则它会拿着替换符写回去
				const decoded = decodeToUtf8(fileBuffer)
				content = decoded.lossy
					? `${decoded.text}\n[注意：本文件解码有损（${decoded.encoding}），个别字节无法还原；如有改动需求，先确认编码再落盘]`
					: decoded.text
				break
			}
			const detectedEncoding = await detectEncoding(fileBuffer, fileExtension)
			// #167：chardet 可能返回 iconv-lite 不支持的编码（如 ISO-2022-JP 这种
			// stateful 编码）——直接 decode 会抛 "Encoding not recognized"，让
			// read_file 对这个文件永久失败。兜底回 utf8。
			const encoding = iconv.encodingExists(detectedEncoding) ? detectedEncoding : "utf8"
			content = iconv.decode(fileBuffer, encoding)
	}

	// Truncate content if it exceeds 400KB to prevent context overflow
	if (options?.truncate === false) {
		return content
	}
	return truncateContent(content)
}

async function extractTextFromPDF(filePath: string): Promise<string> {
	const dataBuffer = await fs.readFile(filePath)
	const data = await pdf(dataBuffer)
	return data.text
}

async function extractTextFromDOCX(filePath: string): Promise<string> {
	const result = await mammoth.extractRawText({ path: filePath })
	return result.value
}

async function extractTextFromIPYNB(filePath: string): Promise<string> {
	const fileBuffer = await fs.readFile(filePath)
	const detectedEncoding = await detectEncoding(fileBuffer)
	// #167：同 default 分支——iconv 不支持的编码兜底回 utf8。
	const encoding = iconv.encodingExists(detectedEncoding) ? detectedEncoding : "utf8"
	const data = iconv.decode(fileBuffer, encoding)

	// Strip all outputs to reduce context size - outputs aren't needed for understanding
	// notebook structure. For Jupyter commands, the specific cell's outputs are included
	// separately via sanitizeCellForLLM which preserves text outputs.
	return sanitizeNotebookForLLM(data, true)
}

/**
 * Format the data inside Excel cells
 */
function formatCellValue(cell: ExcelJS.Cell): string {
	const value = cell.value
	if (value === null || value === undefined) {
		return ""
	}

	// Handle error values (#DIV/0!, #N/A, etc.)
	if (typeof value === "object" && "error" in value) {
		return `[Error: ${value.error}]`
	}

	// Handle dates - ExcelJS can parse them as Date objects
	if (value instanceof Date) {
		return value.toISOString().split("T")[0] // Just the date part
	}

	// Handle rich text
	if (typeof value === "object" && "richText" in value) {
		return value.richText.map((rt) => rt.text).join("")
	}

	// Handle hyperlinks
	if (typeof value === "object" && "text" in value && "hyperlink" in value) {
		return `${value.text} (${value.hyperlink})`
	}

	// Handle formulas - get the calculated result
	if (typeof value === "object" && "formula" in value) {
		if ("result" in value && value.result !== undefined && value.result !== null) {
			return value.result.toString()
		} else {
			return `[Formula: ${value.formula}]`
		}
	}

	return value.toString()
}

/**
 * Extract and format text from xlsx files
 */
async function extractTextFromExcel(filePath: string): Promise<string> {
	const workbook = new ExcelJS.Workbook()
	let excelText = ""

	try {
		await workbook.xlsx.readFile(filePath)

		workbook.eachSheet((worksheet, _sheetId) => {
			// Skip hidden sheets
			if (worksheet.state === "hidden" || worksheet.state === "veryHidden") {
				return
			}

			excelText += `--- Sheet: ${worksheet.name} ---\n`

			worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
				// Optional: limit processing for very large sheets
				if (rowNumber > 50000) {
					excelText += `[... truncated at row ${rowNumber} ...]\n`
					return false
				}

				const rowTexts: string[] = []
				let hasContent = false

				row.eachCell({ includeEmpty: true }, (cell, _colNumber) => {
					const cellText = formatCellValue(cell)
					if (cellText.trim()) {
						hasContent = true
					}
					rowTexts.push(cellText)
				})

				// Only add rows with actual content
				if (hasContent) {
					excelText += rowTexts.join("\t") + "\n"
				}

				return true
			})

			excelText += "\n" // Blank line between sheets
		})

		return excelText.trim()
	} catch (error: any) {
		Logger.error(`Error extracting text from Excel ${filePath}:`, error)
		throw new Error(`Failed to extract text from Excel: ${error.message}`)
	}
}

/**
 * Helper function used to load file(s) and format them into a string
 */
export async function processFilesIntoText(files: string[]): Promise<string> {
	const fileContentsPromises = files.map(async (filePath) => {
		try {
			// Check if file exists and is binary
			//const isBinary = await isBinaryFile(filePath).catch(() => false)
			//if (isBinary) {
			//	return `<file_content path="${filePath.toPosix()}">\n(Binary file, unable to display content)\n</file_content>`
			//}
			const content = await extractTextFromFile(filePath)
			return `<file_content path="${filePath.toPosix()}">\n${content}\n</file_content>`
		} catch (error) {
			Logger.error(`Error processing file ${filePath}:`, error)
			return `<file_content path="${filePath.toPosix()}">\nError fetching content: ${error.message}\n</file_content>`
		}
	})

	const fileContents = await Promise.all(fileContentsPromises)

	const validFileContents = fileContents.filter((content) => content !== null).join("\n\n")

	if (validFileContents) {
		return `Files attached by the user:\n\n${validFileContents}`
	}

	// returns empty string if no files were loaded properly
	return ""
}

import { readFile } from "node:fs/promises"
import { resolve as resolvePath } from "node:path"
import type { ToolUse } from "@core/assistant-message"
import { diffErbStructure, formatErbStructureWarning, isErbLikePath } from "@core/era/erb-check"
import { formatResponse } from "@core/prompts/responses"
import { resolveWorkspacePath } from "@core/workspace"
import { detectEncoding, processFilesIntoText } from "@integrations/misc/extract-text"
import type { ClineSayTool } from "@shared/ExtensionMessage"
import { fileExistsAtPath } from "@utils/fs"
import { getReadablePath, isLocatedInWorkspace } from "@utils/path"
import { applyPatch } from "diff"
import * as iconv from "iconv-lite"
import type { DiffViewProvider } from "@/integrations/editor/DiffViewProvider"
import { telemetryService } from "@/services/telemetry"
import { BASH_WRAPPERS, DiffError, PATCH_MARKERS, type Patch, PatchActionType, type PatchChunk } from "@/shared/Patch"
import { preserveEscaping } from "@/shared/string"
import { ClineDefaultTool } from "@/shared/tools"
import type { ToolResponse } from "../../index"
import { showNotificationForApproval } from "../../utils"
import type { IFullyManagedTool } from "../ToolExecutorCoordinator"
import type { ToolValidator } from "../ToolValidator"
import type { TaskConfig } from "../types/TaskConfig"
import type { StronglyTypedUIHelpers } from "../types/UIHelpers"
import { captureAccepted, captureRejected, getModelInfo } from "../utils/AiOutputTelemetry"
import { announceAiApprovalReferral, requestAiApproval, withAiApprovalLock } from "../utils/aiApproval"
import { type FileOpsResult, FileProviderOperations } from "../utils/FileProviderOperations"
import { PatchParser } from "../utils/PatchParser"
import { PathResolver } from "../utils/PathResolver"
import { ToolResultUtils } from "../utils/ToolResultUtils"

interface FileChange {
	type: PatchActionType
	oldContent?: string
	newContent?: string
	movePath?: string
	/** Starting line numbers (1-indexed) for each chunk in the patch */
	startLineNumbers?: number[]
}

interface Commit {
	changes: Record<string, FileChange>
}

export const PatchClineSayMap = {
	[PatchActionType.ADD]: "newFileCreated",
	[PatchActionType.DELETE]: "fileDeleted",
	[PatchActionType.UPDATE]: "editedExistingFile",
}

export class ApplyPatchHandler implements IFullyManagedTool {
	readonly name = ClineDefaultTool.APPLY_PATCH
	private config?: TaskConfig
	private pathResolver?: PathResolver
	private providerOps?: FileProviderOperations

	constructor(private validator: ToolValidator) {}

	private initializeHelpers(config: TaskConfig): void {
		if (!this.pathResolver || this.config !== config) {
			this.pathResolver = new PathResolver(config, this.validator)
		}
		if (!this.providerOps) {
			this.providerOps = new FileProviderOperations(config.services.diffViewProvider)
		}
	}

	getDescription(_block: ToolUse): string {
		return `[${this.name} for patch application]`
	}

	async handlePartialBlock(block: ToolUse, uiHelpers: StronglyTypedUIHelpers): Promise<void> {
		const rawInput = block.params.input
		if (!rawInput) {
			return
		}

		try {
			const allFiles = this.extractAllFiles(rawInput)
			if (allFiles.length === 0) {
				return
			}

			const config = uiHelpers.getConfig()
			this.initializeHelpers(config)

			// Preview the first file being edited
			await this.previewPatchStream(rawInput, uiHelpers).catch(() => {})
		} catch {
			// Wait for more data if parsing fails
		}
	}

	private async previewPatchStream(rawInput: string, uiHelpers: StronglyTypedUIHelpers): Promise<void> {
		const config = uiHelpers.getConfig()
		const provider = config.services.diffViewProvider
		this.initializeHelpers(config)

		// #156：预览只设置 provider.editType、不 open 也不 reset——这批值会残留到
		// 下一个工具；WriteToFileToolHandler 信任残留 editType 判 fileExists，会把
		// 「新文件」当成「修改已有文件」走 modify 分支读盘 ENOENT。预览结束（含
		// 中途 return/throw）必须恢复现场。
		const prevEditType = provider.editType
		try {
			await this.previewPatchStreamInner(rawInput, provider, config)
		} finally {
			provider.editType = prevEditType
		}
	}

	private async previewPatchStreamInner(rawInput: string, provider: DiffViewProvider, config: TaskConfig): Promise<void> {
		const lines = this.stripBashWrapper(rawInput.split("\n"))

		// Extract the first operation path and type
		let targetPath: string | undefined
		let actionType: PatchActionType | undefined
		let contentStartIndex = -1

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]
			if (line.startsWith(PATCH_MARKERS.ADD)) {
				provider.editType = "modify"
				targetPath = line.substring(PATCH_MARKERS.ADD.length).trim()
				actionType = PatchActionType.ADD
				contentStartIndex = i + 1
				break
			}
			if (line.startsWith(PATCH_MARKERS.UPDATE)) {
				provider.editType = "modify"
				targetPath = line.substring(PATCH_MARKERS.UPDATE.length).trim()
				actionType = PatchActionType.UPDATE
				contentStartIndex = i + 1
				break
			}
			if (line.startsWith(PATCH_MARKERS.DELETE)) {
				targetPath = line.substring(PATCH_MARKERS.DELETE.length).trim()
				actionType = PatchActionType.DELETE
				contentStartIndex = i + 1
				break
			}
		}

		if (!targetPath || targetPath.length === 0 || targetPath.includes("***") || !actionType) {
			return
		}

		// Check for move marker
		let movePath: string | undefined
		if (actionType === PatchActionType.UPDATE && contentStartIndex >= 0) {
			const nextLine = lines[contentStartIndex]
			if (nextLine?.startsWith(PATCH_MARKERS.MOVE)) {
				movePath = nextLine.substring(PATCH_MARKERS.MOVE.length).trim()
				contentStartIndex++
			}
		}

		// For ADD operations, ensure we have content
		if (actionType === PatchActionType.ADD) {
			if (contentStartIndex < 0 || contentStartIndex >= lines.length) {
				return
			}
			const contentLines = lines.slice(contentStartIndex)
			if (contentLines.length === 0 || (contentLines.length === 1 && contentLines[0] === "")) {
				return
			}
		}

		const finalPath = movePath || targetPath
		const targetResolution = await this.pathResolver!.resolveAndValidate(finalPath, "ApplyPatchHandler.previewPatch")
		if (!targetResolution) {
			return
		}

		await config.callbacks
			.ask(
				"tool",
				JSON.stringify({
					tool: PatchClineSayMap[actionType],
					path: getReadablePath(config.cwd, finalPath),
					content: rawInput,
					operationIsLocatedInWorkspace: await isLocatedInWorkspace(finalPath),
				}),
				true,
			)
			.catch(() => {}) // sending true for partial even though it's not a partial, this shows the edit row before the content is streamed into the editor

		const stream: { content: string | undefined } = { content: undefined }

		switch (actionType) {
			case PatchActionType.ADD: {
				const contentLines = lines.slice(contentStartIndex)
				stream.content = contentLines
					.filter((l) => l.startsWith("+"))
					.map((l) => l.substring(1))
					.join("\n")
				break
			}
			case PatchActionType.UPDATE: {
				const sourceResolution = await this.pathResolver!.resolveAndValidate(
					targetPath,
					"ApplyPatchHandler.previewPatch.source",
				)
				if (!sourceResolution) {
					return
				}

				const originalContent = provider.originalContent
				if (originalContent === undefined) {
					return
				}

				// For streaming preview, just show original content - full application happens in execute
				stream.content = originalContent
				break
			}
			case PatchActionType.DELETE:
				stream.content = ""
				provider.editType = "modify"
				break
			default:
				return
		}

		if (stream.content === undefined) {
			return
		}
	}

	async execute(config: TaskConfig, block: ToolUse): Promise<ToolResponse> {
		const provider = config.services.diffViewProvider
		const rawInput = block.params.input

		if (!rawInput) {
			config.taskState.consecutiveMistakeCount++
			return await config.callbacks.sayAndCreateMissingParamError(block.name, "input")
		}

		// era harness（2026-10-24 同类扫描）：方言残片混进 patch 头部的文件路径
		// （如 `*** Update File: x</path>`）要到写盘阶段才炸出难懂的 EINVAL。
		// patch 正文合法地大量含尖括号，所以只查**头部提取出的文件路径**。
		// #140：MOVE 行的目标（*** Move to: x）也要扫——extractAllFiles 只扫
		// ADD/UPDATE/DELETE，Move 的目标此前漏网，到写盘才炸 EINVAL。
		const dirtyPath = [
			...this.extractAllFiles(rawInput),
			...this.extractFilesForOperations(rawInput, [PATCH_MARKERS.MOVE]),
		].find((p) => /[<>]/.test(p))
		if (dirtyPath) {
			config.taskState.consecutiveMistakeCount++
			return formatResponse.toolError(
				`Invalid path '${dirtyPath}' in patch input: it contains '<' or '>' (usually a leftover from malformed tool-call markup). Re-issue the patch with clean file paths.`,
			)
		}

		config.taskState.consecutiveMistakeCount = 0
		this.initializeHelpers(config)

		if (provider.isEditing) {
			try {
				await provider.reset()
			} catch {
				// Ignore reset errors
			}
		}

		try {
			const lines = this.preprocessLines(rawInput)

			// Identify files needed
			const filesToLoad = this.extractFilesForOperations(rawInput, [PATCH_MARKERS.UPDATE, PATCH_MARKERS.DELETE])
			const currentFiles = await this.loadFiles(config, filesToLoad)

			// Parse patch
			const parser = new PatchParser(lines, currentFiles)
			const { patch, fuzz } = parser.parse()

			// Convert to commit
			const commit = await this.patchToCommit(patch, currentFiles)

			this.config = config

			// Run PreToolUse hook before applying changes
			try {
				const { ToolHookUtils } = await import("../utils/ToolHookUtils")
				await ToolHookUtils.runPreToolUseIfEnabled(config, block)
			} catch (error) {
				const { PreToolUseHookCancellationError } = await import("@core/hooks/PreToolUseHookCancellationError")
				if (error instanceof PreToolUseHookCancellationError) {
					await provider.reset()
					return "The user denied this operation. The patch was not applied."
				}
				throw error
			}

			// Generate summary
			const changedFiles = Object.keys(commit.changes)
			const messages = await this.generateChangeSummary(commit.changes)

			const finalResponses = []
			const applyResults: Record<string, FileOpsResult> = {}

			// Create a mapping from message path to original commit change key
			// (needed because for move operations, message.path is the new path, but commit.changes key is the old path)
			const pathToChangeKey = new Map<string, string>()
			for (const [originalPath, change] of Object.entries(commit.changes)) {
				if (change.type === PatchActionType.UPDATE && change.movePath) {
					pathToChangeKey.set(change.movePath, originalPath)
				} else {
					pathToChangeKey.set(originalPath, originalPath)
				}
			}

			// For each file: prepare, get approval, then save
			for (const message of messages) {
				const messagePath = message.path
				if (!messagePath) {
					continue
				}

				// Get the original change key (for move operations, this is the old path)
				const originalPath = pathToChangeKey.get(messagePath)
				if (!originalPath) {
					continue
				}

				const change = commit.changes[originalPath]
				if (!change) {
					continue
				}

				// Determine the actual file path to use for operations
				// For move operations, we prepare the new file, but the change is keyed by the old path
				const operationPath = change.type === PatchActionType.UPDATE && change.movePath ? change.movePath : originalPath

				// Prepare the change for this file (open and update, but don't save)
				await this.prepareFileChange(change, operationPath)

				// Get approval
				const approved = await this.handleApproval(config, block, message, rawInput, change)
				if (!approved) {
					this.config = undefined
					config.taskState.didRejectTool = true
					await provider.revertChanges()
					await provider.reset()
					return "The user denied this operation. The patch was not applied."
				}

				// Save the changes for this file after approval
				const fileResult = await this.saveFileChange(change, operationPath)
				if (fileResult) {
					// For move operations, we need to handle both old and new paths
					if (change.type === PatchActionType.UPDATE && change.movePath) {
						applyResults[change.movePath] = fileResult
						// Delete the old file after saving the new one
						await this.providerOps!.deleteFile(originalPath)
						applyResults[originalPath] = { deleted: true }
					} else {
						applyResults[originalPath] = fileResult
					}
				}

				// Reset provider state to ensure clean state for the next file operation
				await provider.reset()

				finalResponses.push(messagePath)
			}

			// Track all changed files once after all operations are complete
			for (const changedFilePath of changedFiles) {
				const change = commit.changes[changedFilePath]
				// For move operations, track the new path instead
				const pathToTrack = change.type === PatchActionType.UPDATE && change.movePath ? change.movePath : changedFilePath
				config.services.fileContextTracker.markFileAsEditedByCline(pathToTrack)
				await config.services.fileContextTracker.trackFileContext(pathToTrack, "cline_edited")

				// Invalidate file read cache for all changed files so re-reads get fresh content
				config.taskState.fileReadCache.delete(resolvePath(config.cwd, pathToTrack).toLowerCase())
				// Also invalidate old path for move operations
				if (change.type === PatchActionType.UPDATE && change.movePath) {
					config.taskState.fileReadCache.delete(resolvePath(config.cwd, changedFilePath).toLowerCase())
				}
			}

			this.config = undefined

			// Extract provider info for human edit telemetry
			const { providerId, modelId } = getModelInfo(config)

			// Build response with file contents and diagnostics
			const responseLines = ["Successfully applied patch to the following files:"]

			for (const [path, result] of Object.entries(applyResults)) {
				if (result.deleted) {
					config.taskState.didEditFile = true
					// Note: cache invalidation for deleted files is already handled in the changedFiles loop above
					responseLines.push(`\n${path}: [deleted]`)
				} else {
					// Format response similar to WriteToFileToolHandler
					if (result.userEdits) {
						// User made edits during approval
						responseLines.push(`\nThe user made edits to the file:\n${result.userEdits}\n`)
						await config.callbacks.say(
							"user_feedback_diff",
							JSON.stringify({
								tool: "editedExistingFile",
								path,
								diff: result.userEdits,
							}),
						)

						// Capture human edit telemetry: diff between agent's proposed content and user's pre-save edits
						// Use applyPatch to reconstruct pre-save content from userEdits, excluding auto-formatting noise
						const change = commit.changes[path] || Object.values(commit.changes).find((c) => c.movePath === path)
						const preSaveContent = result.userEdits ? applyPatch(change?.newContent || "", result.userEdits) : false
						captureAccepted({
							ulid: config.ulid,
							tool: this.name,
							source: "human",
							beforeContent: change?.newContent || "",
							afterContent: preSaveContent || result.finalContent || "",
							providerId,
							modelId,
						})
					}
					if (result.autoFormattingEdits) {
						responseLines.push(`\nAuto-formatting was applied to ${path}:\n${result.autoFormattingEdits}\n`)
					}
					if (result.finalContent) {
						responseLines.push(`\n<final_file_content path="${path}">`)
						responseLines.push(result.finalContent)
						responseLines.push(`</final_file_content>`)
					}
					if (result.newProblemsMessage) {
						responseLines.push(`\n\n${result.newProblemsMessage}`)
					}
					// .erb/.erh 结构体检：只警告，不阻断保存（对齐 write_to_file 的行为）
					if (isErbLikePath(path)) {
						const change = commit.changes[path] ?? Object.values(commit.changes).find((c) => c.movePath === path)
						const warning = formatErbStructureWarning(
							diffErbStructure(change?.oldContent ?? "", result.finalContent ?? change?.newContent ?? ""),
						)
						if (warning) {
							responseLines.push(`\n${warning}`)
						}
					}
				}
			}

			if (fuzz > 0) {
				responseLines.push(`\nNote: Patch applied with fuzz factor ${fuzz}`)
			}

			return responseLines.join("\n")
		} catch (error) {
			await provider.revertChanges()
			throw error
		} finally {
			await provider.reset()
		}
	}

	private preprocessLines(text: string): string[] {
		let lines = text.split("\n").map((line) => line.replace(/\r$/, ""))
		lines = this.stripBashWrapper(lines)

		const hasBegin = lines.length > 0 && lines[0].startsWith(PATCH_MARKERS.BEGIN)
		const hasEnd = lines.length > 0 && lines[lines.length - 1] === PATCH_MARKERS.END

		if (!hasBegin && !hasEnd) {
			return [PATCH_MARKERS.BEGIN, ...lines, PATCH_MARKERS.END]
		}
		if (hasBegin && hasEnd) {
			return lines
		}
		// Missing one of the sentinels: BEGIN or END PATCH
		throw new DiffError("Invalid patch text - incomplete sentinels. Try breaking it into smaller patches.")
	}

	private stripBashWrapper(lines: string[]): string[] {
		const result: string[] = []
		let insidePatch = false
		let foundBegin = false
		let foundContent = false

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]
			if (!insidePatch && BASH_WRAPPERS.some((wrapper) => line.startsWith(wrapper))) {
				continue
			}

			if (line.startsWith(PATCH_MARKERS.BEGIN)) {
				insidePatch = true
				foundBegin = true
				result.push(line)
				continue
			}

			if (line === PATCH_MARKERS.END) {
				insidePatch = false
				result.push(line)
				continue
			}

			const isPatchContent = this.isPatchLine(line)
			if (isPatchContent && i !== lines.length - 1) {
				foundContent = true
			}

			if (insidePatch || (!foundBegin && isPatchContent) || (line === "" && foundContent)) {
				result.push(line)
			}
		}

		while (result.length > 0 && result[result.length - 1] === "") {
			result.pop()
		}

		return !foundBegin && !foundContent ? lines : result
	}

	private isPatchLine(line: string): boolean {
		return (
			line.startsWith(PATCH_MARKERS.ADD) ||
			line.startsWith(PATCH_MARKERS.UPDATE) ||
			line.startsWith(PATCH_MARKERS.DELETE) ||
			line.startsWith(PATCH_MARKERS.MOVE) ||
			line.startsWith(PATCH_MARKERS.SECTION) ||
			line.startsWith("+") ||
			line.startsWith("-") ||
			line.startsWith(" ") ||
			line === "***"
		)
	}

	private extractFilesForOperations(text: string, markers: readonly string[]): string[] {
		const lines = this.stripBashWrapper(text.split("\n"))
		const files: string[] = []

		for (const line of lines) {
			for (const marker of markers) {
				if (line.startsWith(marker)) {
					const file = line.substring(marker.length).trim()
					if (text.trim().endsWith(file)) {
						// Ignore if the file path is at the very end of the text (likely incomplete)
						continue
					}
					files.push(file)
					break
				}
			}
		}

		return files
	}

	private extractAllFiles(text: string): string[] {
		return this.extractFilesForOperations(text, [PATCH_MARKERS.ADD, PATCH_MARKERS.UPDATE, PATCH_MARKERS.DELETE])
	}

	private async loadFiles(config: TaskConfig, filePaths: string[]): Promise<Record<string, string>> {
		const files: Record<string, string> = {}

		for (const filePath of filePaths) {
			const pathResult = resolveWorkspacePath(config, filePath, "ApplyPatchHandler.loadFiles")
			const absolutePath = typeof pathResult === "string" ? pathResult : pathResult.absolutePath
			const resolvedPath = typeof pathResult === "string" ? filePath : pathResult.resolvedPath

			const accessValidation = this.validator.checkClineIgnorePath(resolvedPath)
			if (!accessValidation.ok) {
				await config.callbacks.say("clineignore_error", resolvedPath)
				throw new DiffError(`Access denied: ${resolvedPath}`)
			}

			if (!(await fileExistsAtPath(absolutePath))) {
				throw new DiffError(`File not found: ${filePath}`)
			}
			// #152：原来 readFile(absolutePath, "utf8") 硬解——CP932 的 ERB 会被解成
			// mojibake，applyChunks 以它为基底生成 newContent 整文件写回，等于把整个
			// 文件污染掉。与 DiffViewProvider.open()（:67-72）同款：buffer → 编码探测
			// → 解码；iconv 不认识的编码兜底回 utf8（对齐 #167）。
			const fileBuffer = await readFile(absolutePath)
			const detectedEncoding = await detectEncoding(fileBuffer)
			const encoding = iconv.encodingExists(detectedEncoding) ? detectedEncoding : "utf8"
			const fileContent = iconv.decode(fileBuffer, encoding)
			const normalizedContent = fileContent.replace(/\r\n/g, "\n")
			files[filePath] = normalizedContent
		}

		return files
	}

	private async patchToCommit(patch: Patch, originalFiles: Record<string, string>): Promise<Commit> {
		const changes: Record<string, FileChange> = {}

		for (const [path, action] of Object.entries(patch.actions)) {
			const targetResolution = await this.pathResolver!.resolveAndValidate(path, "ApplyPatchHandler.previewPatch")
			if (!targetResolution) {
				// #157：原来 continue 静默跳过——ADD 到 clineignore 命中/不可解析的路径
				// 会被悄悄丢掉，最终回复仍是 Successfully applied patch，模型以为写成功
				// 了。与 loadFiles 的 Access denied、movePath 的 throw 对齐，loud fail。
				throw new DiffError(`Access denied or invalid path: ${path}`)
			}

			switch (action.type) {
				case PatchActionType.DELETE:
					changes[path] = { type: PatchActionType.DELETE, oldContent: originalFiles[path] }
					break
				case PatchActionType.ADD:
					if (!action.newFile) {
						throw new DiffError("ADD action without file content")
					}
					changes[path] = { type: PatchActionType.ADD, newContent: action.newFile }
					break
				case PatchActionType.UPDATE:
					// #140：`*** Move to:` 的目标此前不经过任何校验，直通 createFile——
					// clineignore 与路径合法性对真实写盘目标形同虚设。旧路径怎么验，它就怎么验。
					if (action.movePath) {
						const moveResolution = await this.pathResolver!.resolveAndValidate(
							action.movePath,
							"ApplyPatchHandler.patchToCommit",
						)
						if (!moveResolution) {
							throw new DiffError(`Invalid move target: ${action.movePath}`)
						}
					}
					// Extract starting line numbers from chunks (convert from 0-indexed to 1-indexed)
					const startLineNumbers = action.chunks.map((chunk) => chunk.origIndex + 1)
					changes[path] = {
						type: PatchActionType.UPDATE,
						oldContent: originalFiles[path],
						newContent: this.applyChunks(originalFiles[path]!, action.chunks, path),
						movePath: action.movePath,
						startLineNumbers,
					}
					break
			}
		}

		return { changes }
	}

	/**
	 * Applies patch chunks to the given content.
	 * @param content The original file content.
	 * @param chunks The patch chunks to apply.
	 * @param path The file path (for error messages).
	 * NOTE: Remove tryPreserveEscaping and related logic once we can confirm this is not an issue across providers.
	 * @param tryPreserveEscaping Whether to attempt preserving escaping style in cases where the provider has escaped the shared content during the API call.
	 * @returns The modified content after applying the chunks.
	 */
	private applyChunks(content: string, chunks: PatchChunk[], path: string, tryPreserveEscaping = false): string {
		if (chunks.length === 0) {
			return content
		}

		const lines = content.split("\n")
		const result: string[] = []
		let currentIndex = 0

		for (const chunk of chunks) {
			if (chunk.origIndex > lines.length) {
				throw new DiffError(`${path}: chunk.origIndex ${chunk.origIndex} > lines.length ${lines.length}`)
			}
			if (currentIndex > chunk.origIndex) {
				throw new DiffError(`${path}: currentIndex ${currentIndex} > chunk.origIndex ${chunk.origIndex}`)
			}

			// Copy lines before the chunk
			result.push(...lines.slice(currentIndex, chunk.origIndex))

			// Get the original lines being replaced to detect escaping style
			const originalLines = lines.slice(chunk.origIndex, chunk.origIndex + chunk.delLines.length)
			const originalText = originalLines.join("\n")

			// Add inserted lines, preserving escaping style from original
			const insertedLines = chunk.insLines.map((line) => {
				// Only preserve escaping if we have original text to compare against
				if (tryPreserveEscaping && originalText) {
					return preserveEscaping(originalText, line)
				}
				return line
			})
			result.push(...insertedLines)

			// Skip deleted lines
			currentIndex = chunk.origIndex + chunk.delLines.length
		}

		// Copy remaining lines
		result.push(...lines.slice(currentIndex))

		return result.join("\n")
	}

	/**
	 * Prepares a single file change (opens file and updates content) without saving.
	 * Call saveFileChange() after approval.
	 */
	private async prepareFileChange(change: FileChange, path: string): Promise<void> {
		const ops = this.providerOps!

		switch (change.type) {
			case PatchActionType.DELETE:
				await ops.deleteFile(path, false)
				break
			case PatchActionType.ADD:
				if (!change.newContent) {
					throw new DiffError(`Cannot create ${path} with no content`)
				}
				await ops.createFile(path, change.newContent, false)
				break
			case PatchActionType.UPDATE:
				if (!change.newContent) {
					throw new DiffError(`UPDATE change for ${path} has no new content`)
				}
				if (change.movePath) {
					// For move operations, prepare the new file (the old file will be handled separately)
					await ops.createFile(change.movePath, change.newContent, false)
				} else {
					await ops.modifyFile(path, change.newContent, false)
				}
				break
		}
	}

	/**
	 * Saves the changes for a single file after approval.
	 */
	private async saveFileChange(change: FileChange, path: string): Promise<FileOpsResult | undefined> {
		const ops = this.providerOps!

		switch (change.type) {
			case PatchActionType.DELETE:
				// For delete operations, actually delete the file now (after approval)
				await ops.deleteFile(path)
				return { deleted: true }
			case PatchActionType.ADD:
				if (!change.newContent) {
					throw new DiffError(`Cannot create ${path} with no content`)
				}
				return await ops.saveChanges()
			case PatchActionType.UPDATE:
				if (!change.newContent) {
					throw new DiffError(`UPDATE change for ${path} has no new content`)
				}
				// For move operations, we're saving the new file (the old file deletion is handled in the calling code)
				return await ops.saveChanges()
		}
	}

	private async generateChangeSummary(changes: Record<string, FileChange>): Promise<ClineSayTool[]> {
		const summaries = await Promise.all(
			Object.entries(changes).map(async ([file, change]) => {
				const operationIsLocatedInWorkspace = await isLocatedInWorkspace(file)
				switch (change.type) {
					case PatchActionType.ADD:
						return {
							tool: "newFileCreated",
							path: file,
							content: change.newContent,
							operationIsLocatedInWorkspace,
						} as ClineSayTool
					case PatchActionType.UPDATE:
						return {
							tool: change.movePath ? "newFileCreated" : "editedExistingFile",
							path: change.movePath || file,
							content: change.movePath ? change.oldContent : change.newContent,
							operationIsLocatedInWorkspace,
							startLineNumbers: change.startLineNumbers,
						} as ClineSayTool
					case PatchActionType.DELETE:
						return {
							tool: "fileDeleted",
							path: file,
							content: change.newContent,
							operationIsLocatedInWorkspace,
						} as ClineSayTool
				}
			}),
		)

		return summaries
	}

	private async handleApproval(
		config: TaskConfig,
		block: ToolUse,
		message: ClineSayTool,
		rawInput: string,
		change?: FileChange,
	): Promise<boolean> {
		const patch = { ...message, content: rawInput }
		const completeMessage = JSON.stringify(patch)
		const shouldAutoApprove = await config.callbacks.shouldAutoApproveToolWithPath(block.name, message.path)
		// 08 #289：AI 审批（与 WriteToFileToolHandler 同款）——未勾自动批准时送审；
		// 跨身份范围写入不送审（硬人工闸）。审查与转人工播报在每任务锁内、先于 ask。
		const aiVerdict = shouldAutoApprove
			? undefined
			: await withAiApprovalLock(config, async () => {
					const verdict = (await config.autoApprover.isWriteWithinScope(message.path))
						? await requestAiApproval(config, "tool", completeMessage)
						: undefined
					if (verdict === "deny" || verdict === "failed") {
						// #293：先摘半截卡再播报（本 handler 的审批卡型是 "tool"）
						await announceAiApprovalReferral(config, verdict, "tool")
					}
					return verdict
				})

		// Extract provider info for telemetry
		const { providerId, modelId } = getModelInfo(config)

		// Determine file-level operation counts from the change type
		const fileOps = change
			? {
					filesCreated: change.type === PatchActionType.ADD ? 1 : 0,
					filesDeleted: change.type === PatchActionType.DELETE ? 1 : 0,
					filesMoved: change.type === PatchActionType.UPDATE && change.movePath ? 1 : 0,
				}
			: { filesCreated: 0, filesDeleted: 0, filesMoved: 0 }

		if (shouldAutoApprove || aiVerdict === "allow") {
			await config.callbacks.removeLastPartialMessageIfExistsWithType("ask", "tool")
			await config.callbacks.say("tool", completeMessage, undefined, undefined, false)
			telemetryService.captureToolUsage(
				config.ulid,
				this.name,
				modelId,
				providerId,
				true,
				true,
				undefined,
				block.isNativeToolCall,
			)
			captureAccepted({
				ulid: config.ulid,
				tool: this.name,
				source: "agent",
				beforeContent: change?.oldContent || "",
				afterContent: change?.newContent || "",
				providerId,
				modelId,
				...fileOps,
			})
			return true
		}

		showNotificationForApproval(
			`era harness 请求修改文件「${message.path}」`,
			config.autoApprovalSettings.enableNotifications,
		)

		await config.callbacks.removeLastPartialMessageIfExistsWithType("say", "tool")
		const { response, text, images, files } = await config.callbacks.ask("tool", completeMessage, false)

		if (text || images?.length || files?.length) {
			const fileContent = files?.length ? await processFilesIntoText(files) : ""
			ToolResultUtils.pushAdditionalToolFeedback(config.taskState.userMessageContent, text, images, fileContent)
			await config.callbacks.say("user_feedback", text, images, files)
		}

		const approved = response === "yesButtonClicked"
		config.taskState.didRejectTool = !approved
		telemetryService.captureToolUsage(
			config.ulid,
			this.name,
			modelId,
			providerId,
			false,
			approved,
			undefined,
			block.isNativeToolCall,
		)

		if (approved) {
			captureAccepted({
				ulid: config.ulid,
				tool: this.name,
				source: "agent",
				beforeContent: change?.oldContent || "",
				afterContent: change?.newContent || "",
				providerId,
				modelId,
				...fileOps,
			})
		} else {
			captureRejected({
				ulid: config.ulid,
				tool: this.name,
				source: "agent",
				beforeContent: change?.oldContent || "",
				afterContent: change?.newContent || "",
				providerId,
				modelId,
				...fileOps,
			})
		}

		return approved
	}
}

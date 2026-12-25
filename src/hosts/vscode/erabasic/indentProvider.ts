import * as vscode from "vscode"
import { type ErbIndentOptions, formatErbIndent } from "@/core/era/erb-indent"
import { Logger } from "@/shared/services/Logger"

/**
 * ERB / ERH 缩进格式化接线（VS Code 侧薄壳；纯算法在 `@/core/era/erb-indent`）。
 *
 * 缩进规则模型改编自 CC0-1.0 授权的 `lunany188/vscode-eraIndent` 并做了本地化修正（详见引擎文件头）。
 * 只调整前导空白，不改动关键字大小写与语句内容，所有编辑都是一次可 Ctrl+Z 撤销的普通文本编辑。
 */

const OWNER_SECTION = "eraHarness.erabasic"
const INDENT_COMMENT_KEY = "indentCommentRow"

function readIndentOptions(document: vscode.TextDocument, formatting?: vscode.FormattingOptions): ErbIndentOptions {
	const config = vscode.workspace.getConfiguration(OWNER_SECTION, document.uri)
	const insertSpaces = formatting?.insertSpaces ?? config.get<boolean>("insertSpaces", true)
	const tabSize = formatting?.tabSize ?? config.get<number>("tabSize", 4)
	return {
		insertSpaces,
		tabSize: Number.isFinite(tabSize) && tabSize > 0 ? tabSize : 4,
		indentCommentRow: config.get<boolean>(INDENT_COMMENT_KEY, false),
	}
}

class ErbIndentFormattingProvider implements vscode.DocumentFormattingEditProvider, vscode.DocumentRangeFormattingEditProvider {
	public provideDocumentFormattingEdits(document: vscode.TextDocument, options: vscode.FormattingOptions): vscode.TextEdit[] {
		const result = formatErbIndent(document.getText(), readIndentOptions(document, options))
		if (!result.changed) {
			return []
		}
		const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length))
		return [vscode.TextEdit.replace(fullRange, result.text)]
	}

	public provideDocumentRangeFormattingEdits(
		document: vscode.TextDocument,
		range: vscode.Range,
		options: vscode.FormattingOptions,
	): vscode.TextEdit[] {
		const startLine = range.start.line
		const endLine = range.end.character === 0 && range.end.line > startLine ? range.end.line - 1 : range.end.line
		// 逐行替换行内容（不含换行符），完整保留原文件 CRLF / LF 风格
		const result = formatErbIndent(document.getText(), readIndentOptions(document, options), {
			startLine,
			endLine: endLine + 1,
		})
		const formattedLines = result.text.split(/\r?\n/)
		const edits: vscode.TextEdit[] = []
		for (let i = startLine; i <= endLine && i < document.lineCount; i++) {
			const original = document.lineAt(i).text
			const next = formattedLines[i]
			if (next !== undefined && next !== original) {
				edits.push(vscode.TextEdit.replace(document.lineAt(i).range, next))
			}
		}
		return edits
	}
}

export function registerErbIndentFeatures(context: vscode.ExtensionContext, selector: vscode.DocumentSelector): void {
	const provider = new ErbIndentFormattingProvider()
	context.subscriptions.push(
		vscode.languages.registerDocumentFormattingEditProvider(selector, provider),
		vscode.languages.registerDocumentRangeFormattingEditProvider(selector, provider),
		vscode.commands.registerCommand("eraHarness.erabasic.formatIndent", async () => {
			const editor = vscode.window.activeTextEditor
			if (!editor || editor.document.languageId !== "era-erb") {
				vscode.window.showInformationMessage("请先在编辑器中打开一个 EraBasic 脚本（.erb / .erh）再整理缩进。")
				return
			}
			const document = editor.document
			// 命令入口没有 VS Code 传来的 FormattingOptions：沿用当前编辑器自己的缩进设置，
			// 否则会无视用户的「插入空格 / Tab 宽度」配置，固定按 4 空格重排。
			const editorTabSize = editor.options.tabSize
			const editorInsertSpaces = editor.options.insertSpaces
			const insertSpaces = typeof editorInsertSpaces === "boolean" ? editorInsertSpaces : editorInsertSpaces !== "false"
			const result = formatErbIndent(
				document.getText(),
				readIndentOptions(document, {
					insertSpaces,
					tabSize: typeof editorTabSize === "number" ? editorTabSize : Number(editorTabSize) || 4,
				}),
			)
			if (result.changed) {
				const edit = new vscode.WorkspaceEdit()
				const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length))
				edit.replace(document.uri, fullRange, result.text)
				const ok = await vscode.workspace.applyEdit(edit)
				if (!ok) {
					vscode.window.showErrorMessage("整理缩进未能写入编辑器（文件可能处于只读或预览状态）。")
					return
				}
			}
			if (result.warnings.length > 0) {
				const first = result.warnings[0]
				Logger.warn(
					`[erb-indent] ${document.fileName} 缩进提示 ${result.warnings.length} 条：首条第 ${first.line} 行 ${first.message}`,
				)
				vscode.window.showWarningMessage(
					`已检查缩进${result.changed ? "并更新" : "（无需改动）"}；发现 ${result.warnings.length} 处配对提示（第 ${first.line} 行：${first.message}），未改动语句内容。`,
				)
			} else {
				vscode.window.showInformationMessage(
					result.changed
						? "已整理当前脚本缩进（仅调整前导空白，可 Ctrl+Z 撤销）。"
						: "当前脚本缩进已符合规范，无需修改。",
				)
			}
		}),
	)
}

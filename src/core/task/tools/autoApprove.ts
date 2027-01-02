import { isWriteAllowedByScope } from "@core/identity/scope"
import { resolveWorkspacePath } from "@core/workspace"
import { isMultiRootEnabled } from "@core/workspace/multi-root-utils"
import { ClineDefaultTool } from "@shared/tools"
import path from "path"
import { StateManager } from "@/core/storage/StateManager"
import { HostProvider } from "@/hosts/host-provider"
import { getCwd, getDesktopDir, isLocatedInPath, isLocatedInWorkspace } from "@/utils/path"

/** 会落盘的工具，只有这些受身份范围约束 */
const EDIT_TOOLS: ClineDefaultTool[] = [ClineDefaultTool.FILE_NEW, ClineDefaultTool.FILE_EDIT, ClineDefaultTool.APPLY_PATCH]

/**
 * 只读的 era 原生工具：语义等同 read_file，归入「读取项目文件 / 读取所有文件」。
 *
 * ⚠️ 这五个工具都调 `shouldAutoApproveToolWithPath`，但下面那个 switch 没有它们的 case 时
 * 会落到 `return false`——于是**永远弹人工确认**，用户在界面上勾得再满也没用。
 * 新增原生工具时必须同步往这里加（或给 switch 补 case）。
 */
const ERA_READ_ONLY_TOOLS: ClineDefaultTool[] = [
	ClineDefaultTool.ERA_KNOWLEDGE,
	ClineDefaultTool.ERA_REFERENCE,
	ClineDefaultTool.ERA_SYMBOLS,
	ClineDefaultTool.SETTING_HELP,
	ClineDefaultTool.LOG_DIAGNOSE,
]

export class AutoApprove {
	private stateManager: StateManager
	// Cache for workspace paths - populated on first access and reused for the task lifetime
	// NOTE: This assumes that the task has a fixed set of workspace roots(which is currently true).
	private workspacePathsCache: { paths: string[] } | null = null
	private isMultiRootScenarioCache: boolean | null = null

	constructor(stateManager: StateManager) {
		this.stateManager = stateManager
	}

	/**
	 * Get workspace information with caching to avoid repeated API calls
	 * Cache is task-scoped since each task gets a new AutoApprove instance
	 */
	private async getWorkspaceInfo(): Promise<{
		workspacePaths: { paths: string[] }
		isMultiRootScenario: boolean
	}> {
		// Check if we already have cached values
		if (this.workspacePathsCache === null || this.isMultiRootScenarioCache === null) {
			// First time - fetch and cache for the lifetime of this task
			this.workspacePathsCache = await HostProvider.workspace.getWorkspacePaths({})
			this.isMultiRootScenarioCache = isMultiRootEnabled(this.stateManager) && this.workspacePathsCache.paths.length > 1
		}

		return {
			workspacePaths: this.workspacePathsCache,
			isMultiRootScenario: this.isMultiRootScenarioCache,
		}
	}

	// Check if the tool should be auto-approved based on the settings
	// Returns bool for most tools, and tuple for tools with nested settings
	shouldAutoApproveTool(toolName: ClineDefaultTool): boolean | [boolean, boolean] {
		// run_game / era_verify / era_drive 会拉起引擎进程、并让引擎重写游戏目录里的自身产物
		// （懒加载索引、全局存档、Analysis.log），属不可逆副作用：yolo / 权限全开也不放行，
		// 必须当面确认（#111）。放在 yoloModeToggled 判断之前——那个分支会无条件 return true。
		if (
			toolName === ClineDefaultTool.RUN_GAME ||
			toolName === ClineDefaultTool.ERA_VERIFY ||
			toolName === ClineDefaultTool.ERA_DRIVE
		) {
			return false
		}

		// 全局记忆可逆（可逐条删除/一键清空）、写入在聊天里留 info 行，不打断对话
		if (toolName === ClineDefaultTool.GLOBAL_MEMORY) {
			return [true, true]
		}

		const isEraReadOnly = ERA_READ_ONLY_TOOLS.includes(toolName)
		if (this.stateManager.getGlobalSettingsKey("yoloModeToggled")) {
			if (isEraReadOnly) {
				return [true, true]
			}
			switch (toolName) {
				case ClineDefaultTool.FILE_READ:
				case ClineDefaultTool.LIST_FILES:
				case ClineDefaultTool.LIST_CODE_DEF:
				case ClineDefaultTool.SEARCH:
				case ClineDefaultTool.NEW_RULE:
				case ClineDefaultTool.FILE_NEW:
				case ClineDefaultTool.FILE_EDIT:
				case ClineDefaultTool.APPLY_PATCH:
				case ClineDefaultTool.BASH:
				case ClineDefaultTool.USE_SUBAGENTS:
					return [true, true]

				case ClineDefaultTool.WEB_FETCH:
				case ClineDefaultTool.WEB_SEARCH:
				case ClineDefaultTool.MCP_ACCESS:
				case ClineDefaultTool.MCP_USE:
					return true
			}
		}

		if (this.stateManager.getGlobalSettingsKey("autoApproveAllToggled")) {
			if (isEraReadOnly) {
				return [true, true]
			}
			switch (toolName) {
				case ClineDefaultTool.FILE_READ:
				case ClineDefaultTool.LIST_FILES:
				case ClineDefaultTool.LIST_CODE_DEF:
				case ClineDefaultTool.SEARCH:
				case ClineDefaultTool.NEW_RULE:
				case ClineDefaultTool.FILE_NEW:
				case ClineDefaultTool.FILE_EDIT:
				case ClineDefaultTool.APPLY_PATCH:
				case ClineDefaultTool.BASH:
				case ClineDefaultTool.USE_SUBAGENTS:
					return [true, true]
				case ClineDefaultTool.WEB_FETCH:
				case ClineDefaultTool.WEB_SEARCH:
				case ClineDefaultTool.MCP_ACCESS:
				case ClineDefaultTool.MCP_USE:
					return true
			}
		}

		const autoApprovalSettings = this.stateManager.getGlobalSettingsKey("autoApprovalSettings")

		if (isEraReadOnly) {
			return [autoApprovalSettings.actions.readFiles, autoApprovalSettings.actions.readFilesExternally ?? false]
		}

		switch (toolName) {
			case ClineDefaultTool.FILE_READ:
			case ClineDefaultTool.LIST_FILES:
			case ClineDefaultTool.LIST_CODE_DEF:
			case ClineDefaultTool.SEARCH:
			case ClineDefaultTool.USE_SUBAGENTS:
				return [autoApprovalSettings.actions.readFiles, autoApprovalSettings.actions.readFilesExternally ?? false]
			case ClineDefaultTool.NEW_RULE:
			case ClineDefaultTool.FILE_NEW:
			case ClineDefaultTool.FILE_EDIT:
			case ClineDefaultTool.APPLY_PATCH:
				return [autoApprovalSettings.actions.editFiles, autoApprovalSettings.actions.editFilesExternally ?? false]
			case ClineDefaultTool.BASH:
				return [
					autoApprovalSettings.actions.executeSafeCommands ?? false,
					autoApprovalSettings.actions.executeAllCommands ?? false,
				]
			case ClineDefaultTool.WEB_FETCH:
			case ClineDefaultTool.WEB_SEARCH:
				return autoApprovalSettings.actions.useBrowser
			case ClineDefaultTool.MCP_ACCESS:
			case ClineDefaultTool.MCP_USE:
				return autoApprovalSettings.actions.useMcp
		}
		return false
	}

	// Check if the tool should be auto-approved based on the settings
	// and the path of the action. Returns true if the tool should be auto-approved
	// based on the user's settings and the path of the action.
	async shouldAutoApproveToolWithPath(
		blockname: ClineDefaultTool,
		autoApproveActionpath: string | undefined,
	): Promise<boolean> {
		// #122：run_game / era_verify / era_drive 的唯一审批消费点走的是本函数（Handler → WithPath），
		// 而本函数自己的 yolo / autoApproveAll 早退在下面内部闸（shouldAutoApproveTool）之前，
		// 光靠那道闸拦不住 yolo——这里必须再闸一次，两个函数都要挡。
		if (
			blockname === ClineDefaultTool.RUN_GAME ||
			blockname === ClineDefaultTool.ERA_VERIFY ||
			blockname === ClineDefaultTool.ERA_DRIVE
		) {
			return false
		}

		// 身份范围优先于 YOLO / 权限全开：跨范围的文件修改一律走人工确认
		if (autoApproveActionpath && EDIT_TOOLS.includes(blockname)) {
			const cwd = await getCwd(getDesktopDir())
			const absPath = path.isAbsolute(autoApproveActionpath)
				? autoApproveActionpath
				: path.resolve(cwd, autoApproveActionpath)
			if (!isWriteAllowedByScope(absPath, cwd)) {
				return false
			}
			// era harness「按身份自动同意」：开启后，落在当前身份可写范围内的修改直接放行
			if (this.stateManager.getGlobalSettingsKey("autoApprovalSettings").actions.autoApproveByIdentity) {
				return true
			}
		}

		if (this.stateManager.getGlobalSettingsKey("yoloModeToggled")) {
			return true
		}
		if (this.stateManager.getGlobalSettingsKey("autoApproveAllToggled")) {
			return true
		}

		let isLocalRead = false
		if (autoApproveActionpath) {
			// Use cached workspace info instead of fetching every time
			const { isMultiRootScenario } = await this.getWorkspaceInfo()

			if (isMultiRootScenario) {
				// Multi-root: check if file is in ANY workspace
				isLocalRead = await isLocatedInWorkspace(autoApproveActionpath)
			} else {
				// Single-root: use existing logic
				const cwd = await getCwd(getDesktopDir())
				// When called with a string cwd, resolveWorkspacePath returns a string
				const absolutePath = resolveWorkspacePath(
					cwd,
					autoApproveActionpath,
					"AutoApprove.shouldAutoApproveToolWithPath",
				) as string
				isLocalRead = isLocatedInPath(cwd, absolutePath)
			}
		} else {
			// If we do not get a path for some reason, default to a (safer) false return
			isLocalRead = false
		}

		// Get auto-approve settings for local and external edits
		const autoApproveResult = this.shouldAutoApproveTool(blockname)
		const [autoApproveLocal, autoApproveExternal] = Array.isArray(autoApproveResult)
			? autoApproveResult
			: [autoApproveResult, false]

		if ((isLocalRead && autoApproveLocal) || (!isLocalRead && autoApproveLocal && autoApproveExternal)) {
			return true
		}
		return false
	}

	/**
	 * 08 #289（AI 审批前置判定，追加方法）：写入路径是否落在当前身份可写范围。
	 *
	 * 跨身份范围的写入是硬人工闸（shouldAutoApproveToolWithPath 已先行拦截）——AI 审批
	 * 同样不得触碰：写 handler 在送审前用本判定兜底，范围外一律直接人工，不送审。
	 * 复用 isWriteAllowedByScope 单一判据，不另写路径解析规则。
	 */
	async isWriteWithinScope(autoApproveActionpath: string | undefined): Promise<boolean> {
		if (!autoApproveActionpath) {
			return false
		}
		const cwd = await getCwd(getDesktopDir())
		const absPath = path.isAbsolute(autoApproveActionpath) ? autoApproveActionpath : path.resolve(cwd, autoApproveActionpath)
		return isWriteAllowedByScope(absPath, cwd)
	}
}

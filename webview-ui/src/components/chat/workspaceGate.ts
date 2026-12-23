/**
 * 工作区门控的小工具（webview 侧多处共用）。
 *
 * era harness 只在用户打开的文件夹里读写：没有工作区时既不该读游戏目录，
 * 也不该把消息发出去（宿主侧 initTask 的 cwd 会是空串）。
 */
export interface WorkspaceRootLike {
	path?: string
	name?: string
}

export function hasOpenWorkspace(roots: readonly WorkspaceRootLike[] | null | undefined): boolean {
	return Array.isArray(roots) && roots.some((root) => Boolean(root?.path))
}

export function workspaceRootLabel(root: WorkspaceRootLike): string {
	const name = root.name?.trim()
	if (name) {
		return name
	}
	const path = root.path ?? ""
	const parts = path.split(/[\\/]/).filter(Boolean)
	return parts[parts.length - 1] ?? path
}

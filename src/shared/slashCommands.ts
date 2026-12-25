export interface SlashCommand {
	name: string
	description?: string
	section?: "default" | "custom" | "mcp"
	cliCompatible?: boolean
}

export const BASE_SLASH_COMMANDS: SlashCommand[] = [
	{
		name: "newtask",
		description: "携带当前对话上下文开启新任务",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "deep-planning",
		description: "在动手写代码前先制定完整的实施计划",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "smol",
		description: "压缩当前上下文窗口",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "newrule",
		description: "根据当前对话创建一条新的规则（.clinerules）",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "reportbug",
		description: "向 era harness GitHub 仓库提交问题反馈",
		section: "default",
		cliCompatible: true,
	},
]

// VS Code-only slash commands
export const VSCODE_ONLY_COMMANDS: SlashCommand[] = [
	{
		name: "explain-changes",
		description: "解释两个 Git 引用之间的代码改动（PR、提交、分支等）",
		section: "default",
	},
]

// CLI-only slash commands (handled locally, not sent to backend)
export const CLI_ONLY_COMMANDS: SlashCommand[] = [
	{
		name: "help",
		description: "查看命令行用法说明",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "settings",
		description: "修改服务商、自动批准与功能设置",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "models",
		description: "切换当前模式使用的模型",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "history",
		description: "浏览并搜索历史任务",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "clear",
		description: "清空当前任务并重新开始",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "exit",
		description: "退出（等同于 Ctrl+C）",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "q",
		description: "退出（等同于 Ctrl+C）",
		section: "default",
		cliCompatible: true,
	},
	{
		name: "skills",
		description: "查看并管理已安装的技能",
		section: "default",
		cliCompatible: true,
	},
]

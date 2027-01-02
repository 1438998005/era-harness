/**
 * MCP initialize 响应里的 `instructions` 字段：server 侧自带给宿主 agent 的使用说明，
 * 让任意 MCP 宿主（Claude Code / Codex / 本插件…）开箱即会选工具（报告 44 §2.1 B7）。
 * 英文书写（宿主 agent 的通用语），一句话每工具；新增工具时同步这里。
 * 独立成模块：server.ts 顶层会 connect stdio，测试不能直接 import 它。
 */
export const MCP_SERVER_INSTRUCTIONS = `era harness core-library MCP server (read-only tools about an era game project): parse_emuera_log parses an Emuera engine log file into structured diagnostics (severity/file/line/message, fatal blocks); profile_project extracts a project profile (root, ERB/CSV layout, engine candidates) from a game directory; read_erb_file reads ERB/ERH/CSV/text files with encoding detection (UTF-8/16/32 BOM, CP932 fallback) and a size cap; lookup_reference and search_reference query the built-in Emuera instruction manual (online-first with local snapshot fallback); lookup_knowledge and search_knowledge query the built-in era-discipline knowledge entries; setting_help explains emuera.config settings keys. Every tool is read-only; optionally set ERA_HARNESS_MCP_ROOTS to restrict readable paths, and ERA_HARNESS_REFERENCE_ONLINE=off to stay fully offline.`;

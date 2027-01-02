import { ModelFamily } from "@/shared/prompts"
import { ClineDefaultTool } from "@/shared/tools"
import { isZhCN } from "../i18n/getLocaleText"
import type { ClineToolSpec } from "../spec"
import type { SystemPromptContext } from "../types"
import { TASK_PROGRESS_PARAMETER } from "../types"

const id = ClineDefaultTool.ERA_DRIVE

const DESCRIPTION_EN =
	"Drive a running Emuera engine across calls via its built-in --CliDebug protocol (engine 15.0.0+) to test gameplay or reproduce flow bugs: action=start launches a persistent driver session; action=act sends one input (key/input/click) and automatically re-reads the live state afterwards (reports moved/settled, retries once only when both state and screen text are unchanged); action=sync reads the current state/screen/buttons without pressing anything (no turn consumed); action=act op=log reads only the newly appended console log; action=stop quits the session. Sessions are owned by the current task and persist across tool calls. Inputs advance the story and may write save files (sav/), and the engine is mutually exclusive with run_game/era_verify. User approval is required for every call. For unattended error checks prefer era_verify instead."

const DESCRIPTION_ZH_CN =
	"通过 Emuera 引擎自带的 --CliDebug 协议（引擎 15.0.0+）跨调用驱动一个引擎，用来实测 gameplay 或复现流程 bug：action=start 启动并保持驱动会话；action=act 发送一次输入（key/input/click）并在动作后自动实时读 state 复核（报告 moved/settled；只有状态与画面文本都没变才自动重试一次）；action=sync 只读当前 state/screen/buttons（不按键、不消耗回合）；action=act op=log 只增量读新增的控制台日志；action=stop 结束会话。会话按当前任务归属、跨调用保活；输入会推进剧情并可能写存档（sav/），同一引擎与 run_game/era_verify 互斥。每次调用都需要用户当面确认。只想无人值守查报错请优先用 era_verify。"

const INSTRUCTION_ACTION_EN =
	"One of: start, act, sync, stop, status (default status). start launches a session; act sends one input or reads incremental log; sync reads state/screen/buttons; stop quits the session; status lists this task's sessions."
const INSTRUCTION_ACTION_ZH_CN =
	"取值：start、act、sync、stop、status（默认 status）。start 启动会话；act 发送一次输入或读增量日志；sync 只读 state/screen/buttons；stop 结束会话；status 列出本任务的会话。"

const INSTRUCTION_OP_EN = "act only. One of: key (default), input, click, log. sync takes no op."
const INSTRUCTION_OP_ZH_CN = "仅 act 使用：key（默认）、input、click、log；sync 不需要 op。"

const INSTRUCTION_SESSION_EN =
	"Optional driver session id from action=start/status. Omit to use the newest live session of the current task."
const INSTRUCTION_SESSION_ZH_CN = "可选：驱动会话 ID（来自 start/status）。省略则用当前任务最新的存活会话。"

const INSTRUCTION_EXE_EN =
	"start only. Optional engine file name or path fragment (e.g. Emuera_skiaV21_x64.exe or V21). Omit to use the newest version. Must be engine 15.0.0+."
const INSTRUCTION_EXE_ZH_CN =
	"仅 start：可选的引擎文件名或路径片段（如 Emuera_skiaV21_x64.exe 或 V21）。省略则用最新版本。引擎必须 15.0.0+。"

const INSTRUCTION_KEY_EN = "act op=key: key to press, default enter (engine also accepts skip)."
const INSTRUCTION_KEY_ZH_CN = "act op=key：要按的键，默认 enter（引擎还接受 skip）。"

const INSTRUCTION_TEXT_EN = "act op=input: the text to type into the input prompt (e.g. 1 or a). Required for op=input."
const INSTRUCTION_TEXT_ZH_CN = "act op=input：输入框里要输入的文本（如 1 或 a）。op=input 时必填。"

const INSTRUCTION_INDEX_EN =
	"act op=click: index of the button to click, taken from the buttons list returned by action=sync. Required for op=click."
const INSTRUCTION_INDEX_ZH_CN = "act op=click：要点击的按钮 index，取自 action=sync 返回的 buttons 列表。op=click 时必填。"

const INSTRUCTION_LINES_EN =
	"act op=log: how many tail lines of the console buffer to fetch (default 500); only newly appended text is returned."
const INSTRUCTION_LINES_ZH_CN = "act op=log：取控制台缓冲尾部多少行（默认 500）；只返回上次之后新增的内容。"

const INSTRUCTION_PASS_WAITS_EN =
	"act only (key/input/click). true = after the action, plain WAITs (no input type, no buttons) are passed automatically with Enter, up to 20, each reported in waits_passed. Default false = return after one action, even at a WAIT. Either way the act result ends with a status block (waiting for + buttons)."
const INSTRUCTION_PASS_WAITS_ZH_CN =
	"仅 act（key/input/click）。true = 动作后自动把「纯 WAIT」（无输入类型、无按钮）按 Enter 连过（至多 20 个，计入 waits_passed）。默认 false = 一个动作就返回，哪怕停在 WAIT。无论开关，act 结果末尾都附带状态块（waiting for + buttons）。"

const INSTRUCTION_TIMEOUT_EN =
	"Seconds to wait for the next input-wait signal after an action (3-120, default 15). On timeout the live state is returned with settled=false - do not treat it as a settled turn; sync again first."
const INSTRUCTION_TIMEOUT_ZH_CN =
	"动作后等待下一个输入等待信号的秒数（3-120，默认 15）。超时返回实时读并标 settled=false——不要当成稳定回合，先 sync 再读一次。"

const generic: ClineToolSpec = {
	variant: ModelFamily.GENERIC,
	id,
	name: "era_drive",
	description: (context: SystemPromptContext) => (isZhCN(context.locale) ? DESCRIPTION_ZH_CN : DESCRIPTION_EN),
	parameters: [
		{
			name: "action",
			required: true,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_ACTION_ZH_CN : INSTRUCTION_ACTION_EN,
			usage: "start",
		},
		{
			name: "op",
			required: false,
			instruction: (context: SystemPromptContext) => (isZhCN(context.locale) ? INSTRUCTION_OP_ZH_CN : INSTRUCTION_OP_EN),
			usage: "key",
		},
		{
			name: "session",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_SESSION_ZH_CN : INSTRUCTION_SESSION_EN,
			usage: "d1",
		},
		{
			name: "exe",
			required: false,
			instruction: (context: SystemPromptContext) => (isZhCN(context.locale) ? INSTRUCTION_EXE_ZH_CN : INSTRUCTION_EXE_EN),
			usage: "Emuera_skiaV21_x64.exe",
		},
		{
			name: "key",
			required: false,
			instruction: (context: SystemPromptContext) => (isZhCN(context.locale) ? INSTRUCTION_KEY_ZH_CN : INSTRUCTION_KEY_EN),
			usage: "enter",
		},
		{
			name: "text",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_TEXT_ZH_CN : INSTRUCTION_TEXT_EN,
			usage: "1",
		},
		{
			name: "index",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_INDEX_ZH_CN : INSTRUCTION_INDEX_EN,
			usage: "0",
		},
		{
			name: "lines",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_LINES_ZH_CN : INSTRUCTION_LINES_EN,
			usage: "500",
		},
		{
			name: "pass_waits",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_PASS_WAITS_ZH_CN : INSTRUCTION_PASS_WAITS_EN,
			usage: "true",
		},
		{
			name: "timeout_seconds",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_TIMEOUT_ZH_CN : INSTRUCTION_TIMEOUT_EN,
			usage: "15",
		},
		TASK_PROGRESS_PARAMETER,
	],
}

export const era_drive_variants = [generic]

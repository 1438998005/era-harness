import { ModelFamily } from "@/shared/prompts"
import { ClineDefaultTool } from "@/shared/tools"
import { isZhCN } from "../i18n/getLocaleText"
import type { ClineToolSpec } from "../spec"
import type { SystemPromptContext } from "../types"
import { TASK_PROGRESS_PARAMETER } from "../types"

const id = ClineDefaultTool.ERA_VERIFY

const DESCRIPTION_EN =
	"Autonomously verify an era game for errors by driving the Emuera engine's built-in --CliDebug protocol (engine 15.0.0+): the engine runs unattended, you receive its console output and warnings, then the engine closes itself. Four modes. mode=parse: force-compile the ERB tree and collect ALL warnings (Lv1/Lv2 unfiltered) from the full console dump plus the engine output stream; with the baseline enabled (default) it reports only warnings that are NEW or GONE compared to the recorded baseline - use after editing ERB/CSV to catch syntax and load-time errors you just introduced. mode=boot: fully launch to the title screen, pull the console buffer via the log command (errors scrolled away by the intro art are still in the buffer), then do a final live state re-check (reports the current state plus whether it moved), then quit cleanly - use when in-game errors or missing-log situations need checking. mode=smoke: boot to input wait, press the first button if any, otherwise send key Enter / input 1 / input a by inputType, then re-read state/screen/log. mode=fuzz: boot then send N random click/input/key steps (seeded by seed) and re-check state after every step. In smoke/fuzz plain WAITs (no input type, no buttons) are passed automatically with Enter and counted as waits_passed; the report carries an answers list - attach seed (fuzz) plus the answers list to a bug report to replay the same path on the same engine/game version. smoke/fuzz advance the story and may write saves - they require allow_progress=true. The engine window appears briefly and the engine rewrites its own files (Analysis.log, lazyloading index, save artifacts); user approval is always required. Note: isolated bare-identifier warnings are usually false positives; the huge legacy pools (percent-expression, CASE-type) are pre-existing - what matters is the baseline diff."

const DESCRIPTION_ZH_CN =
	"通过 Emuera 引擎自带的 --CliDebug 协议（引擎 15.0.0+）自主验证游戏报错：引擎无人值守运行，收它的控制台输出与警告，然后自动关闭。四种模式。mode=parse：强制编译 ERB 树并全量收集警告（Lv1/Lv2 不过滤），诊断来自完整控制台转储与引擎输出流；基线（默认开启）下只报「相对上次记录新增/消失」的警告——改完 ERB/CSV 后用它抓你刚引入的语法与加载期错误。mode=boot：完整启动到标题画面，用 log 命令取控制台缓冲（被开头字符画刷掉的报错也在缓冲里），随后做一次实时 state 终态复核（报告此刻状态 + 是否已移动），再干净退出——需要确认启动后行为或没有日志文件时用它。mode=smoke：跑到输入等待后，有按钮点第一个，否则按 inputType 发 key Enter / input 1 / input a，再读 state/screen/log。mode=fuzz：启动后按 seed 随机点击/输入/按键 N 步，每步都做实时 state 复核。smoke/fuzz 会自动把「纯 WAIT」（无输入类型、无按钮）按 Enter 连过并计入 waits_passed；报告附答案序列（answers）——BUG 报告把 seed（fuzz）与答案序列一起附上，同引擎同游戏版本按序重发即可复现同一路径。smoke/fuzz 会推进剧情并可能写存档，必须传 allow_progress=true。引擎窗口会短暂出现，引擎会重写自己的文件（Analysis.log、懒加载索引、存档产物）；必须用户当面确认。注意：孤立的裸标识符警告多为伪阳性；%%表达式与 CASE 类型两类是存量积压，通常不是本次改动引入——要看的是基线对比的新增项。"

const INSTRUCTION_MODE_EN =
	"parse (default) force-compiles ERB and reports warnings; boot launches to the title screen and captures console errors (with a final live state re-check); smoke presses one button/input after boot; fuzz sends N seeded random inputs (smoke/fuzz require allow_progress=true and may advance the story and write saves)."
const INSTRUCTION_MODE_ZH_CN =
	"parse（默认）强制编译 ERB 并收集警告；boot 启动到标题画面抓控制台报错（终态做实时 state 复核）；smoke 启动后点一次按钮/输入一步；fuzz 按 seed 随机输入 N 步（smoke/fuzz 必须 allow_progress=true，会推进剧情并可能写 sav）。"

const INSTRUCTION_TARGET_EN =
	"parse mode only: an .ERB file or a directory (recursively compiled). Omit to use the detected ERB directory of the project."
const INSTRUCTION_TARGET_ZH_CN = "仅 parse 模式：.ERB 文件或目录（递归编译）。省略则用探测到的工程 ERB 目录。"

const INSTRUCTION_EXE_EN =
	"Optional engine file name or path fragment (e.g. Emuera_skiaV21_x64.exe or V21). Omit to use the newest version. Must be engine 15.0.0+."
const INSTRUCTION_EXE_ZH_CN =
	"可选的引擎文件名或路径片段（如 Emuera_skiaV21_x64.exe 或 V21）。省略则用最新版本。引擎必须 15.0.0+。"

const INSTRUCTION_TIMEOUT_EN =
	"Seconds to allow before force-closing the engine: parse 5-900 (default 300; whole-tree parsing of large games takes minutes), boot 5-300 (default 90), smoke/fuzz 5-600 (default 180)."
const INSTRUCTION_TIMEOUT_ZH_CN =
	"强杀引擎前允许的秒数：parse 5-900（默认 300；大工程整树解析要几分钟），boot 5-300（默认 90），smoke/fuzz 5-600（默认 180）。"

const INSTRUCTION_BASELINE_EN =
	"parse mode only. auto (default): first run records the current warnings as a baseline, later runs compare against it and report only new/removed warnings; record: force re-capture the baseline (use after updating the game or switching parse targets); off: compare nothing and show the full warning pool."
const INSTRUCTION_BASELINE_ZH_CN =
	"仅 parse 模式。auto（默认）：首次运行把当前警告记录为基线，之后每次只报新增/消失的警告；record：强制重建基线（更新游戏或换了解析目标后用）；off：不做基线比对，回显全量警告池。"

const INSTRUCTION_ALLOW_PROGRESS_EN =
	"smoke/fuzz only, required true: confirms the run may click/type inputs, advance the story and write save files (sav/). Without allow_progress=true smoke/fuzz refuse to run."
const INSTRUCTION_ALLOW_PROGRESS_ZH_CN =
	"仅 smoke/fuzz，必填 true：确认本次运行会点击/输入、推进剧情并可能写存档（sav/）。不传或不为 true 时 smoke/fuzz 拒绝执行。"

const INSTRUCTION_STEPS_EN = "fuzz only: number of random steps, 1-200 (default 12)."
const INSTRUCTION_STEPS_ZH_CN = "仅 fuzz：随机步数，1-200（默认 12）。"

const INSTRUCTION_SEED_EN = "fuzz only: non-negative integer seed (default 1); the same seed reproduces the same action sequence."
const INSTRUCTION_SEED_ZH_CN = "仅 fuzz：非负整数 seed（默认 1）；同一个 seed 的动作序列可复现。"

const generic: ClineToolSpec = {
	variant: ModelFamily.GENERIC,
	id,
	name: "era_verify",
	description: (context: SystemPromptContext) => (isZhCN(context.locale) ? DESCRIPTION_ZH_CN : DESCRIPTION_EN),
	parameters: [
		{
			name: "mode",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_MODE_ZH_CN : INSTRUCTION_MODE_EN,
			usage: "parse",
		},
		{
			name: "target",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_TARGET_ZH_CN : INSTRUCTION_TARGET_EN,
			usage: "ERB",
		},
		{
			name: "exe",
			required: false,
			instruction: (context: SystemPromptContext) => (isZhCN(context.locale) ? INSTRUCTION_EXE_ZH_CN : INSTRUCTION_EXE_EN),
			usage: "Emuera_skiaV21_x64.exe",
		},
		{
			name: "timeout_seconds",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_TIMEOUT_ZH_CN : INSTRUCTION_TIMEOUT_EN,
			usage: "300",
		},
		{
			name: "baseline",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_BASELINE_ZH_CN : INSTRUCTION_BASELINE_EN,
			usage: "auto",
		},
		{
			name: "allow_progress",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_ALLOW_PROGRESS_ZH_CN : INSTRUCTION_ALLOW_PROGRESS_EN,
			usage: "true",
		},
		{
			name: "steps",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_STEPS_ZH_CN : INSTRUCTION_STEPS_EN,
			usage: "12",
		},
		{
			name: "seed",
			required: false,
			instruction: (context: SystemPromptContext) =>
				isZhCN(context.locale) ? INSTRUCTION_SEED_ZH_CN : INSTRUCTION_SEED_EN,
			usage: "1",
		},
		TASK_PROGRESS_PARAMETER,
	],
}

export const era_verify_variants = [generic]

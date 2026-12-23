import type { GuideKnowledgeItem } from "./types"

/**
 * 内置知识条目的白话版（原创摘要，不是原文搬运）。
 *
 * 与核心库 `packages/era-harness-core/src/knowledge/data/*.ts` 的 8 条一一对应，
 * id 必须保持一致；核心库条目更新时请同步检查这里的一话概括。
 * 这些条目也是 AI 在对话里会读到的同一套内置知识，这里是给作者看的版本。
 */
export const GUIDE_KNOWLEDGE: GuideKnowledgeItem[] = [
	{
		id: "interpreter-encoding-discipline",
		title: "编码纪律：别把脚本存成乱码",
		oneLine: "游戏引擎只认 UTF-8（带 BOM 最稳）和日文 CP932；存成 GBK 之类的编码会悄悄变乱码，还不报错。",
		whyItMatters: "口上文件乱码，或者加载后冒出一堆「未定义函数」，多半是编码坏了。",
		points: [
			"新建 .ERB / .ERH 文件一律用 UTF-8 带 BOM；已有文件保持原编码、原换行，不要互相转码。",
			"改文件用局部替换，不要整篇重写；改完确认 BOM 和换行符跟原来一样。",
			"不要用 PowerShell 或命令行重定向写脚本，容易写坏编码。",
			"启动游戏前关掉编辑器里正在编辑的文件；保存要更新文件时间，否则引擎不会重新加载。",
			"CSV 也建议用 UTF-8 带 BOM。",
		],
		pitfalls: [
			"游戏里文字变成乱码或半角片假名 → 文件被存成了别的编码。",
			"改了口上却不生效 → 文件修改时间没更新，或游戏没重启。",
			"提示打不开文件但编辑器里能打开 → 编辑器占用了文件，关掉再启动游戏。",
		],
		verified:
			"对应内置知识条目 interpreter-encoding-discipline（快照 2026-10-20，基于引擎源码与实测）；2026-12 复测开发版 4,605 个脚本/数据文件为全量 UTF-8。",
	},
	{
		id: "project-structure-discipline",
		title: "工程结构：CSV、ERH、ERB 各管什么",
		oneLine: "CSV 管名字和数据，ERH 管宏和常量，ERB 管逻辑；数组能装多少看 CSV/VariableSize.csv，不是看命名表有几行。",
		whyItMatters: "知道该改哪个文件、编号从哪来，才不会把新编号当魔法数字乱写，也不会在命名表中间插一行导致后面全部错位。",
		points: [
			"要「名字」改 CSV，要「行为」写 ERB。",
			"新增命名行只能在命名表末尾追加，编号可以跳号，不能中间插入。",
			"FLAG、TFLAG、CFLAG、TCVAR 各自独立编号，同一个数字在两边毫无关系，别照抄。",
			"改了会被缓存记住的数据（比如 QoL 数据），要同时把 ERB/DIM.ERH 的 NOW_VERSION 加一，否则改动不会生效。",
		],
		pitfalls: [
			"命名表中间插一行后，后面一大批常量全部错位。",
			"给 CFLAG 用了 9000 多号以为越界 → 容量看 VariableSize.csv，不看行数。",
			"从别的整合包抄来的编号在本工程含义不同 → 按名字核对。",
		],
		verified: "对应内置知识条目 project-structure-discipline（快照 2026-10-21）。",
	},
	{
		id: "main-flow-pipeline",
		title: "主流程：指令不是直接执行的",
		oneLine:
			"你点菜单里的指令后，游戏要经过 USERCOM → DOTRAIN 999 → SOURCE_CHECK → CALL_COM 这一长串才会真正执行，最后在 TURN_RESET 收尾。",
		whyItMatters:
			"改指令效果、加系统功能时，不知道这条链就找不到该在哪里下手，也容易做出「时间不推进但好感度一直涨」这类怪事。",
		points: [
			"菜单输入先进 @USERCOM，普通指令借 DOTRAIN 999 走完整流程，真正的结算和口上调用在 @SOURCE_CHECK。",
			"Counter 在玩家指令之前执行，指令里 RETURN 0 拦不住它。",
			"RETURN 0 只跳过数值结算，后面的好感度结算还会跑。",
			"回合收尾在 @TURN_RESET：指令履历、全员位置快照、标志清零都在这里。",
			"SOURCE 是单回合的量，不能当持久存储用。",
		],
		pitfalls: [
			"写好的指令在游戏里从不执行 → 查指令号还原、可执行判定和覆写拦截。",
			"快捷移动后事件判定错乱 → 该分支绕过了回合收尾的位置快照。",
		],
		verified: "对应内置知识条目 main-flow-pipeline（快照 2026-10-21）。",
	},
	{
		id: "kojo-structure-contracts",
		title: "口上结构：名字拼不对就静默不触发",
		oneLine: "口上函数名有固定文法，拼错时游戏不报错，只是永远不触发。",
		whyItMatters: "写口上最常踩的坑就是命名，看懂这一条能省掉大半排查时间。",
		points: [
			"函数名 = M_KOJO + 注册函数写进 RESULTS 的口上标识（默认口上为空；别人版写 _XXX）+ _类型_K{角色号}_子类型。",
			"类型词有 SUCCESS、MESSAGE、EVENT、CHECK、COLOR、FLAGSETTING 等，位置在口上标识之后。",
			"房间描写是特例：K{口上标识}_ROOM_DESCRIPTION（默认口上为 K{角色号}_ROOM_DESCRIPTION），没有 M_KOJO_ 前缀。",
			"多剧本：默认口上注册函数是 @M_KOJO_K{角色号}，第 N 套是 @M_KOJO_K{角色号}_{N}；玩家选择存在 CFLAG:口上セレクタ（编号 998）。",
			"FIRSTTIME 和 ONCE 存的槽位不同，参数混用会静默失效。",
			"繁简字、大小写要逐字一致；字面上搜不到调用点不代表是死代码，因为很多调用是拼名字拼出来的。",
		],
		pitfalls: [
			"事件口上从不触发 → 先按注册函数 RESULTS 拼出目标函数名，逐字核对真实标签。",
			"房间描写静默失效 → 默认口上不带标识段，别人版才带。",
		],
		verified: "对应内置知识条目 kojo-structure-contracts；2026-12 对照 KOJO_MESSAGE.ERB 与模板复核过命名与 RESULTS 规则。",
	},
	{
		id: "obj-qol-conventions",
		title: "物品与数据：属性取不到不会报错",
		oneLine: "物品、衣物这类数据按「类名 + 编号 + 属性名」取；属性名对不上时会悄悄返回空字符串或 0。",
		whyItMatters: "看到某个东西显示空白或恒为 0，先想「是不是名字对不上」，别去查数值逻辑。",
		points: [
			"属性名（比如「名前」）是字符串键，提供方和读取方必须一字不差，繁简和日文字形都要逐字比。",
			"游戏里有新旧两套取数据的通道，写哪一套要看工程规矩，不要想当然两边都改或只改一边。",
			"属性取不到时两条通道都静默返回默认值（空字符串或 0）。",
		],
		pitfalls: ["某类物品名字显示空白 → 当缺键查，不要当数值 bug 查。"],
		verified: "对应内置知识条目 obj-qol-conventions（快照 2026-10）。",
	},
	{
		id: "update-merge-gates",
		title: "合并与更新：整包覆盖前后要过八道检查",
		oneLine:
			"把社区更新、口上包或模板合进自己的工程前，要按 G1–G8 八条检查一遍，否则很容易把修过的 bug 冲掉或让口上静默失效。",
		whyItMatters: "整合包更新后「以前修好的问题又回来了」「口上突然不触发」，多半是跳过了这些检查。",
		points: [
			"整包覆盖后要重新扫描以前修过的 bug 模式，「修过」不等于「还在」。",
			"检查随机分支（RAND）有没有超出范围或永远走不到。",
			"拼名字调用的函数要核对拼写；改函数名或模板前先搜谁在调用它。",
			"编码与换行：上游包常是 LF，合并时要转成 CRLF，UTF-8 BOM 保持，并检查 IF/FOR/SELECTCASE 成对。",
		],
		pitfalls: ["整包更新后老问题复发 → 没做回归扫描。", "照搬的新模板函数从来没人调用 → 功能整体失效。"],
		verified: "对应内置知识条目 update-merge-gates（快照 2026-10）。",
	},
	{
		id: "version-up-and-save-migration",
		title: "版本号与存档迁移：不同版本号才会自动迁移",
		oneLine: "存档迁移只在版本号不一致时自动跑一次；改了剧本或数据结构却没改版本号，老存档不会迁移，可能静默失声。",
		whyItMatters: "改了口上或数据结构后，玩家读老存档发现角色不说话，往往就是这个原因。",
		points: [
			"改了剧本、CSV 或数据结构，要同时把对应版本号加一，迁移才会触发。",
			"自愈只救「选了别人版但那个剧本已经不存在」这一种情况，默认剧本缺失没有自愈。",
			"删别人版（序号大于 0）相对安全，删默认剧本很危险——要换默认剧本就改内容，别删。",
			"手动切换剧本走的是另一条链，会清角色数据，和自动迁移「保数据」相反，别混用。",
		],
		pitfalls: ["旧存档里某角色从此不说话且不报错 → 检查版本号是否同步更新、剧本是否被删。"],
		verified: "对应内置知识条目 version-up-and-save-migration（快照 2026-10）。",
	},
	{
		id: "erabasic-syntax-directives",
		title: "函数头的 # 指令：不要当成重复定义删掉",
		oneLine:
			"以 # 开头的行（比如 #LOCALSIZE）必须紧跟在 @函数名 后面；#LOCALSIZE 是给每个函数单独设局部变量容量的，不是重复定义。",
		whyItMatters: "误删这些行不会报错，只会让局部变量容量悄悄变回默认值，行为跟着变。",
		points: [
			"每个函数各写一条 #LOCALSIZE / #LOCALSSIZE 是正常的，不要合并或删除。",
			"容量值必须是大于 0 的常量；写 0 或带变量会被引擎忽略。",
			"位置写错了要挪到函数名下面，不是删掉。",
		],
		pitfalls: ["改完脚本后局部变量行为变了 → 检查是不是把 #LOCALSIZE 当重复定义删了。"],
		verified: "对应内置知识条目 erabasic-syntax-directives（基于 Emuera 手册整理）。",
	},
]

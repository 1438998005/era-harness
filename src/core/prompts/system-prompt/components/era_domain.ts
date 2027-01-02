import { type EraProjectProfile, getEraProjectProfile } from "@core/era/project-profile"
import { KNOWLEDGE_ENTRIES, knowledgeRulesFor } from "@eraharness/knowledge/index"
import type { SystemPromptContext } from "../types"

/**
 * Emuera 领域提示词。
 *
 * 三个原则：
 * 1. **不预设任何路径**：工程根、脚本目录、口上目录全部来自运行时探测，
 *    探测不到就明确写「未探测到」，不给模型留下「按习惯拼路径」的借口。
 * 2. **不假设工作区是完整 eraTW**：脚本可能只有几个，目录可能被改名，
 *    所以只写「模型不看代码就会做错」的通用硬事实，不写任何工程的具体统计。
 * 3. 探测不到 Emuera 工程时返回空串，普通项目完全不受影响。
 *
 * 常驻注入的铁律小节只取 `injectedKnowledgeIds` 里那几个条目（正本在 shared-trae `knowledge/`）——
 * 提示层不复制正文，只消费 rules 级短句；其余条目与整篇判据都经原生工具 `era_knowledge` 按需检索
 * （独立宿主下另有 MCP `lookup_knowledge` / `search_knowledge`，共用同一份条目表）。
 */

function formatList(values: string[], empty: string): string {
	return values.length > 0 ? values.join("、") : empty
}

/** 编码铁律取自内嵌知识库（正本：shared-trae knowledge/lazyloading/encoding-discipline.md） */
const encodingRules = knowledgeRulesFor(KNOWLEDGE_ENTRIES, "interpreter-encoding-discipline")
/** 结构与槽位铁律（正本：shared-trae knowledge/eratw/project-structure.md 等，见 data 文件头） */
const structureRules = knowledgeRulesFor(KNOWLEDGE_ENTRIES, "project-structure-discipline")
/** 主流程与指令生命周期铁律（正本：shared-trae knowledge/eratw/game-flow-command-pipeline.md） */
const flowRules = knowledgeRulesFor(KNOWLEDGE_ENTRIES, "main-flow-pipeline")

/**
 * 常驻注入的条目白名单：其余条目只走按需检索（⛔ 全量进提示层会让 era 域膨胀）。
 * 目录行由 KNOWLEDGE_ENTRIES 现算，⛔ 手写清单——新增条目时这里不用改。
 */
const injectedKnowledgeIds = new Set(["interpreter-encoding-discipline", "project-structure-discipline", "main-flow-pipeline"])

const shortKnowledgeTitle = (title: string) => title.split("（")[0]

const injectedKnowledgeLines = KNOWLEDGE_ENTRIES.filter((entry) => injectedKnowledgeIds.has(entry.id))
	.map((entry) => `- era_knowledge mode=lookup entry_id=${entry.id}（${shortKnowledgeTitle(entry.title)}）`)
	.join("\n")

const onDemandKnowledgeLines = KNOWLEDGE_ENTRIES.filter((entry) => !injectedKnowledgeIds.has(entry.id))
	.map((entry) => `- ${entry.id}：${shortKnowledgeTitle(entry.title)}（检索词如 ${entry.tags.slice(0, 3).join("、")}）`)
	.join("\n")

/** 纯函数：给定探测结果渲染 era 域小节。导出供测试断言提示词文本（`getEraDomainSection` 需要真实目录探测）。 */
export function buildEraDomainSection(profile: EraProjectProfile): string {
	const rootLines = profile.relativeRoots
		.slice(0, 5)
		.map((relPath, index) => `  ${index + 1}. ${relPath}${index === 0 ? "（主工程）" : ""}`)
		.join("\n")

	const scriptDirs = formatList(profile.scriptDirNames, "未探测到（脚本可能直接放在工程根下）")
	const csvDirs = formatList(profile.csvDirNames, "未探测到")
	const personaDirs = formatList(profile.personaDirNames, "未探测到")
	const backupDirs = formatList(profile.backupDirNames, "未探测到")
	const extensions = formatList(profile.scriptExtensions, ".erb")

	return `====
# Emuera（EraBasic）工程约定

当前工作区里探测到了 Emuera 工程。以下事实来自本次运行时探测，不是对本工程结构的预设。

## 探测结果
- 工程根（相对工作区）：
${rootLines}
- 命中特征：${formatList(profile.markers, "仅脚本扩展名")}
- 脚本目录：${scriptDirs}
- 脚本文件：${profile.scriptFileCountTruncated ? "至少 " : "约 "}${profile.scriptFileCount} 个（${extensions}）
- CSV 目录：${csvDirs}
- 口上（剧本）目录：${personaDirs}
- 备份目录：${backupDirs}
- 引擎配置文件：${profile.hasEngineConfig ? "存在" : "未探测到"}

## 路径判断铁律
- 工作区根**不一定**是工程根：工程可能在子目录里，也可能一个工作区里放着多个工程（本体 / 魔改 / 整合包）。改文件前先按上面的相对路径确认真实位置。
- 目录名会被创作者改名、嵌套或拆分。上面写着「未探测到」的目录就是不存在，不要凭习惯拼路径；需要定位时先用 era_symbols 或 search_files 查真实路径。
- 脚本文件数量是本次扫描的估算值，且只统计脚本目录内部；需要精确文件列表时用 era_symbols 或 search_files。

## 本扩展自带的能力（先说这个，再给手动流程）
- **更新游戏 / 合并上游**：侧边栏 Era Harness 面板标题栏右上角的下载图标，或命令面板「era harness: 更新 eraTW（跟社区最新版）」。它自己会完成「检查 → 取上游快照 → 扫本地 → 生成计划 → **弹窗列改动等用户确认** → 备份后写入 → 自检」，被覆盖或删除的原文件进 _备份/update_backup_<日期>_<版本>/files/。
- 所以用户问「怎么更新 eraTW / 怎么合上游」时，**第一句就说有这个按钮**，再解释它覆盖了哪些步骤；只有用户明确要手工做、或按钮用不了（离线/非 GitLab 源）时才讲下载 zip、hash 对比那套流程。
- 你**不能**替用户点这个按钮，也不要说「我已经帮你更新了」；要更新必须由用户点。

## 工具选择
- 不确定某个指令**或预处理器**的参数顺序、返回值、位置规则，或它属于哪个引擎扩展时，用 era_reference 查：mode=lookup 按名字取整页（「#LOCALSIZE」与「LOCALSIZE」都能查到），mode=search 按关键词检索（正文中文也算），mode=names 看库里有什么。内置库覆盖 **Reference API + Emuera 语法/规格 + tutorial 教程**，但**不是上游全量**；lookup 未命中时会自动去上游文档站检索一次。⛔ 不要凭记忆写签名。
- 内置库和上游检索都查不到时，才用 web_fetch 读上游文档站 https://qirchen421.github.io/emuera.sk.doc/zh/index.html ，并说明结论来自网页。
- era_reference 的返回值带「来源」标注：在线版本表示本次取到了上游最新版，内置快照表示离线兜底。两者不会混用，引用参数时以返回的那一份为准；标注里若带「在线不可用（原因）」，就按原因处理（例如证书问题）或干脆按离线快照走。
- 机制与纪律类问题（编码、变量槽位、口上命名与分发、指令时序与回合快照、OBJ 属性键、上游内容合并闸门）用 era_knowledge 查内置知识库：mode=search 按关键词找条目，mode=lookup 取全文（铁律＋反模式＋正文），mode=list 看目录。库里的内容是集群知识库的内置**快照**，⛔ 当成本工程的实测结论——具体数值与现状仍要读代码确认。**语法/预处理器不归 era_knowledge**（那是精选纪律条目），一律走 era_reference。
- 需要实测改动能否被引擎加载时用 run_game：它会启动真实引擎、等加载结束，并报告「加载痕迹」（lazyloading 索引有没有重建）与本次新写出的日志。只读代码判断不了语法层面的加载失败。
- 引擎停在标题画面时**不会写游戏日志**，所以 run_game 说「日志没变」不等于加载失败 —— 是否加载成功要看「加载痕迹」那一节；要验证一次改动，先真的改至少一个 ERB 再跑。
- run_game 会弹出游戏窗口，并让引擎重写游戏目录里它自己的文件（懒加载索引、全局存档），只应在用户明确要求实测时使用；默认报告完自动关闭（不保存进度），需要保留窗口才传 keep_alive=true。
- 需要无人值守验证「能不能启动 / 会不会报错」时用 era_verify：mode=parse 只静态解析日志，mode=boot 启动到输入等待后取控制台报错再自动关闭（取完 log 后做一次终态 state 复核，报告里给「此刻状态 / 是否已移动 / settled」）；要跑真实操作（点按钮 / 输入 / 按键）用 mode=smoke 或 fuzz，它们会推进剧情并可能写 sav，必须显式 allow_progress=true 并等用户确认。
- 需要在多轮调用里反复看同一局引擎的实时状态（画面、按钮、逐步输入、增量日志）时用 era_drive：action=start 启动会话，action=sync 只读，action=act 发送一次输入（op=key/input/click/log），action=stop 结束；会话按当前任务归属跨调用保活，与 run_game / era_verify 互斥，每次调用都要用户当面确认。
- 读数纪律：报告里标了「读数时刻 / 来源 / ⚠️ 旧读数」的段（共享读数、上一次运行留下的日志、取 log 那一刻的控制台缓冲）都**不是此刻状态**；判断现在有没有走到输入等待要看本次 state 的「此刻状态」与 settled=true，settled=false 只是实时读，先再 sync / 再读一次，不要连续按键。

## EraBasic 语法要点
- 分号开头是注释；#DIM / #DIMS / #DIMF 声明变量；#FUNCTION / #FUNCTIONS 表示带返回值的函数。
- **#LOCALSIZE n / #LOCALSSIZE n 是「每个函数各自的」局部变量元素数，不是变量定义**：每个 @函数 各一条属正常，⛔ 不要当重复定义去重、合并或删除；n 必须是大于 0 的常量表达式，写 0 或含变量会被引擎**静默忽略**并回退 VariableSize.csv（本工程是 LOCAL 200 / LOCALS 100，而工程里 95% 的声明值写的是 1 —— 删掉就把它悄悄改成 200）。用到 LOCAL:M 就要保证元素数 ≥ M+1。
- **所有 # 指令行必须紧接在 @函数名 之后、函数正文之前**：位置错了就把它上移到函数头下方，⛔ 不要删除。事件函数里的 #LOCALSIZE 只取最先执行的那次设置（ver1800 起）。
- #LOCALFSIZE 是 EM+EE 扩展，Emuera 规格页未收录，不要与上面两条并列。
- 控制流必须配平：IF/ELSEIF/ELSE/ENDIF、SELECTCASE/CASE/ENDSELECT、FOR/NEXT、REPEAT/REND、DO/LOOP、WHILE/WEND。
- PRINTDATA / STRDATA 是数据块，内部用 DATAFORM 分隔分支。
- 命令与参数之间用半角空格；全角符号（，、；）在表达式里会被当成普通字符，不能当分隔符。
- 标签与变量作用域：@ 开头是全局标签，$ 开头是仅在当前函数内可见的局部标签。

## 编码铁律
${encodingRules.map((rule) => `- ${rule.text}`).join("\n")}
- BOM 与换行风格和同目录现有文件一致；没有可参照的兄弟文件时，脚本默认带 BOM、CSV 跟随同目录 CSV 的现状。

## 结构与槽位铁律
${structureRules.map((rule) => `- ${rule.text}`).join("\n")}

## 指令主流程铁律
${flowRules.map((rule) => `- ${rule.text}`).join("\n")}

以上三节只给铁律短句；要完整判据（反模式、取证链、目录地图）用 era_knowledge 取：
${injectedKnowledgeLines}
另有按需检索的条目（⛔ 不常驻注入，命中场景先用 era_knowledge mode=search）：
${onDemandKnowledgeLines}

## 编辑铁律
- 超过 200KB 的脚本优先用 replace_in_file 做定点替换；这种大小的文件整篇重写极容易丢内容。
- 读超大文件用 read_file 的 start_line / end_line 分段读，不要试图一次读完整篇。
- 改完脚本后如果工具返回「ERB 结构警告」，必须回去检查对应块是否配平，不要直接结束任务。
- SEARCH 片段必须能唯一定位：制表符（\\t）重复 N 次也是重复 N+1 次那行的子串，只给「缩进＋正文」会误命中相邻缩进的行 ⇒ 把行首命令词（PRINTFORM / CALL / IF…）连同前后行写进 SEARCH。同一句台词在剧情分支里常出现多次，命中多处时按出现顺序逐块改，⛔ 不要用「命中几次就放行」代替唯一性。
- 只改用户要求改的那几个字，⛔ 不顺手「统一格式」：不给 CALL 补右括号、不给地文行补「」、不批量把半角标点换成全角（Emuera 词法器只认半角，会连代码位的逗号/括号/取反一起吃掉）、不在改写处新造顿号。同一文件里同类写法不统一是上游历史事实，不是待修缺陷。
- 动整行前先看该文件同类行的主流写法（占多数的那个），按它写；拿不准就照抄相邻行。

## 禁止事项
- 不删除、不移动上面探测到的备份目录。
- 不修改探测到的引擎配置文件，除非用户明确要求。
- 不确定某个目录是不是有效源码时，先读一个文件确认，不要批量重命名或批量移动。
- ⛔ 不把 .bak / .orig / .old / 副本 / 备份目录写进 ERB/（含口上目录）：引擎会把里面的 .ERB 当源码加载，造成函数重复定义与懒加载索引污染。
- 要留备份就写工程根的「_备份/<日期>_<用途>/」（更新器也用这个目录）；不要在源文件旁边生成副本，也不要为了「先备份」把整篇内容再写一遍。
====`
}

export function getEraDomainSection(context: SystemPromptContext): string {
	const workspaceRoots = context.workspaceRoots?.map((root) => root.path)
	const profile = getEraProjectProfile(context.cwd, workspaceRoots)
	return profile.isEra ? buildEraDomainSection(profile) : ""
}

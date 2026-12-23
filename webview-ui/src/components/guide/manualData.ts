import type { GuideManualItem } from "./types"

/**
 * 内置指令手册（tutorial/* 27 条）的白话导读。
 *
 * 内置手册数据在 `packages/era-harness-core/src/reference/data/`，共 404 条
 * （Reference API + Emuera 规格 + 27 条 tutorial），由 AI 通过 era_reference 工具查询。
 * 这里只写原创中文导读，不搬运手册正文；id 与手册条目一一对应。
 */
export const GUIDE_MANUAL: GuideManualItem[] = [
	{
		id: "tutorial/intro",
		title: "ERABASIC 简介",
		group: "入门基础",
		oneLine: "先认识 ERABASIC 是什么、和普通编程语言有什么不一样。",
		detail: "ERABASIC 是写游戏脚本的语言，一行一行从上往下读；不需要编译，改完保存、重启游戏就能看到效果。",
	},
	{
		id: "tutorial/hello-world",
		title: "Hello World",
		group: "入门基础",
		oneLine: "最简短的脚本长什么样。",
		detail: "从一行 PRINTL 开始认识函数（@ 开头）、行和输出，知道一个 .ERB 文件是怎么被引擎读进去的。",
	},
	{
		id: "tutorial/file-types",
		title: "文件类型与处理顺序",
		group: "入门基础",
		oneLine: "ERB、ERH、CSV 分别是什么，游戏先读谁。",
		detail: "不同后缀的文件职责不同，加载有先后顺序；搞混文件类型是新手常见错误。",
	},
	{
		id: "tutorial/line-types",
		title: "行类型与结构",
		group: "入门基础",
		oneLine: "脚本里的每一行分别是什么类型。",
		detail: "区分注释行、指令行、函数声明行、标签行等；知道分号开头是注释，不会被执行。",
	},
	{
		id: "tutorial/basic-output",
		title: "基本输出",
		group: "入门基础",
		oneLine: "PRINT 系列怎么把文字显示到游戏画面上。",
		detail: "PRINTFORM 支持 %变量% 插值；后缀 L 换行、W 等待按键、D 忽略颜色设置。写口上用得最多的就是这一组。",
	},
	{
		id: "tutorial/values-types",
		title: "值、类型与变量",
		group: "入门基础",
		oneLine: "数字和文字怎么存、怎么区分。",
		detail: "理解整数、字符串以及变量名后面的编号，后面看 TFLAG、CFLAG 这些就不会懵。",
	},
	{
		id: "tutorial/variable-declaration",
		title: "变量声明系统",
		group: "入门基础",
		oneLine: "变量在哪里声明、能装多少。",
		detail: "#DIM / #DIMS 在函数头声明变量；全局变量和局部变量容量有各自的规则。",
	},
	{
		id: "tutorial/assignment",
		title: "赋值语句",
		group: "入门基础",
		oneLine: "怎么把值存进变量。",
		detail: "= 和 '= 分别给数字变量、字符串变量赋值；口上里改 LOCAL、TFLAG 都是赋值。",
	},
	{
		id: "tutorial/condition",
		title: "条件分支",
		group: "流程与函数",
		oneLine: "IF / ELSEIF / ELSE / ENDIF 和 SELECTCASE 怎么用。",
		detail: "让脚本按情况走不同分支；口上里「不同好感度说不同的话」就靠它。",
	},
	{
		id: "tutorial/loop",
		title: "循环",
		group: "流程与函数",
		oneLine: "REPEAT、FOR、WHILE 等重复执行的写法。",
		detail: "知道什么时候需要重复、怎么不写死循环；日常写口上用得不多，但看懂别人的脚本需要。",
	},
	{
		id: "tutorial/jump",
		title: "跳转",
		group: "流程与函数",
		oneLine: "GOTO 和 $标签 是什么。",
		detail: "跳到指定标签继续执行；口上里较少用，系统脚本里常见。",
	},
	{
		id: "tutorial/call",
		title: "函数与 CALL",
		group: "流程与函数",
		oneLine: "怎么调用别的函数、怎么传参数和拿返回值。",
		detail: "CALL 调用函数、RESULT 取返回值、TRYCALLFORM 按拼出来的名字调用——口上分发就靠它。",
	},
	{
		id: "tutorial/interaction",
		title: "交互系统：INPUT 与 AWAIT",
		group: "流程与函数",
		oneLine: "游戏怎么等玩家输入。",
		detail: "INPUT、AWAIT 这类指令会让游戏停下来等玩家操作；理解它就知道为什么有些提示会「卡住等你按」。",
	},
	{
		id: "tutorial/system-flow",
		title: "状态机流程",
		group: "流程与函数",
		oneLine: "游戏的回合和状态是怎么流转的。",
		detail: "从标题、日常到指令处理的大致流程；对应内置知识里的主流程管线。",
	},
	{
		id: "tutorial/runtime-mechanics",
		title: "运行时机制",
		group: "流程与函数",
		oneLine: "引擎运行时是怎么执行脚本的。",
		detail: "函数调用栈、变量生命周期这些底层机制；遇到「为什么值没变 / 变了」时回来查。",
	},
	{
		id: "tutorial/event-functions",
		title: "事件函数",
		group: "流程与函数",
		oneLine: "以 @EVENT 等开头、由引擎自动调用的函数。",
		detail: "这类函数不用你手动调，游戏到某个时机自己会执行；口上函数本质上也是按约定被调用的事件。",
	},
	{
		id: "tutorial/method-safety",
		title: "函数安全性与 METHOD_SAFE",
		group: "流程与函数",
		oneLine: "什么样的函数可以放心被表达式调用。",
		detail: "带副作用的函数不能随便塞进表达式里；看懂它能避免「明明没调用却执行了」的怪事。",
	},
	{
		id: "tutorial/command-vs-expression",
		title: "命令 vs 表达式 — 两种求值路径的根本差异",
		group: "进阶专题",
		oneLine: "同样是写一行代码，命令和表达式的执行方式不一样。",
		detail: "知道赋值、函数调用在两种路径下的差别，能解释很多「为什么这样写不行」。",
	},
	{
		id: "tutorial/constant-folding",
		title: "常量折叠",
		group: "进阶专题",
		oneLine: "编译时就把常量算好是什么意思。",
		detail: "引擎会提前算掉固定不变的部分；了解它有助于理解某些写法为什么等价、某些为什么报错。",
	},
	{
		id: "tutorial/dynamic-reflection",
		title: "动态解析与反射",
		group: "进阶专题",
		oneLine: "用字符串拼出变量名或函数名来访问。",
		detail: "TRYCALLFORM、GETMETH 这类能力让脚本可以按名字调用；口上分发就是它的应用。",
	},
	{
		id: "tutorial/form-syntax",
		title: "FORM 语法（格式化字符串）",
		group: "进阶专题",
		oneLine: "%变量% 插值和三目运算符怎么写。",
		detail: "PRINTFORM 系列里的 %...% 会替换成变量值；写台词时拼接角色名、随机数都靠它。",
	},
	{
		id: "tutorial/erb-format-extension",
		title: "ERB 文件格式扩展",
		group: "进阶专题",
		oneLine: "ERB 文件支持哪些额外写法。",
		detail: "了解引擎对脚本格式的扩展约定，避免把正常写法当成错误。",
	},
	{
		id: "tutorial/html-syntax",
		title: "HTML 标签语法参考",
		group: "进阶专题",
		oneLine: "台词里能用哪些 HTML 风格标签。",
		detail: "换行、变色、加粗等显示效果；不熟悉的话先别乱用，容易显示异常。",
	},
	{
		id: "tutorial/rename-macro",
		title: "Rename 宏：[[名字]] 编译期替换",
		group: "进阶专题",
		oneLine: "用 [[名字]] 让引擎在加载时替换。",
		detail: "常用来兼容不同整合包里的变量名差异；看不懂别人的脚本时可以查这里。",
	},
	{
		id: "tutorial/resources",
		title: "资源设置 — 图像资源的准备方法",
		group: "进阶专题",
		oneLine: "图片素材怎么放、怎么引用。",
		detail: "口上文字不需要图片，但想加立绘或差分时会用到。",
	},
	{
		id: "tutorial/evolution",
		title: "版本演进对照",
		group: "进阶专题",
		oneLine: "旧写法在新版本里变成了什么。",
		detail: "对照新旧版本差异，看旧教程时能判断哪些写法已经过时。",
	},
	{
		id: "tutorial/character-variables",
		title: "角色变量",
		group: "进阶专题",
		oneLine: "CFLAG、TALENT、CSTR 这些「某个角色身上」的变量。",
		detail: "口上里写 CFLAG:角色号:名字 就是角色变量；每个角色各有一份，编号含义查 CSV 表。",
	},
]

export const GUIDE_MANUAL_GROUPS = ["入门基础", "流程与函数", "进阶专题"] as const

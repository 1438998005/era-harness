import { ClineDefaultTool } from "@/shared/tools"

/**
 * 变体共享的「基础工具」清单（KB 08 #308 / C2）。
 *
 * 这 7 个工具是 12 个 prompt 变体里绝大多数共有的基座（读文件 / 新建 / 编辑 / 检索 /
 * 列举）。抽成一份有序常量，让变体写 `...SHARED_TOOLS` 而不是各抄一遍 7 行：
 * 过去加一个基座工具要改 10 处，漏一处就是「该变体下模型永远看不到这个工具」，
 * 而测试照样全绿（AGENTS.md §1 规则 4）。
 *
 * ⚠️ 顺序即提示词里的出现顺序，不要为了「看起来整齐」重排——会改掉所有变体的
 * prompt 文本（快照与缓存都会受影响）。
 *
 * `TOOL_VARIANCE` 登记的差异是**有意为之**，不是漏登记；新增差异必须写进这里并给出理由，
 * 否则 `test/update/variant-tool-registry.spec.ts` 与 `npm run gate` 的「工具登记完整性」
 * 都会把它当缺陷报出来。
 */
export const SHARED_TOOLS = [
	ClineDefaultTool.BASH,
	ClineDefaultTool.FILE_READ,
	ClineDefaultTool.FILE_NEW,
	ClineDefaultTool.FILE_EDIT,
	ClineDefaultTool.SEARCH,
	ClineDefaultTool.LIST_FILES,
	ClineDefaultTool.LIST_CODE_DEF,
] as const

export interface ToolVariance {
	/** 相对 SHARED_TOOLS 有意缺省的工具 */
	missing?: ClineDefaultTool[]
	reason: string
}

export const TOOL_VARIANCE: Record<string, ToolVariance> = {
	"native-gpt-5": {
		missing: [ClineDefaultTool.FILE_NEW, ClineDefaultTool.FILE_EDIT],
		reason: "原生通道用 APPLY_PATCH 取代逐段编辑，避免两套写文件工具互相干扰（#254 通道切换）",
	},
	"native-gpt-5-1": {
		missing: [ClineDefaultTool.FILE_NEW, ClineDefaultTool.FILE_EDIT],
		reason: "同 native-gpt-5：原生通道由 APPLY_PATCH 承担新建/编辑",
	},
	xs: {
		missing: [ClineDefaultTool.LIST_FILES, ClineDefaultTool.LIST_CODE_DEF],
		reason: "小模型变体只保留最必要的工具，减少工具表长度（xs 设计目标就是省 context）",
	},
}

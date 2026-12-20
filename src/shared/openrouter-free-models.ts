/**
 * OpenRouter 官方免费模型清单：仅用于设置页「列表切换」的展示，以及 host 拉取失败时的回落。
 *
 * ⛔ 绝不进 `FREE_POOL`、不参与候选链、不改变两个渠道的自动路由行为。请求链路仍是
 * Kilo 网关的 `openrouter/free` 虚拟路由器：上游在单次请求内部随机选一个免费模型，
 * **不按优先级依次尝试、结果不可复现**。这里列出的只是「可能被选中的模型」，
 * 不是路由顺序，也不保证一定命中清单内（采样 35% 命中池外独有免费模型）。
 *
 * 数据来源：2026-12-21 实测 `GET https://openrouter.ai/api/v1/models`（`:free` 后缀 14 项，
 * 程序化全量拉取比对；上一版为 2026-12-10 共 11 项）。本轮变动：`meta/muse-ember-1.1:free`
 * 从官方清单消失（Kilo 同轮免费行整行消失 + POST 404，只剩付费行；KB 08 #326）；新增
 * `prime-intellect/intellect-4:free`（Kilo 同轮上架，两源同步，已由用户裁定入池）、
 * `scaledown/toolcall-fast:free`（ScaleDown 约束解码模型，只回工具调用、不产正文，同
 * `scaledown/toolcall:free` 不收）、`z-ai/glm-5.3:free` 与官方 latest 别名行
 * `~z-ai/glm-latest:free`（Kilo 侧无免费行，不收）。
 * 上一轮（2026-12-10）变动：`particle-ai/particle-1:free` 从官方清单消失（Kilo 清单整行消失 +
 * POST 404，只剩付费行），`meta/muse-ember-1.1:free` 新入官方清单（Kilo 侧同轮新上架；KB 08 #301）。
 * 再上一轮（2026-12-08）变动：`baidu/ernie-5.5-flash-preview:free` 从官方清单消失（KB 08 #299）。
 * 更早（2026-12-07）变动：`recursive/flint-v1.0:free` 由换代 `recursive/flint-v1.1:free`
 * （slug 20261202）顶替；新增官方 latest 别名行 `~recursive/flint-latest:free` 与
 * `scaledown/toolcall:free`（ScaleDown 约束解码模型：只回工具调用、不产正文，不是通用聊天模型）。
 * `dots-studio/dots-3-note-preview:free` 与 `inclusionai/ling-3.2-flash:free` 维持 11-28 的
 * 「已消失」结论（付费行 ling-3.2-air 在列但无 :free 变体）；更早的 `cohere/north-mini-code:free`、
 * `xingchen-agi/xing4.0-29b-a4b:free`、`liquid/lfm-2.5-2.6b:free` 已于 2026-11-24 刷新时移除。
 * 零价但无 `:free` 后缀的条目（两个 Lyria 音乐生成模型、虚拟路由器 `openrouter/free` 本身）
 * 不纳入展示——音乐模型不参与聊天路由，虚拟路由器只是请求 ID、不是真实权重。
 */

export interface OpenRouterFreeModel {
	/** 官方 `:free` 变体 ID（不是 displayName、不是下标） */
	id: string
	name: string
	/** 上下文窗口；`OPENROUTER_UNKNOWN_CONTEXT_WINDOW` 表示官方未列或字段非法，UI 显示「—」 */
	contextWindow: number
	/** `architecture.input_modalities` 含 `image`；字段缺失按不支持处理 */
	vision: boolean
}

/** 「未列」哨兵：⛔ 不得把 undefined 隐式当成 0 上下文窗口，UI 见到该值显示「—」而非 0K。 */
export const OPENROUTER_UNKNOWN_CONTEXT_WINDOW = 0

/** 官方公开端点（无需 Key）；生产 webview CSP 只允许扩展源，故由 host 侧 `@/shared/net` 代拉。 */
export const OPENROUTER_MODELS_ENDPOINT = "https://openrouter.ai/api/v1/models"

/**
 * 内置静态快照（2026-12-21 实测 14 项，按 id 稳定排序；上一版 2026-12-10 共 11 项，
 * 本轮 Muse Ember 1.1 `:free` 消失，INTELLECT-4 / Toolcall Fast / GLM 5.3 / GLM Latest 入列）。
 * 只用于展示与失败回落，⛔ 绝不进 `FREE_POOL`、不参与候选链。
 */
export const OPENROUTER_FREE_MODELS_SNAPSHOT: readonly OpenRouterFreeModel[] = Object.freeze([
	{
		id: "google/gemma-4-26b-a4b-it:free",
		name: "Google: Gemma 4 26B A4B  (free)",
		contextWindow: 262_144,
		vision: true,
	},
	{ id: "google/gemma-4-31b-it:free", name: "Google: Gemma 4 31B (free)", contextWindow: 262_144, vision: true },
	{ id: "liquid/lfm-3-1.7b:free", name: "LiquidAI: LFM3-1.7B (free)", contextWindow: 262_144, vision: false },
	{
		id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
		name: "NVIDIA: Nemotron 3 Nano Omni (free)",
		contextWindow: 256_000,
		vision: true,
	},
	{
		id: "nvidia/nemotron-3-ultra-550b-a55b:free",
		name: "NVIDIA: Nemotron 3 Ultra (free)",
		contextWindow: 1_000_000,
		vision: false,
	},
	{
		id: "nvidia/nemotron-3.5-lightning:free",
		name: "NVIDIA: Nemotron 3.5 Lightning (free)",
		contextWindow: 1_000_000,
		vision: false,
	},
	{
		id: "nvidia/nemotron-3.5-super-vl:free",
		name: "NVIDIA: Nemotron 3.5 Super VL (free)",
		contextWindow: 1_000_000,
		vision: true,
	},
	{
		id: "prime-intellect/intellect-4:free",
		name: "Prime Intellect: INTELLECT-4 (free)",
		contextWindow: 1_048_576,
		vision: false,
	},
	{ id: "recursive/flint-v1.1:free", name: "Recursive: Flint 1.1 (free)", contextWindow: 262_144, vision: false },
	{ id: "scaledown/toolcall-fast:free", name: "ScaleDown: Toolcall Fast (free)", contextWindow: 100_000, vision: false },
	{ id: "scaledown/toolcall:free", name: "ScaleDown: Toolcall (free)", contextWindow: 1_000_000, vision: false },
	{ id: "z-ai/glm-5.3:free", name: "Z.ai: GLM 5.3 (free)", contextWindow: 1_048_576, vision: false },
	{ id: "~recursive/flint-latest:free", name: "Recursive: Flint Latest (free)", contextWindow: 262_144, vision: false },
	{ id: "~z-ai/glm-latest:free", name: "Z.ai: GLM Latest (free)", contextWindow: 1_048_576, vision: false },
])

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function toContextWindow(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: OPENROUTER_UNKNOWN_CONTEXT_WINDOW
}

function toVision(architecture: unknown): boolean {
	if (!isRecord(architecture)) {
		return false
	}
	const modalities = architecture.input_modalities
	return Array.isArray(modalities) && modalities.includes("image")
}

/**
 * 定价归一：等价零写法（数字 `0` / `"0"` / `"0.0"`）一律视为免费；
 * 字段缺失按「无法判定」放行，非数值或脏字符串按非免费处理。
 * 官方当前返回字符串 `"0"`，但不能只认这一种字面量。
 */
function isZeroPrice(value: unknown): boolean {
	if (value === undefined || value === null || value === "") {
		return true
	}
	const numeric = typeof value === "number" ? value : Number(value)
	return Number.isFinite(numeric) && numeric === 0
}

/**
 * `:free` 后缀是主判据（官方免费变体标记），`pricing` 只是二次防线：
 * 缺失或非对象时无法判定，保守放行；是对象时两个价格必须都为零。
 */
function isFreePricing(pricing: unknown): boolean {
	if (!isRecord(pricing)) {
		return true
	}
	return isZeroPrice(pricing.prompt) && isZeroPrice(pricing.completion)
}

/**
 * 防御性解析 `/api/v1/models` 响应，供 host 侧复用。
 * 只保留 `id` 以 `:free` 结尾的免费变体；付费行、虚拟路由器、零价但无 `:free` 后缀的条目、
 * 以及任何坏数据一律排除。输出按 id 稳定排序并去重，字段缺失给保守值。
 */
export function parseOpenRouterFreeModels(payload: unknown): OpenRouterFreeModel[] {
	if (!isRecord(payload) || !Array.isArray(payload.data)) {
		return []
	}
	const byId = new Map<string, OpenRouterFreeModel>()
	for (const raw of payload.data) {
		if (!isRecord(raw)) {
			continue
		}
		const id = raw.id
		if (typeof id !== "string" || !id.endsWith(":free") || byId.has(id)) {
			continue
		}
		// 二次防线：上游若给 :free 变体挂上非零定价，按付费行处理，不要展示成免费。
		if (!isFreePricing(raw.pricing)) {
			continue
		}
		const name = typeof raw.name === "string" && raw.name.trim() ? raw.name : id
		byId.set(id, {
			id,
			name,
			contextWindow: toContextWindow(raw.context_length),
			vision: toVision(raw.architecture),
		})
	}
	return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

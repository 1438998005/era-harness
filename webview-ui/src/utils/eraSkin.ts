/**
 * 侧栏外观皮肤（仅作用于本扩展 webview 内的 CSS 变量，绝不改动编辑器宿主主题）。
 * 默认 `reimu-night`（博丽·朱夜，红白巫女风）；可选 `reimu-day`（博丽·本殿白）、
 * `marisa-night`（魔理沙·星夜黑金）、`vscode`（完全跟随编辑器）。
 *
 * 实现要点（曾踩坑）：
 * 1. 必须同时挂在 documentElement 与 body 上。Tailwind `@theme` 的 `--color-*` 声明在 :root，
 *    其 var(--vscode-*) 在 :root 解析；只写 body 会导致「米色背景配深色主题白字」的泛白事故。
 * 2. v2 换用独立 storage key：v1 的 init 曾把默认值 "vscode" 自动写进 era.skinPreset，
 *    沿用旧 key 会让已装过预览包的用户永远停在原生灰界面。
 */
export const ERA_SKIN_PRESETS = ["reimu-night", "reimu-day", "marisa-night", "vscode"] as const
export type EraSkinPreset = (typeof ERA_SKIN_PRESETS)[number]

export const DEFAULT_ERA_SKIN: EraSkinPreset = "reimu-night"
export const ERA_SKIN_CHANGED_EVENT = "era:skin-changed"
const STORAGE_KEY = "era.skinPreset.v2"

export function isEraSkinPreset(value: unknown): value is EraSkinPreset {
	return typeof value === "string" && (ERA_SKIN_PRESETS as readonly string[]).includes(value)
}

export function getEraSkinPreset(): EraSkinPreset {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY)
		return isEraSkinPreset(raw) ? raw : DEFAULT_ERA_SKIN
	} catch {
		return DEFAULT_ERA_SKIN
	}
}

export function applyEraSkinPreset(preset: EraSkinPreset): void {
	const next = isEraSkinPreset(preset) ? preset : DEFAULT_ERA_SKIN
	try {
		for (const el of [document.documentElement, document.body]) {
			if (!el) continue
			if (next === "vscode") {
				el.removeAttribute("data-era-skin")
			} else {
				el.setAttribute("data-era-skin", next)
			}
		}
	} catch {
		// 非浏览器测试环境无 document 时静默跳过
	}
	try {
		window.localStorage.setItem(STORAGE_KEY, next)
	} catch {
		// localStorage 不可用时仅本次会话生效
	}
	try {
		window.dispatchEvent(new CustomEvent(ERA_SKIN_CHANGED_EVENT, { detail: next }))
	} catch {
		// 测试环境不支持 CustomEvent 时忽略
	}
}

export function initEraSkinPreset(): void {
	applyEraSkinPreset(getEraSkinPreset())
}

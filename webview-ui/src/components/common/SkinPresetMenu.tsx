import { CheckIcon } from "lucide-react"
import type { CSSProperties } from "react"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
	applyEraSkinPreset,
	ERA_SKIN_CHANGED_EVENT,
	ERA_SKIN_PRESETS,
	type EraSkinPreset,
	getEraSkinPreset,
} from "@/utils/eraSkin"

const SWATCH_STYLE: Record<EraSkinPreset, CSSProperties> = {
	"reimu-night": { background: "linear-gradient(135deg, #e63946 50%, #f8ecef 50%)", borderColor: "#e63946" },
	"reimu-day": { background: "linear-gradient(135deg, #c22133 50%, #ffffff 50%)", borderColor: "#c22133" },
	"marisa-night": { background: "linear-gradient(135deg, #1c1f2b 50%, #f0c44d 50%)", borderColor: "#f0c44d" },
	vscode: { backgroundColor: "var(--vscode-button-background)" },
}

export const SkinPresetMenu = () => {
	const { t } = useTranslation("common")
	const [preset, setPreset] = useState<EraSkinPreset>(() => getEraSkinPreset())
	const [open, setOpen] = useState(false)
	const rootRef = useRef<HTMLDivElement>(null)

	// 外部调用 applyEraSkinPreset（如其他入口或测试）时同步菜单显示，避免色球/勾选过期
	useEffect(() => {
		const onChange = () => setPreset(getEraSkinPreset())
		window.addEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
		return () => window.removeEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
	}, [])

	useEffect(() => {
		if (!open) {
			return
		}
		const onPointerDown = (event: MouseEvent) => {
			if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
				setOpen(false)
			}
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setOpen(false)
			}
		}
		document.addEventListener("mousedown", onPointerDown)
		document.addEventListener("keydown", onKeyDown)
		return () => {
			document.removeEventListener("mousedown", onPointerDown)
			document.removeEventListener("keydown", onKeyDown)
		}
	}, [open])

	const handleSelect = (next: EraSkinPreset) => {
		setPreset(next)
		applyEraSkinPreset(next)
		setOpen(false)
	}

	return (
		<div className="relative inline-block shrink-0" ref={rootRef}>
			<button
				aria-expanded={open}
				aria-haspopup="menu"
				className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[color-mix(in_srgb,var(--era-accent)_40%,transparent)] bg-transparent px-1.5 py-0.5 text-[11px] text-foreground hover:bg-list-hover cursor-pointer"
				onClick={() => setOpen((prev) => !prev)}
				title={t("skinPreset.title")}
				type="button">
				<span
					aria-hidden="true"
					className="inline-block size-2.5 shrink-0 rounded-full border"
					style={SWATCH_STYLE[preset]}
				/>
				<span className="max-w-[112px] truncate">{t(`skinPreset.${preset}`)}</span>
				<span aria-hidden="true" className="opacity-60 text-[10px]">
					▾
				</span>
			</button>
			{open && (
				<div
					className="absolute right-0 top-full z-50 mt-1 w-44 rounded-md border border-menu-border bg-menu p-1 text-menu-foreground shadow-lg"
					role="menu">
					{ERA_SKIN_PRESETS.map((item) => (
						<button
							aria-checked={preset === item}
							className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-list-hover cursor-pointer bg-transparent border-0 text-inherit"
							key={item}
							onClick={() => handleSelect(item)}
							role="menuitemradio"
							type="button">
							<span className="size-3 shrink-0 rounded-full border" style={SWATCH_STYLE[item]} />
							<span className="flex-1">{t(`skinPreset.${item}`)}</span>
							{preset === item && <CheckIcon className="size-3 shrink-0" />}
						</button>
					))}
				</div>
			)}
		</div>
	)
}

export default SkinPresetMenu

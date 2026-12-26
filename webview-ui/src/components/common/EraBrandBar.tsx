import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { YinYangOrbIcon } from "@/assets/TouhouMotifs"
import { ERA_SKIN_CHANGED_EVENT, type EraSkinPreset, getEraSkinPreset } from "@/utils/eraSkin"
import SkinPresetMenu from "./SkinPresetMenu"

/**
 * 常驻品牌栏：不受 VS Code 宿主 view/title 图标影响，在所有页面（对话/设置/历史/关于）统一展示
 * 博丽红白（或魔理沙星夜）身份色与一键换肤入口。
 */
const EraBrandBar = () => {
	const { t } = useTranslation("common")
	const [preset, setPreset] = useState<EraSkinPreset>(() => getEraSkinPreset())

	useEffect(() => {
		const onChange = () => setPreset(getEraSkinPreset())
		window.addEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
		return () => window.removeEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
	}, [])

	return (
		<header className="era-brand-bar" data-testid="era-brand-bar">
			<div className="flex items-center gap-2 min-w-0 flex-1">
				<span className="inline-flex shrink-0" style={{ width: 16, height: 16 }}>
					<YinYangOrbIcon className="size-full" />
				</span>
				<span className="text-xs font-semibold tracking-wide text-foreground whitespace-nowrap shrink-0">
					era harness
				</span>
				<span className="era-brand-tag">
					{t(
						preset === "vscode"
							? "skinPreset.charVscode"
							: preset === "marisa-night"
								? "skinPreset.charMarisa"
								: "skinPreset.charReimu",
					)}
				</span>
			</div>
			<SkinPresetMenu />
		</header>
	)
}

export default EraBrandBar

import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import EraLogo from "@/assets/EraLogo"
import { GoheiIcon } from "@/assets/TouhouMotifs"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { ERA_SKIN_CHANGED_EVENT, type EraSkinPreset, getEraSkinPreset } from "@/utils/eraSkin"

interface HomeHeaderProps {
	shouldShowQuickWins?: boolean
}

const HomeHeader = ({ shouldShowQuickWins: _shouldShowQuickWins = false }: HomeHeaderProps) => {
	const { environment } = useExtensionState()
	const { t } = useTranslation("common")
	const [preset, setPreset] = useState<EraSkinPreset>(() => getEraSkinPreset())

	useEffect(() => {
		const onChange = () => setPreset(getEraSkinPreset())
		window.addEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
		return () => window.removeEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
	}, [])

	const headingText = t("homeHeader.defaultHeading")
	const subtitleKey =
		preset === "marisa-night"
			? "homeHeader.subtitleMarisa"
			: preset === "vscode"
				? "homeHeader.subtitleVscode"
				: "homeHeader.subtitleReimu"

	return (
		<div className="flex flex-col items-center mb-4">
			<div className="mt-4 mb-2">
				<EraLogo className="size-28 text-foreground" environment={environment} />
			</div>
			<div className="text-center flex flex-col items-center gap-1.5 px-4">
				<h1 className="m-0 text-xl font-semibold tracking-wide">{headingText}</h1>
				<p className="m-0 flex items-center gap-1.5 text-xs text-description">
					<GoheiIcon className="size-3.5 text-era-accent" />
					<span>{t(subtitleKey)}</span>
				</p>
			</div>
		</div>
	)
}

export default HomeHeader

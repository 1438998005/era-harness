import { useEffect, useState } from "react"
import { ERA_SKIN_CHANGED_EVENT, getEraSkinPreset } from "@/utils/eraSkin"
import { MarisaEmblem, ReimuEmblem } from "./TouhouMotifs"

interface EraLogoProps {
	className?: string
	/** 兼容旧 Logo 组件的入参，当前不参与渲染 */
	environment?: string
}

const EraLogo = ({ className }: EraLogoProps) => {
	const [preset, setPreset] = useState(() => getEraSkinPreset())
	useEffect(() => {
		const onChange = () => setPreset(getEraSkinPreset())
		window.addEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
		return () => window.removeEventListener(ERA_SKIN_CHANGED_EVENT, onChange)
	}, [])

	return preset === "marisa-night" ? <MarisaEmblem className={className} /> : <ReimuEmblem className={className} />
}

export default EraLogo

/**
 * 东方Project 主题功能图标集：保留通用功能轮廓（放大镜/终端/齿轮/滑块/播放/刷子等）保证一眼看懂，
 * 材质与细节替换为博丽朱红、御札纸、封魔金与阴阳玉/五角星/朱笔法器语汇。
 * 全部为 viewBox 24×24 粗线条矢量，适配 12–20px 小尺寸。
 */
import { YinYangOrbIcon } from "./TouhouMotifs"

interface IconProps {
	className?: string
}

const RED = "#C92B3B"
const RED_FILL = "#D12B3D"
const PAPER = "#FFF8EE"
const INK = "#3A232C"
const GOLD = "#E5B24C"

const GEAR_PATH =
	"M18.7,10.34 L21.86,10.36 L21.86,13.64 L18.7,13.66 L17.91,15.56 L20.14,17.81 L17.81,20.14 L15.56,17.91 L13.66,18.7 L13.64,21.86 L10.36,21.86 L10.34,18.7 L8.44,17.91 L6.19,20.14 L3.86,17.81 L6.09,15.56 L5.3,13.66 L2.14,13.64 L2.14,10.36 L5.3,10.34 L6.09,8.44 L3.86,6.19 L6.19,3.86 L8.44,6.09 L10.34,5.3 L10.36,2.14 L13.64,2.14 L13.66,5.3 L15.56,6.09 L17.81,3.86 L20.14,6.19 L17.91,8.44 Z"

export const EraSendIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M21.5 3 L2.8 10.6 L9.8 13.6 L12.8 20.8 Z"
			fill={RED_FILL}
			stroke="#8E1624"
			strokeLinejoin="round"
			strokeWidth="1.2"
		/>
		<path d="M9.8 13.6 L21.5 3" stroke={PAPER} strokeWidth="1.8" />
	</svg>
)

export const EraSparkleIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M10.5 3 L13.1 10.4 L20.5 13 L13.1 15.6 L10.5 23 L7.9 15.6 L0.5 13 L7.9 10.4 Z"
			fill="#F2C44D"
			stroke="#A86F10"
			strokeLinejoin="round"
			strokeWidth="1.1"
			transform="translate(1 -0.5) scale(0.92)"
		/>
		<path d="M18.8 1.5 L20 4.4 L23 5.6 L20 6.8 L18.8 9.7 L17.6 6.8 L14.6 5.6 L17.6 4.4 Z" fill={RED_FILL} />
	</svg>
)

export const EraContextIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<circle cx="12" cy="12" fill={PAPER} r="10" stroke={GOLD} strokeWidth="2.4" />
		<circle cx="12" cy="12" fill="none" r="8.2" stroke={RED} strokeWidth="1.4" />
		<text fill={RED} fontFamily="Arial, sans-serif" fontSize="13.5" fontWeight="bold" textAnchor="middle" x="12" y="16.4">
			@
		</text>
	</svg>
)

export const EraPlusOfudaIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill={PAPER} height="19" rx="2.5" stroke={RED} strokeWidth="2" width="15" x="4.5" y="2.5" />
		<path d="M12 7.4v9.2M7.4 12h9.2" stroke={RED} strokeLinecap="round" strokeWidth="2.4" />
	</svg>
)

export const EraEditBrushIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path d="M19.5 4.5 L11 13" stroke="#7A3B26" strokeLinecap="round" strokeWidth="4" />
		<path
			d="M11.6 11.4 L8.5 17.8 L4.2 19.5 L5.8 15.2 Z"
			fill={RED_FILL}
			stroke="#8E1624"
			strokeLinejoin="round"
			strokeWidth="1.2"
		/>
		<path d="M3 21h15" stroke={RED} strokeLinecap="round" strokeWidth="2" />
	</svg>
)

export const EraDeleteIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill={PAPER} height="18" rx="2" stroke={RED} strokeWidth="2.2" width="14" x="5" y="3" />
		<path d="M8.6 12h6.8" stroke={RED} strokeLinecap="round" strokeWidth="2.8" />
	</svg>
)

export const EraNewFileIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path d="M6 3h8l4 4v14H6Z" fill={PAPER} stroke={RED} strokeLinejoin="round" strokeWidth="2" />
		<path d="M14 3v4h4" fill="none" stroke={RED} strokeWidth="1.6" />
		<path d="M12 10.2v6.6M8.7 13.5h6.6" stroke={RED} strokeLinecap="round" strokeWidth="2.2" />
	</svg>
)

export const EraReadFileIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill={PAPER} height="18.4" rx="2" stroke={RED} strokeWidth="2.1" width="14" x="5" y="2.8" />
		<path d="M8.4 8.6h7.2M8.4 12.2h7.2M8.4 15.8h4.8" stroke={INK} strokeLinecap="round" strokeWidth="1.9" />
	</svg>
)

export const EraFolderIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M3 7.2A1.7 1.7 0 0 1 4.7 5.5H10l2 2h7.3A1.7 1.7 0 0 1 21 9.2v8.1a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 17.3Z"
			fill="#FFF0DC"
			stroke={RED}
			strokeLinejoin="round"
			strokeWidth="2"
		/>
		<path d="M4.5 8.2h6.2" stroke={RED} strokeLinecap="round" strokeWidth="1.8" />
	</svg>
)

export const EraFolderListIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M3 8A1.7 1.7 0 0 1 4.7 6.3H10l2 2h7.3A1.7 1.7 0 0 1 21 10v8.3a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 18.3Z"
			fill="#FFF0DC"
			stroke={RED}
			strokeLinejoin="round"
			strokeWidth="2"
		/>
		<circle cx="8.5" cy="14" fill={RED} r="1.2" />
		<circle cx="12" cy="14" fill={RED} r="1.2" />
		<circle cx="15.5" cy="14" fill={RED} r="1.2" />
	</svg>
)

export const EraSearchIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<circle cx="10.3" cy="10.3" fill={PAPER} r="7" stroke={RED} strokeWidth="2.5" />
		<path d="M10.3 5.8 A4.5 4.5 0 0 1 10.3 14.8 A2.25 2.25 0 0 1 10.3 10.3 A2.25 2.25 0 0 0 10.3 5.8 Z" fill="#E04355" />
		<path d="M15.4 15.4 L20.6 20.6" stroke={INK} strokeLinecap="round" strokeWidth="3.1" />
	</svg>
)

export const EraTerminalIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill="#2B1D24" height="15.6" rx="2.5" stroke={RED} strokeWidth="2.1" width="19" x="2.5" y="4.2" />
		<path
			d="M6.3 9l3.4 3-3.4 3M12.2 15h4.2"
			fill="none"
			stroke={PAPER}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
		/>
	</svg>
)

export const EraCodeIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M8.4 7.4 3.8 12l4.6 4.6M15.6 7.4l4.6 4.6-4.6 4.6"
			fill="none"
			stroke={RED}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2.6"
		/>
		<path d="M13.8 5.5 10.2 18.5" stroke="#D99C32" strokeLinecap="round" strokeWidth="2.3" />
	</svg>
)

export const EraLinkIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M10.2 13.8a4.6 4.6 0 0 0 6.5 0l3-3a4.6 4.6 0 0 0-6.5-6.5l-1.3 1.3"
			fill="none"
			stroke={RED}
			strokeLinecap="round"
			strokeWidth="2.4"
		/>
		<path
			d="M13.8 10.2a4.6 4.6 0 0 0-6.5 0l-3 3a4.6 4.6 0 0 0 6.5 6.5l1.3-1.3"
			fill="none"
			stroke="#D99C32"
			strokeLinecap="round"
			strokeWidth="2.4"
		/>
	</svg>
)

export const EraSkillIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M8 14.5C5.2 12.6 5 7.2 8.2 5C10.3 3.6 13.7 3.6 15.8 5C19 7.2 18.8 12.6 16 14.5Z"
			fill="#FFF2C4"
			stroke="#B87B14"
			strokeLinejoin="round"
			strokeWidth="1.9"
		/>
		<path d="M9 18h6M10.2 20.8h3.6" stroke="#B87B14" strokeLinecap="round" strokeWidth="2" />
		<path d="M12 7.2 12.8 9.7 15.3 10.5 12.8 11.3 12 13.8 11.2 11.3 8.7 10.5 11.2 9.7Z" fill={RED_FILL} />
	</svg>
)

export const EraRunIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<circle cx="12" cy="12" fill={RED_FILL} r="9.8" stroke={GOLD} strokeWidth="1.8" />
		<path d="M9.6 7.8 16.8 12l-7.2 4.2Z" fill={PAPER} />
	</svg>
)

export const EraWrenchStarIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M15.5 3.5A5 5 0 0 0 9.8 10.6L3.5 16.9 7.1 20.5l6.3-6.3A5 5 0 0 0 20.5 8.5l-3 3-2.4-2.4 3-3.6Z"
			fill="#FFF0DC"
			stroke={RED}
			strokeLinejoin="round"
			strokeWidth="1.9"
		/>
	</svg>
)

export const EraExternalIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path d="M10 5H4v15h15v-6" fill="none" stroke={RED} strokeLinecap="round" strokeWidth="2.2" />
		<path
			d="M14 3.5h6.5V10M20.5 3.5 11 13"
			fill="none"
			stroke="#D99C32"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2.4"
		/>
	</svg>
)

export const EraSlidersIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path d="M4 7h16M4 12h16M4 17h16" stroke={RED} strokeLinecap="round" strokeWidth="2.2" />
		<rect fill="#F2C44D" height="5" rx="1" stroke="#8E1624" strokeWidth="1.3" width="5" x="12.5" y="4.5" />
		<rect fill="#F2C44D" height="5" rx="1" stroke="#8E1624" strokeWidth="1.3" width="5" x="5.5" y="9.5" />
		<rect fill="#F2C44D" height="5" rx="1" stroke="#8E1624" strokeWidth="1.3" width="5" x="10.5" y="14.5" />
	</svg>
)

export const EraBookIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M12 6C9.2 4.1 5.4 4.1 3 5.5v13.6c2.4-1.4 6.2-1.4 9 .5 2.8-1.9 6.6-1.9 9-.5V5.5C18.6 4.1 14.8 4.1 12 6Z"
			fill={PAPER}
			stroke={RED}
			strokeLinejoin="round"
			strokeWidth="2"
		/>
		<path d="M12 6v13.6" stroke={RED} strokeWidth="1.6" />
		<circle cx="7.4" cy="11" fill={RED_FILL} r="1.7" />
	</svg>
)

export const EraCheckSealIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<circle cx="12" cy="12" fill={PAPER} r="9.4" stroke={RED} strokeWidth="2.2" />
		<circle cx="12" cy="12" fill="none" r="7.2" stroke={GOLD} strokeWidth="1" />
		<path
			d="M7.8 12.2l2.8 2.8 5.8-6"
			fill="none"
			stroke={RED}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2.6"
		/>
	</svg>
)

export const EraLibraryIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill={PAPER} height="15.2" rx="1" stroke={RED} strokeWidth="1.8" width="5" x="3.2" y="4.8" />
		<rect fill="#FFF0DC" height="16.8" rx="1" stroke={RED} strokeWidth="1.8" width="5" x="9.6" y="3.2" />
		<rect fill={PAPER} height="14.2" rx="1" stroke={RED} strokeWidth="1.8" width="4.8" x="16" y="5.8" />
		<path d="M5.7 8v9M12.1 6.5v10M18.4 9v8" stroke={GOLD} strokeLinecap="round" strokeWidth="1.5" />
	</svg>
)

export const EraStarGearIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path d={GEAR_PATH} fill={RED_FILL} stroke="#8E1624" strokeLinejoin="round" strokeWidth="1.2" />
		<path d="M12 7.6 13.2 10.2 16.1 10.6 14 12.6 14.5 15.5 12 14.1 9.5 15.5 10 12.6 7.9 10.6 10.8 10.2Z" fill={PAPER} />
	</svg>
)

export const EraMemoryOrbIcon = YinYangOrbIcon

export const EraInfoIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<circle cx="12" cy="12" fill={PAPER} r="9.4" stroke={GOLD} strokeWidth="2.6" />
		<circle cx="12" cy="7.6" fill={RED} r="1.5" />
		<path d="M12 11.2v5.6" stroke={RED} strokeLinecap="round" strokeWidth="2.7" />
	</svg>
)

export const EraBugIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<path
			d="M7.2 9.5 4.5 9M6.6 12.5H3.8M7.2 15.5 4.5 16.5M16.8 9.5l2.7-.5M17.4 12.5h2.8M16.8 15.5l2.7 1M9.8 6.2 8.5 4M14.2 6.2 15.5 4"
			fill="none"
			stroke={RED_FILL}
			strokeLinecap="round"
			strokeWidth="1.7"
		/>
		<ellipse cx="12" cy="12.8" fill={RED_FILL} rx="5.2" ry="6.2" stroke="#5E1020" strokeWidth="1.6" />
		<circle cx="12" cy="7.2" fill={INK} r="2.6" />
		<path d="M12 7.5v11" stroke="#F2C44D" strokeWidth="1.5" />
	</svg>
)

/**
 * era harness 东方Project 小图标组：御札、御札脚本图标、迷你八卦炉顾问图标。
 * 固定红白与封魔金配色，在深色与浅色皮肤下均清晰可读。
 */
interface IconProps {
	className?: string
}

export const EraMark = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} fill="none" viewBox="0 0 20 22" xmlns="http://www.w3.org/2000/svg">
		<path d="M2.5 4.5 Q5.5 1 10 3.6 Q14.5 1 17.5 4.5 Q14.2 6.2 10 4.9 Q5.8 6.2 2.5 4.5Z" fill="var(--era-accent, #d12b3d)" />
		<rect fill="#fff8ee" height="14.5" rx="2" stroke="#c92b3b" strokeWidth="1.5" width="12" x="4" y="5.5" />
		<path d="M8 9v7.5M8 9h4M8 12.8h3M8 16.5h4" stroke="#c92b3b" strokeLinecap="round" strokeWidth="1.4" />
	</svg>
)

export const EraOfudaIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill="#FFF8EE" height="18.4" rx="2" stroke="#C92B3B" strokeWidth="2" width="14" x="5" y="2.8" />
		<path d="M8.4 8.4h7.2M8.4 12h7.2M8.4 15.6h4.8" stroke="#C92B3B" strokeLinecap="round" strokeWidth="1.9" />
	</svg>
)

export const EraAdvisorIcon = ({ className }: IconProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<polygon
			fill="#E5B24C"
			points="12,2 19,5 22,12 19,19 12,22 5,19 2,12 5,5"
			stroke="#7D5110"
			strokeLinejoin="round"
			strokeWidth="1.8"
		/>
		<circle cx="12" cy="12" fill="#2B2236" r="6" />
		<path d="M12 7.6 13.2 10.8 16.5 12 13.2 13.2 12 16.4 10.8 13.2 7.5 12 10.8 10.8Z" fill="#FFD966" />
	</svg>
)

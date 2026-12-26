/**
 * 东方Project 角色级原创 SVG 复刻纹章（参考官方立绘造型二次创作，非官方素材直接搬运，无版权与位图水印问题）：
 * - 灵梦：翼缘带白色锯齿褶皱花边的大红蝴蝶结与双长飘带、多股「之」字折白纸垂御币（深棕木柄）、扇形三张朱边符文御札、红白太极阴阳玉；
 * - 魔理沙：软塌弯尖黑帽身、帽底一圈白色荷叶褶皱帽带、左前方巨大白色蝴蝶结与垂带、白滚边宽帽檐，配迷你八卦炉与五角星弹。
 */
import { useId } from "react"

interface MotifProps {
	className?: string
}

function useSvgUid(): string {
	return useId().replace(/[^a-zA-Z0-9_-]/g, "")
}

// 标准太极 S 曲线（半径 24）：右半外圆 + 下左凸小圆 + 上左凹小圆
const TAIJI_RED = "M0,-24 A24,24 0 0,1 0,24 A12,12 0 0,1 0,0 A12,12 0 0,0 0,-24 Z"

function starPoints(cx: number, cy: number, outer: number, inner: number, points = 5): string {
	const coords: string[] = []
	const total = points * 2
	for (let i = 0; i < total; i++) {
		const radius = i % 2 === 0 ? outer : inner
		const angle = (Math.PI * i) / points - Math.PI / 2
		coords.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`)
	}
	return coords.join(" ")
}

/** 「之」字折叠纸垂（shide）：等宽左右交替折带 + 折痕线 */
function shideStrip(w = 7, stepY = 9.5, amp = 3.8, folds = 4) {
	const left = Array.from({ length: folds + 1 }, (_, i) => [(i % 2 === 0 ? -amp : amp).toFixed(1), (-i * stepY).toFixed(1)])
	const right = left.map(([x, y]) => [(Number(x) + w).toFixed(1), y]).reverse()
	const d = `M${[...left, ...right].map(([x, y]) => `${x},${y}`).join(" L")} Z`
	const creases = left
		.slice(1, -1)
		.map(([x, y]) => `M${x},${y} L${Number(x) + w},${y}`)
		.join(" ")
	return { d, creases }
}

const SHIDE_GEOM = shideStrip()
const SHIDE_FAN = [
	{ angle: -34, scale: 0.88 },
	{ angle: -17, scale: 0.96 },
	{ angle: 0, scale: 1.04 },
	{ angle: 17, scale: 0.96 },
	{ angle: 34, scale: 0.88 },
]

export const YinYangOrbIcon = ({ className }: MotifProps) => (
	<svg aria-hidden="true" className={className} viewBox="-20 -20 40 40" xmlns="http://www.w3.org/2000/svg">
		<circle cx="0" cy="0" fill="#fff8f0" r="16" />
		<path d={TAIJI_RED} fill="#d62f40" transform="scale(0.6667)" />
		<circle cx="0" cy="-8" fill="#d62f40" r="2.5" />
		<circle cx="0" cy="8" fill="#fff8f0" r="2.5" />
		<circle cx="0" cy="0" fill="none" r="16.8" stroke="#e5b24c" strokeWidth="2.4" />
		<circle cx="0" cy="0" fill="none" r="18.4" stroke="#8f5e12" strokeOpacity="0.45" strokeWidth="0.8" />
		<ellipse cx="-5.5" cy="-6.5" fill="#ffffff" opacity="0.4" rx="3.2" ry="1.8" transform="rotate(-30 -5.5 -6.5)" />
	</svg>
)

export const GoheiIcon = ({ className }: MotifProps) => (
	<svg aria-hidden="true" className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
		<rect fill="currentColor" height="14" rx="0.8" width="2.4" x="10.8" y="8" />
		<path d="M12 8l-3-4 2-2 2 1 2-2 1 3-2 4Z" fill="currentColor" />
	</svg>
)

const TaijiOrbGroup = ({ x, y, r }: { x: number; y: number; r: number }) => (
	<g transform={`translate(${x} ${y}) scale(${r / 24})`}>
		<circle cx="0" cy="0" fill="#fff8f0" r="24" />
		<path d={TAIJI_RED} fill="#d62f40" />
		<circle cx="0" cy="-12" fill="#d62f40" r="4.6" />
		<circle cx="0" cy="12" fill="#fff8f0" r="4.6" />
		<circle cx="0" cy="0" fill="none" r="25.4" stroke="#e5b24c" strokeWidth="2.8" />
		<circle cx="0" cy="0" fill="none" r="27.8" stroke="#a8741c" strokeOpacity="0.7" strokeWidth="1" />
		<ellipse cx="-8" cy="-9.5" fill="#ffffff" opacity="0.42" rx="5" ry="2.8" transform="rotate(-32 -8 -9.5)" />
	</g>
)

export const ReimuEmblem = ({ className }: MotifProps) => {
	const bowRedId = `rm-bow-red-${useSvgUid()}`
	return (
		<svg
			aria-label="博丽灵梦 · 大蝴蝶结与御币阴阳玉"
			className={className}
			role="img"
			viewBox="0 0 220 220"
			xmlns="http://www.w3.org/2000/svg">
			<defs>
				<linearGradient id={bowRedId} x1="0" x2="0" y1="0" y2="1">
					<stop offset="0%" stopColor="#f04b59" />
					<stop offset="100%" stopColor="#cc283b" />
				</linearGradient>
			</defs>
			<circle cx="110" cy="114" fill="none" r="101" stroke="#e5b24c" strokeOpacity="0.6" strokeWidth="1.3" />
			<circle cx="110" cy="114" fill="none" r="94" stroke="#d93b48" strokeOpacity="0.35" strokeWidth="1" />

			<path
				d="M100 50 C78 58 52 68 24 60 L31 68 L27 75 C56 82 82 72 104 60 Z"
				fill="#c9263a"
				stroke="#8e1624"
				strokeLinejoin="round"
				strokeWidth="1.6"
			/>
			<path
				d="M120 50 C146 44 170 32 192 22 L186 33 L192 38 C168 52 146 62 116 60 Z"
				fill="#d62d40"
				stroke="#8e1624"
				strokeLinejoin="round"
				strokeWidth="1.6"
			/>

			<path
				d="M40 22 Q28 27 35 35 Q24 41 33 49 Q23 56 34 63 Q27 72 48 76 L56 69 L48 24 Z"
				fill="#fffaf6"
				stroke="#cfc4d4"
				strokeWidth="1.2"
			/>
			<path
				d="M180 22 Q192 27 185 35 Q196 41 187 49 Q197 56 186 63 Q193 72 172 76 L164 69 L172 24 Z"
				fill="#fffaf6"
				stroke="#cfc4d4"
				strokeWidth="1.2"
			/>

			<path
				d="M107 53 C90 31 60 22 42 26 C46 35 44 41 47 47 C44 54 48 62 53 68 C74 71 96 65 107 61 Z"
				fill={`url(#${bowRedId})`}
				stroke="#961a29"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
			<path
				d="M113 53 C130 31 160 22 178 26 C174 35 176 41 173 47 C176 54 172 62 167 68 C146 71 124 65 113 61 Z"
				fill={`url(#${bowRedId})`}
				stroke="#961a29"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
			<path
				d="M98 56 C82 49 63 45 49 47 M122 56 C138 49 157 45 171 47"
				fill="none"
				stroke="#a81e2d"
				strokeLinecap="round"
				strokeOpacity="0.65"
				strokeWidth="2"
			/>
			<path
				d="M95 45 C81 35 63 30 50 32 M125 45 C139 35 157 30 170 32"
				fill="none"
				stroke="#ff8b96"
				strokeLinecap="round"
				strokeOpacity="0.7"
				strokeWidth="2"
			/>
			<rect fill="#cf2b3e" height="20" rx="5" stroke="#8e1624" strokeWidth="2" width="18" x="101" y="45" />

			<g transform="translate(56 102) rotate(-18)">
				{SHIDE_FAN.map(({ angle, scale }) => (
					<g key={angle} transform={`rotate(${angle}) scale(${scale})`}>
						<path d={SHIDE_GEOM.d} fill="#fffcf8" stroke="#b9aebb" strokeLinejoin="round" strokeWidth="0.9" />
						<path d={SHIDE_GEOM.creases} fill="none" stroke="#cfc6d2" strokeWidth="0.7" />
					</g>
				))}
				<rect fill="#a94434" height="92" rx="2" stroke="#59231b" strokeWidth="1.6" width="10" x="-5" y="-2" />
				<rect fill="#e5b24c" height="6" rx="1" stroke="#8f5e12" strokeWidth="1" width="11.2" x="-5.6" y="-2" />
				<rect fill="#3b2730" height="22" rx="1.5" width="10.4" x="-5.2" y="64" />
			</g>

			{[-22, 20].map((deg, i) => (
				<g key={deg} transform={`translate(${i === 0 ? 122 : 134} 132) rotate(${deg}) translate(-21 -40)`}>
					<rect fill="#f8ecd9" height="80" rx="5" stroke="#c92b3b" strokeWidth="2.6" width="42" />
					<path
						d="M13 16h16l-5 8h11l-13 9h14M12 46h18M15 54h12M13 62h16"
						fill="none"
						stroke="#c92b3b"
						strokeLinecap="round"
						strokeWidth="2.4"
					/>
				</g>
			))}
			<g transform="translate(120 134)">
				<rect fill="#fff8ee" height="84" rx="5" stroke="#c92b3b" strokeWidth="3" width="46" x="-23" y="-42" />
				<rect fill="none" height="74" rx="2.5" stroke="#eb9aa4" strokeWidth="1.1" width="36" x="-18" y="-37" />
				<polygon fill="#d42c3d" points={starPoints(0, -15, 13, 5.6, 5)} />
				<path
					d="M-11 5h22M-7 13h14M-12 21h24M-8 28h16"
					fill="none"
					stroke="#c92b3b"
					strokeLinecap="round"
					strokeWidth="2.8"
				/>
			</g>

			<TaijiOrbGroup r={23} x={168} y={170} />

			<path d="M182 96l2.2 6 6 2.2-6 2.2-2.2 6-2.2-6-6-2.2 6-2.2Z" fill="#f2c14e" />
			<path d="M38 148l1.8 4.8 4.8 1.8-4.8 1.8-1.8 4.8-1.8-4.8-4.8-1.8 4.8-1.8Z" fill="#e04355" />
		</svg>
	)
}

export const MarisaEmblem = ({ className }: MotifProps) => {
	const coneId = `mr-hat-cone-${useSvgUid()}`
	const whiteBowId = `mr-white-bow-${useSvgUid()}`
	return (
		<svg
			aria-label="雾雨魔理沙 · 女巫帽与迷你八卦炉"
			className={className}
			role="img"
			viewBox="0 0 220 220"
			xmlns="http://www.w3.org/2000/svg">
			<defs>
				<linearGradient id={coneId} x1="0" x2="1" y1="0" y2="0.4">
					<stop offset="0%" stopColor="#3d384c" />
					<stop offset="55%" stopColor="#282433" />
					<stop offset="100%" stopColor="#17141f" />
				</linearGradient>
				<linearGradient id={whiteBowId} x1="0" x2="0" y1="0" y2="1">
					<stop offset="0%" stopColor="#ffffff" />
					<stop offset="100%" stopColor="#e6e0ef" />
				</linearGradient>
			</defs>
			<circle cx="110" cy="114" fill="none" r="101" stroke="#f0c44d" strokeOpacity="0.55" strokeWidth="1.4" />
			<circle
				cx="110"
				cy="114"
				fill="none"
				r="93"
				stroke="#b594f8"
				strokeDasharray="5 4"
				strokeOpacity="0.5"
				strokeWidth="1.2"
			/>

			<g transform="rotate(-6 110 96)">
				{/* 帽檐（白滚边勾勒外轮廓，深黑紫盘面） */}
				<ellipse cx="110" cy="113" fill="#252130" rx="92" ry="17" stroke="#c9c2d8" strokeWidth="2.4" />
				<ellipse cx="110" cy="112" fill="#2d283b" rx="89" ry="14" />

				{/* 帽身：修长弯曲下垂尖顶向右后方弯钩，浅紫灰描边让黑帽在深色背景上清晰立体 */}
				<path
					d="M58 111 C64 80 82 46 116 26 C138 14 164 20 184 46 C168 37 154 39 148 49 C156 68 162 90 162 111 Z"
					fill={`url(#${coneId})`}
					stroke="#8e85a8"
					strokeLinejoin="round"
					strokeWidth="2.4"
				/>
				<path
					d="M73 96 C81 70 96 48 120 33"
					fill="none"
					stroke="#6e668a"
					strokeLinecap="round"
					strokeOpacity="0.75"
					strokeWidth="2.6"
				/>

				{/* 帽底白色荷叶褶皱帽带 */}
				<path
					d="M59 95 Q68 87 77 95 Q86 87 95 95 Q104 87 113 95 Q122 87 131 95 Q140 87 149 95 Q156 90 162 96 L163 108 C132 114 90 114 57 108 Z"
					fill="#faf8fc"
					stroke="#bdb3cc"
					strokeWidth="1.3"
				/>

				{/* 蝴蝶结白色短垂带（收在帽檐上方，不穿出下沿） */}
				<path
					d="M92 97 L82 118 L87 115 L90 119 L100 99 Z"
					fill="#efeaf6"
					stroke="#a59bb5"
					strokeLinejoin="round"
					strokeWidth="1.2"
				/>
				<path
					d="M99 98 L108 118 L103 115 L100 119 L94 100 Z"
					fill="#f7f4fb"
					stroke="#a59bb5"
					strokeLinejoin="round"
					strokeWidth="1.2"
				/>

				{/* 硕大白色蝴蝶结（左前位） */}
				<path
					d="M94 90 C78 70 54 62 46 72 C39 81 49 101 64 103 C76 105 88 98 94 94 Z"
					fill={`url(#${whiteBowId})`}
					stroke="#9e94b0"
					strokeLinejoin="round"
					strokeWidth="1.7"
				/>
				<path
					d="M101 90 C117 69 143 63 151 73 C158 83 146 102 132 103 C119 104 108 97 101 94 Z"
					fill={`url(#${whiteBowId})`}
					stroke="#9e94b0"
					strokeLinejoin="round"
					strokeWidth="1.7"
				/>
				<path
					d="M87 89 C75 82 63 79 54 81 M108 89 C119 81 132 78 142 81"
					fill="none"
					stroke="#cfc7dc"
					strokeLinecap="round"
					strokeWidth="1.6"
				/>
				<rect fill="#ffffff" height="16" rx="4.5" stroke="#9e94b0" strokeWidth="1.6" width="15" x="90" y="82" />
			</g>

			<g transform="translate(102 164)">
				<polygon
					fill="#d99c32"
					points={starPoints(0, 0, 29, 24.2, 8)}
					stroke="#7d5110"
					strokeLinejoin="round"
					strokeWidth="2.2"
					transform="rotate(22.5)"
				/>
				<polygon
					fill="#f4cf6b"
					points={starPoints(0, 0, 23, 19.2, 8)}
					stroke="#b87b1e"
					strokeLinejoin="round"
					strokeWidth="1.2"
					transform="rotate(22.5)"
				/>
				<circle cx="0" cy="0" fill="#2b2236" r="12.5" stroke="#9c6d12" strokeWidth="1.4" />
				<polygon fill="#ffdf6e" points={starPoints(0, 0, 9.5, 4.2, 5)} />
				<circle cx="0" cy="-20" fill="#7d5110" r="1.6" />
				<circle cx="0" cy="20" fill="#7d5110" r="1.6" />
				<circle cx="-20" cy="0" fill="#7d5110" r="1.6" />
				<circle cx="20" cy="0" fill="#7d5110" r="1.6" />
			</g>

			<polygon
				fill="#f7cf45"
				points={starPoints(164, 162, 21, 9, 5)}
				stroke="#a86f10"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
			<polygon fill="#f7cf45" points={starPoints(42, 160, 9.5, 4, 5)} stroke="#a86f10" strokeWidth="1.4" />
			<polygon fill="#f7cf45" points={starPoints(184, 118, 7.5, 3.2, 5)} stroke="#a86f10" strokeWidth="1.2" />
			<path d="M176 20l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2Z" fill="#b594f8" />
		</svg>
	)
}

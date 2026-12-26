import type { ExtensionMessage } from "@shared/ExtensionMessage"
import { ResetStateRequest } from "@shared/proto/cline/state"
import { type ComponentType, useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useEvent } from "react-use"
import {
	EraBookIcon,
	EraBugIcon,
	EraCheckSealIcon,
	EraInfoIcon,
	EraLibraryIcon,
	EraMemoryOrbIcon,
	EraSlidersIcon,
	EraStarGearIcon,
	EraTerminalIcon,
} from "@/assets/TouhouUiIcons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { StateServiceClient } from "@/services/grpc-client"
import { Tab, TabContent, TabList, TabTrigger } from "../common/Tab"
import ViewHeader from "../common/ViewHeader"
import GuideSection from "../guide/GuideSection"
import SectionHeader from "./SectionHeader"
import AboutSection from "./sections/AboutSection"
import ApiConfigurationSection from "./sections/ApiConfigurationSection"
import DebugSection from "./sections/DebugSection"
import FeatureSettingsSection from "./sections/FeatureSettingsSection"
import GeneralSettingsSection from "./sections/GeneralSettingsSection"
import KnowledgeBaseSection from "./sections/KnowledgeBaseSection"
import MemorySettingsSection from "./sections/MemorySettingsSection"
import TerminalSettingsSection from "./sections/TerminalSettingsSection"

const IS_DEV = process.env.IS_DEV

// Tab definitions
type SettingsTabID = "api-config" | "guide" | "features" | "knowledge" | "terminal" | "general" | "memory" | "about" | "debug"
interface SettingsTab {
	id: SettingsTabID
	name: string
	tooltipText: string
	headerText: string
	icon: ComponentType<{ className?: string }>
	hidden?: () => boolean
}

export const SETTINGS_TABS: SettingsTab[] = [
	{
		id: "api-config",
		name: "API Configuration",
		tooltipText: "API Configuration",
		headerText: "API Configuration",
		icon: EraSlidersIcon,
	},
	{
		id: "guide",
		name: "新手引导",
		tooltipText: "新手引导",
		headerText: "新手引导",
		icon: EraBookIcon,
	},
	{
		id: "features",
		name: "Features",
		tooltipText: "Feature Settings",
		headerText: "Feature Settings",
		icon: EraCheckSealIcon,
	},
	{
		id: "knowledge",
		name: "专属知识库",
		tooltipText: "专属知识库",
		headerText: "专属知识库",
		icon: EraLibraryIcon,
	},
	{
		id: "terminal",
		name: "Terminal",
		tooltipText: "Terminal Settings",
		headerText: "Terminal Settings",
		icon: EraTerminalIcon,
	},
	{
		id: "general",
		name: "General",
		tooltipText: "General Settings",
		headerText: "General Settings",
		icon: EraStarGearIcon,
	},
	{
		id: "memory",
		name: "Memory",
		tooltipText: "Global memory",
		headerText: "Global memory",
		icon: EraMemoryOrbIcon,
	},
	{
		id: "about",
		name: "About",
		tooltipText: "About era harness",
		headerText: "About",
		icon: EraInfoIcon,
	},
	// Only show in dev mode
	{
		id: "debug",
		name: "Debug",
		tooltipText: "Debug Tools",
		headerText: "Debug",
		icon: EraBugIcon,
		hidden: () => !IS_DEV,
	},
]

type SettingsViewProps = {
	onDone: () => void
	targetSection?: string
}

// Helper to convert kebab-case tab id to camelCase for i18n keys
const tabIdToCamel = (id: string) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase())

// Helper to render section header - moved outside component for better performance
const renderSectionHeader = (tabId: string, t: (key: string) => string) => {
	const tab = SETTINGS_TABS.find((t) => t.id === tabId)
	if (!tab) {
		return null
	}

	const headerKey = `settings.tabs.${tabIdToCamel(tabId)}Header` as string
	return (
		<SectionHeader>
			<div className="flex items-center gap-2">
				<tab.icon className="size-4 shrink-0" />
				<div>{t(headerKey)}</div>
			</div>
		</SectionHeader>
	)
}

const SettingsView = ({ onDone, targetSection }: SettingsViewProps) => {
	const { t } = useTranslation("settings")
	// Memoize to avoid recreation
	const TAB_CONTENT_MAP: Record<SettingsTabID, React.FC<any>> = useMemo(
		() => ({
			"api-config": ApiConfigurationSection,
			guide: GuideSection,
			general: GeneralSettingsSection,
			features: FeatureSettingsSection,
			knowledge: KnowledgeBaseSection,
			terminal: TerminalSettingsSection,
			memory: MemorySettingsSection,
			about: AboutSection,
			debug: DebugSection,
		}),
		[],
	) // Empty deps - these imports never change

	const { version, environment, settingsInitialModelTab } = useExtensionState()

	const [activeTab, setActiveTab] = useState<string>(targetSection || SETTINGS_TABS[0].id)

	// Optimized message handler with early returns
	const handleMessage = useCallback((event: MessageEvent) => {
		const message: ExtensionMessage = event.data
		if (message.type !== "grpc_response") {
			return
		}

		const grpcMessage = message.grpc_response?.message
		if (grpcMessage?.key !== "scrollToSettings") {
			return
		}

		const tabId = grpcMessage.value
		if (!tabId) {
			return
		}

		// Check if valid tab ID
		if (SETTINGS_TABS.some((tab) => tab.id === tabId)) {
			setActiveTab(tabId)
			return
		}

		// Fallback to element scrolling
		requestAnimationFrame(() => {
			const element = document.getElementById(tabId)
			if (!element) {
				return
			}

			element.scrollIntoView({ behavior: "smooth" })
			element.style.transition = "background-color 0.5s ease"
			element.style.backgroundColor = "var(--vscode-textPreformat-background)"

			setTimeout(() => {
				element.style.backgroundColor = "transparent"
			}, 1200)
		})
	}, [])

	useEvent("message", handleMessage)

	// Memoized reset state handler
	const handleResetState = useCallback(async (resetGlobalState?: boolean) => {
		try {
			await StateServiceClient.resetState(ResetStateRequest.create({ global: resetGlobalState }))
		} catch (error) {
			console.error("Failed to reset state:", error)
		}
	}, [])

	// Update active tab when targetSection changes
	useEffect(() => {
		if (targetSection) {
			setActiveTab(targetSection)
		}
	}, [targetSection])

	// Memoized tab item renderer
	const renderTabItem = useCallback(
		(tab: (typeof SETTINGS_TABS)[0]) => {
			return (
				<TabTrigger className="flex justify-baseline" data-testid={`tab-${tab.id}`} key={tab.id} value={tab.id}>
					<Tooltip key={tab.id}>
						<TooltipTrigger>
							<div
								className={cn(
									"whitespace-nowrap overflow-hidden h-12 sm:py-3 box-border flex items-center border-l-2 border-transparent text-foreground opacity-70 bg-transparent hover:bg-list-hover p-4 cursor-pointer gap-2",
									{
										"opacity-100 border-l-2 border-l-foreground border-t-0 border-r-0 border-b-0 bg-selection":
											activeTab === tab.id,
									},
								)}>
								<tab.icon className="w-4 h-4" />
								<span className="hidden sm:block">{t(`settings.tabs.${tabIdToCamel(tab.id)}`)}</span>
							</div>
						</TooltipTrigger>
						<TooltipContent side="right">{t(`settings.tabs.${tabIdToCamel(tab.id)}Tooltip`)}</TooltipContent>
					</Tooltip>
				</TabTrigger>
			)
		},
		[activeTab, t],
	)

	// Memoized active content component
	const ActiveContent = useMemo(() => {
		const Component = TAB_CONTENT_MAP[activeTab as keyof typeof TAB_CONTENT_MAP]
		if (!Component) {
			return null
		}

		// Special props for specific components
		const props: any = { renderSectionHeader: (tabId: string) => renderSectionHeader(tabId, t) }
		if (activeTab === "debug") {
			props.onResetState = handleResetState
		} else if (activeTab === "about") {
			props.version = version
		} else if (activeTab === "api-config") {
			props.initialModelTab = settingsInitialModelTab
		}

		return <Component {...props} />
	}, [activeTab, handleResetState, settingsInitialModelTab, version, t, TAB_CONTENT_MAP])

	return (
		<Tab>
			<ViewHeader environment={environment} onDone={onDone} title={t("settings.title")} />

			<div className="flex flex-1 overflow-hidden">
				<TabList
					className="shrink-0 flex flex-col overflow-y-auto border-r border-sidebar-background"
					onValueChange={setActiveTab}
					value={activeTab}>
					{SETTINGS_TABS.filter((tab) => !tab.hidden?.()).map(renderTabItem)}
				</TabList>

				{/* KB 08 #236：整页滚的唯一主滚动容器。免费池页不再有 h-full / flex-1 / min-h-0
			    高度链，模型池表格只按保底行数限高、内滚条仅在该区域生效；从这里往下滚
			    能连续经过模型池 → 辅助模型区，中间无断点。非 free 页行为零变化。 */}
				<TabContent className="flex-1 overflow-auto">{ActiveContent}</TabContent>
			</div>
		</Tab>
	)
}

export default SettingsView

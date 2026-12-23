import { AutoApprovalSettings } from "@shared/AutoApprovalSettings"
import { useCallback, useEffect, useRef, useState } from "react"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { applyIdentityAutoApproval } from "./applyIdentityPreset"
import {
	clearIdentitySkipNextPrompt,
	consumeIdentitySkipNextPrompt,
	getIdentityMode,
	IdentityMode,
	readAskOnNew,
	readStoredIdentityMode,
	storeAskOnNew,
	storeIdentityMode,
} from "./identity"

/**
 * 身份状态：当前模式、选择弹窗开关、「新对话是否询问」开关。
 *
 * messageCount 用于判断是否是新对话：归零即视为新会话，
 * 此时按用户偏好自动弹出一次身份选择。
 */
export function useIdentity(messageCount: number, didHydrate: boolean) {
	const { autoApprovalSettings } = useExtensionState()
	const [mode, setMode] = useState<IdentityMode>(() => readStoredIdentityMode())
	const [isPickerOpen, setPickerOpen] = useState(false)
	const [askOnNew, setAskOnNew] = useState<boolean>(() => readAskOnNew())

	const askedForCurrentTask = useRef(false)
	const previousActionsRef = useRef<AutoApprovalSettings["actions"] | null>(null)

	// 新对话（消息归零）时询问一次；已有对话不打扰。
	// 必须等状态水合完成再判断，否则恢复旧任务时 messageCount 会先短暂为 0 而误弹。
	useEffect(() => {
		if (!didHydrate) {
			return
		}
		if (messageCount > 0) {
			askedForCurrentTask.current = false
			// 已有对话时不消费「引导里刚选过身份」的标记，直接丢弃，避免以后新对话被误跳过
			clearIdentitySkipNextPrompt()
			return
		}
		if (askedForCurrentTask.current) {
			return
		}
		askedForCurrentTask.current = true
		// 首启引导里已经选过身份：这次进入空对话不再重复弹同一个选择框
		if (consumeIdentitySkipNextPrompt()) {
			return
		}
		if (askOnNew) {
			setPickerOpen(true)
		}
	}, [messageCount, askOnNew, didHydrate])

	const selectMode = useCallback(
		async (next: IdentityMode) => {
			setMode(next)
			storeIdentityMode(next)
			previousActionsRef.current = await applyIdentityAutoApproval(next, autoApprovalSettings, previousActionsRef.current)
			setPickerOpen(false)
		},
		[autoApprovalSettings],
	)

	const toggleAskOnNew = useCallback((value: boolean) => {
		setAskOnNew(value)
		storeAskOnNew(value)
	}, [])

	return {
		mode,
		modeDef: getIdentityMode(mode),
		selectMode,
		isPickerOpen,
		openPicker: () => setPickerOpen(true),
		closePicker: () => setPickerOpen(false),
		askOnNew,
		toggleAskOnNew,
	}
}

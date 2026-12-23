import type { AutoApprovalSettings } from "@shared/AutoApprovalSettings"
import { updateAutoApproveSettings } from "@/components/chat/auto-approve-menu/AutoApproveSettingsAPI"
import { getIdentityMode, type IdentityMode } from "./identity"

/** 「权限全开」身份对应的自动批准档位：全部动作打开 */
export const IDENTITY_ALL_ACTIONS_ON: AutoApprovalSettings["actions"] = {
	readFiles: true,
	readFilesExternally: true,
	editFiles: true,
	editFilesExternally: true,
	executeSafeCommands: true,
	executeAllCommands: true,
	useBrowser: true,
	useMcp: true,
}

/**
 * 按身份应用自动批准档位（身份选择器与首启引导共用，避免两处逻辑走样）。
 *
 * @param previousActions 进入「权限全开」之前的批准档位；由调用方保存并在切回时传回
 * @returns 更新后的 previousActions（切回普通身份并恢复成功时为 null）
 */
export async function applyIdentityAutoApproval(
	mode: IdentityMode,
	autoApprovalSettings: AutoApprovalSettings,
	previousActions: AutoApprovalSettings["actions"] | null,
): Promise<AutoApprovalSettings["actions"] | null> {
	const def = getIdentityMode(mode)
	try {
		if (def.autoApproveAll) {
			const saved = previousActions ?? autoApprovalSettings.actions
			await updateAutoApproveSettings({
				...autoApprovalSettings,
				version: (autoApprovalSettings.version ?? 1) + 1,
				actions: IDENTITY_ALL_ACTIONS_ON,
			})
			return saved
		}
		if (previousActions) {
			await updateAutoApproveSettings({
				...autoApprovalSettings,
				version: (autoApprovalSettings.version ?? 1) + 1,
				actions: previousActions,
			})
			return null
		}
	} catch (error) {
		console.error("Failed to apply identity permission preset:", error)
	}
	return previousActions
}

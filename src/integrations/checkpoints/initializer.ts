import type { ICheckpointManager } from "@integrations/checkpoints/types"
import pTimeout from "p-timeout"

/**
 * Ensures a checkpoint manager is initialized, handling both single-root and multi-root implementations.
 * - TaskCheckpointManager exposes `checkpointTrackerCheckAndInit()`
 * - MultiRootCheckpointManager exposes `initialize()`
 */
export async function ensureCheckpointInitialized({
	checkpointManager,
	timeoutMs = 15_000,
	timeoutMessage = "检查点初始化耗时过长。建议在 Git 项目目录中重新打开 era harness，或在设置中关闭检查点功能。",
}: {
	checkpointManager: ICheckpointManager | undefined
	timeoutMs?: number
	timeoutMessage?: string
}): Promise<void> {
	if (!checkpointManager) {
		return
	}
	// TaskCheckpointManager path
	const maybeInit = checkpointManager.checkpointTrackerCheckAndInit
	if (typeof maybeInit === "function") {
		await pTimeout(maybeInit.call(checkpointManager), {
			milliseconds: timeoutMs,
			message: timeoutMessage,
		})
		return
	}

	// MultiRootCheckpointManager path
	const maybeInitialize = checkpointManager.initialize
	if (typeof maybeInitialize === "function") {
		await pTimeout(maybeInitialize.call(checkpointManager), {
			milliseconds: timeoutMs,
			message: timeoutMessage,
		})
	}
}

import { Empty } from "@shared/proto/cline/common"
import { TaskFavoriteRequest } from "@shared/proto/cline/task"
import { Logger } from "@/shared/services/Logger"
import { commitTaskHistoryIntent } from "../../storage/taskHistoryMerge"
import { Controller } from "../"

export async function toggleTaskFavorite(controller: Controller, request: TaskFavoriteRequest): Promise<Empty> {
	if (!request.taskId || request.isFavorited === undefined) {
		const errorMsg = `[toggleTaskFavorite] Invalid request: taskId or isFavorited missing`
		Logger.error(errorMsg)
		return Empty.create({})
	}

	try {
		// B1b：收藏位改成「只改这一条」的意图写入——不再整体覆盖数组，
		// 别的窗口在这期间新加的任务不会被本窗口的旧缓存抹掉。
		try {
			const history = await commitTaskHistoryIntent({
				kind: "patch",
				id: request.taskId,
				patch: { isFavorited: request.isFavorited },
			})
			controller.stateManager.setGlobalState("taskHistory", history)
		} catch (historyErr) {
			Logger.error("Error processing task history:", historyErr)
		}

		// Post to webview
		try {
			await controller.postStateToWebview()
		} catch (webviewErr) {
			Logger.error("Error posting to webview:", webviewErr)
		}
	} catch (error) {
		Logger.error("Error in toggleTaskFavorite:", error)
	}

	return Empty.create({})
}

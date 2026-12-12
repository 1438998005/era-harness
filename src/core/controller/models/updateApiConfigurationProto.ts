import { apiConfigurationFieldsToClear } from "@shared/aux-model"
import { Empty } from "@shared/proto/cline/common"
import { UpdateApiConfigurationRequest } from "@shared/proto/cline/models"
import { convertUpdateSettingsApiConfiguration } from "@shared/proto-conversions/models/api-configuration-conversion"
import { buildApiHandler } from "@/core/api"
import { Logger } from "@/shared/services/Logger"
import type { Controller } from "../index"

/**
 * Updates API configuration
 * @param controller The controller instance
 * @param request The update API configuration request
 * @returns Empty response
 */
export async function updateApiConfigurationProto(
	controller: Controller,
	request: UpdateApiConfigurationRequest,
): Promise<Empty> {
	try {
		if (!request.apiConfiguration) {
			Logger.log("[APICONFIG: updateApiConfigurationProto] API configuration is required")
			throw new Error("API configuration is required")
		}

		// ⛔ 不要在这里手写 ModelInfo / provider 枚举的字段清单。
		// 这段代码原来是一张 44 个 ModelInfo 字段的手抄表，历史上漏转过 5 次
		// （#52 bigmodel、#233 lite_llm、#270/#281/#288 腾讯云/硅基流动/MiniMax），
		// 每次都是「proto 加了字段、这里忘了加」，用户表现为「切走再切回丢模型元数据」。
		// 现在与设置页写入共用同一个转换函数：按 `*ModelInfo` 后缀通用分派（分派类型表见
		// model-info-proto-fields.ts，完整性由 model-info-proto-mapping.spec.ts 锁定）。
		const convertedApiConfigurationFromProto = convertUpdateSettingsApiConfiguration(request.apiConfiguration)

		// Update the API configuration in storage.
		// #230 / #243：设置页的写入恒为「完整配置」（useApiConfigurationHandlers 的
		// {...apiConfiguration, ...updates}），因此 proto 里为空的字段就是用户想清掉的字段。
		// setApiConfiguration 会跳过 undefined，必须额外走显式删除通道，否则「跟随主模型 /
		// 清空密钥 / 指定模型切回自动路由」只是 UI 假动作，旧值永不消失。
		// ⛔ 清单判据单源在 aux-model.ts，别在这里另写一份字段名（#219/#230/#235/#243 同族复发）。
		controller.stateManager.setApiConfiguration(convertedApiConfigurationFromProto)
		controller.stateManager.clearApiConfigurationFields(apiConfigurationFieldsToClear(convertedApiConfigurationFromProto))

		// Update the task's API handler if there's an active task
		if (controller.task) {
			const currentMode = controller.stateManager.getGlobalSettingsKey("mode")
			controller.task.api = buildApiHandler(
				{ ...convertedApiConfigurationFromProto, ulid: controller.task.ulid },
				currentMode,
			)
		}

		// Post updated state to webview
		await controller.postStateToWebview()

		return Empty.create()
	} catch (error) {
		Logger.error(`Failed to update API configuration: ${error}`)
		throw error
	}
}

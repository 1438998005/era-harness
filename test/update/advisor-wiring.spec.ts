/**
 * 顾问（Advisor）结构回归：工具枚举 / 设置键 / proto / 执行链 / 前端挂载的结构性断言。
 * 运行时行为在 advisor.spec.ts；这里只看代码落点与截图文案。
 */
import assert from "node:assert/strict"
import test from "node:test"
import { EXPLAIN_TOOL_LABELS } from "../../src/shared/explainApproval"
import { ClineDefaultTool } from "../../src/shared/tools"
import { readCode, readRaw } from "./source-probe"

test("结构：工具枚举 / 标签 / 只读清单 / 执行链接线", () => {
	assert.equal(ClineDefaultTool.ADVISOR, "advisor")
	assert.equal(EXPLAIN_TOOL_LABELS.advisor, "咨询顾问")
	assert.equal(EXPLAIN_TOOL_LABELS["advisor" as keyof typeof EXPLAIN_TOOL_LABELS], "咨询顾问")

	const toolsSrc = readCode("src/shared/tools.ts")
	const readOnlyBlock = /READ_ONLY_TOOLS\s*=\s*\[([\s\S]*?)\]/.exec(toolsSrc)?.[1] ?? ""
	assert.ok(readOnlyBlock.length > 0)
	assert.ok(!readOnlyBlock.includes("ADVISOR"), "advisor 不进 READ_ONLY_TOOLS：避免并行多次请求顾问")

	const coordinator = readCode("src/core/task/tools/ToolExecutorCoordinator.ts")
	assert.ok(coordinator.includes("[ClineDefaultTool.ADVISOR]"))
	assert.ok(coordinator.includes("new AdvisorToolHandler()"))

	const executor = readCode("src/core/task/ToolExecutor.ts")
	assert.ok(executor.includes("noteAdvisorToolStepAndMaybeReview(config, block.name)"))

	const attempt = readCode("src/core/task/tools/handlers/AttemptCompletionHandler.ts")
	assert.ok(attempt.includes("maybeRunFinalAdvisorReview(config, result)"))

	const toolset = readCode("src/core/prompts/system-prompt/registry/ClineToolSet.ts")
	assert.ok(toolset.includes("getDynamicAdvisorToolSpecs"))

	const taskIndex = readCode("src/core/task/index.ts")
	assert.ok(taskIndex.includes("advisorEnabled:"))
	assert.ok(taskIndex.includes("normalizeAdvisorMode"))

	const init = readCode("src/core/prompts/system-prompt/tools/init.ts")
	assert.ok(init.includes("advisor_variants"))
})

test("结构：tool 模式重复咨询拦截按真实进展签名，不再依赖每轮必变的会话量", () => {
	const handler = readCode("src/core/task/tools/handlers/AdvisorToolHandler.ts")
	assert.ok(handler.includes("getAdvisorProgressSignature(config)"))
	assert.ok(!handler.includes("messages.length"), "messages.length 每轮必变，会让拦截永不生效")
	assert.ok(!handler.includes("lastToolParams"), "lastToolName/lastToolParams 在 handler 之后才更新，不能作为签名")

	const utils = readCode("src/core/task/tools/utils/advisor.ts")
	assert.ok(utils.includes("export function getAdvisorProgressSignature(config: TaskConfig): string"))
	assert.ok(utils.includes("entry.workEpoch += 1"))
	assert.ok(utils.includes("workEpoch: entry.workEpoch"))
	assert.ok(utils.includes("userFeedbackCount: entry.userFeedbackCount"))
})

test("结构：设置键 / proto / UNCOVERED_SETTINGS / 状态回传 / 更新入口", () => {
	const stateKeys = readRaw("src/shared/storage/state-keys.ts")
	for (const expected of [
		"advisorEnabled: { default: false as boolean }",
		'advisorDefaultProvider: { default: "" as string }',
		'advisorDefaultModelId: { default: "" as string }',
		'advisorMode: { default: "tool" as string }',
		"advisorTimeoutSeconds: { default: 300 as number }",
		"advisorReviewEverySteps: { default: 10 as number }",
		'advisorTaskProvider: { default: "__default__" as string }',
		'advisorTaskModelId: { default: "" as string }',
	]) {
		assert.ok(stateKeys.includes(expected), `缺少设置键默认值：${expected}`)
	}

	const proto = readRaw("proto/cline/state.proto")
	for (const line of [
		"optional bool advisor_enabled = 235;",
		"optional string advisor_default_provider = 236;",
		"optional string advisor_default_model_id = 237;",
		"optional string advisor_mode = 238;",
		"optional int32 advisor_timeout_seconds = 239;",
		"optional int32 advisor_review_every_steps = 240;",
		"optional string advisor_task_provider = 241;",
		"optional string advisor_task_model_id = 242;",
		"optional bool advisor_enabled = 45;",
		"optional string advisor_default_provider = 46;",
		"optional string advisor_default_model_id = 47;",
		"optional string advisor_mode = 48;",
		"optional int32 advisor_timeout_seconds = 49;",
		"optional int32 advisor_review_every_steps = 50;",
	]) {
		assert.ok(proto.includes(line), `proto 缺少字段：${line}`)
	}

	const overrides = readRaw("packages/era-harness-core/src/settings/data/overrides.ts")
	for (const key of [
		"advisor_enabled",
		"advisor_default_provider",
		"advisor_default_model_id",
		"advisor_mode",
		"advisor_timeout_seconds",
		"advisor_review_every_steps",
	]) {
		assert.ok(overrides.includes(key), `UNCOVERED_SETTINGS 缺少 ${key}`)
	}

	const updateSettings = readCode("src/core/controller/state/updateSettings.ts")
	for (const field of [
		"advisorEnabled",
		"advisorDefaultProvider",
		"advisorDefaultModelId",
		"advisorMode",
		"advisorTimeoutSeconds",
		"advisorReviewEverySteps",
	]) {
		assert.ok(new RegExp(`setGlobalState\\(\\s*"${field}"`).test(updateSettings), `updateSettings 未写入 ${field}`)
	}

	const controller = readCode("src/core/controller/index.ts")
	assert.ok(controller.includes("advisorEnabled: advisorEnabled ?? false"))
	assert.ok(controller.includes("advisorTaskProvider,"))
	assert.ok(controller.includes("advisorTaskModelId,"))
})

test("结构：前端挂载 / 卡片渲染 / 单对话覆盖，且文案与截图逐字一致", () => {
	const feature = readCode("webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx")
	assert.ok(feature.includes("AdvisorSettingsSection"))

	const chatRow = readCode("webview-ui/src/components/chat/ChatRow.tsx")
	assert.ok(chatRow.includes('case "advisor":'))

	const quickMenu = readCode("webview-ui/src/components/chat/ModelQuickSwitchMenu.tsx")
	assert.ok(quickMenu.includes("AdvisorModelMenuSection"))

	const advisorMenu = readCode("webview-ui/src/components/chat/AdvisorModelMenuSection.tsx")
	assert.ok(!advisorMenu.includes("data-provider"), "顾问区块不得带 data-provider：会打乱主菜单结构性测试")
	assert.ok(advisorMenu.includes("updateTaskSettings"))
	assert.ok(advisorMenu.includes("advisorTaskProvider"))
	assert.ok(advisorMenu.includes("advisorTaskModelId"))

	const context = readRaw("webview-ui/src/context/ExtensionStateContext.tsx")
	assert.ok(context.includes("advisorEnabled: false,"))
	assert.ok(context.includes('advisorTaskProvider: "__default__",'))

	const section = readRaw("webview-ui/src/components/settings/sections/AdvisorSettingsSection.tsx")
	for (const text of [
		"顾问与默认模型",
		"介入方式与超时",
		"顾问",
		"Beta",
		"让另一个模型担任顾问，审阅主模型的工作并给出建议。开启后在模型菜单里选择顾问，建议选比主模型更强的模型。",
		"默认顾问模型",
		"新建对话默认使用的顾问模型，建议选比主模型更强的模型；也可在单个对话的模型菜单中单独修改。",
		"顾问介入方式",
		"选择顾问什么时候查看主模型的工作。",
		"主模型按需调用",
		"单次咨询超时",
		"单次顾问咨询或审阅的最长等待时间，超时后自动跳过并让主模型继续工作。",
	]) {
		assert.ok(section.includes(text), `设置区缺少截图文案：${text}`)
	}
})

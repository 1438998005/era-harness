import type { ApiConfiguration } from "@shared/api"
import { describe, expect, it } from "vitest"
import { validateApiConfiguration } from "./validate"

/**
 * KB 08 #304：首启/设置校验必须按 provider 查**自己的**密钥槽。
 * 旧实现只有 deepseek / openai 两个 case，另外 9 个 provider 填个模型 ID 就能过，
 * 用户要进到对话才拿到 401。这里用一张独立于实现的期望表钉住 11 个入口。
 */

/** provider → 它自己的密钥字段（独立写一遍，不从实现里 import，否则测不出漂移） */
const EXPECTED_SECRET_FIELD = {
	deepseek: "deepSeekApiKey",
	mimo: "mimoApiKey",
	bigmodel: "bigmodelApiKey",
	"bigmodel-plan": "bigmodelPlanApiKey",
	moonshot: "moonshotApiKey",
	"tencent-tokenhub": "tencentTokenhubApiKey",
	"tencent-coding-plan": "tencentCodingPlanApiKey",
	siliconflow: "siliconflowApiKey",
	minimax: "minimaxApiKey",
} as const

const configFor = (provider: string, extras: Partial<ApiConfiguration> = {}): ApiConfiguration =>
	({ actModeApiProvider: provider, ...extras }) as ApiConfiguration

describe("validateApiConfiguration 按 provider 校验凭据", () => {
	for (const [provider, field] of Object.entries(EXPECTED_SECRET_FIELD)) {
		it(`${provider}：没有自己的密钥 → 报错；填了 → 通过`, () => {
			expect(validateApiConfiguration("act", configFor(provider))).toBeTruthy()

			// 密钥填在**别的槽**里不算（常见误操作：从别的 provider 复制粘贴后改错下拉）
			const wrongSlot = Object.values(EXPECTED_SECRET_FIELD).find((candidate) => candidate !== field)!
			expect(validateApiConfiguration("act", configFor(provider, { [wrongSlot]: "sk-test" } as any))).toBeTruthy()

			expect(validateApiConfiguration("act", configFor(provider, { [field]: "sk-test" } as any))).toBeUndefined()
		})

		it(`${provider}：空白密钥视为未填`, () => {
			expect(validateApiConfiguration("act", configFor(provider, { [field]: "   " } as any))).toBeTruthy()
		})
	}

	it("免费模型免密（没有密钥槽）", () => {
		expect(validateApiConfiguration("act", configFor("free"))).toBeUndefined()
	})

	it("OpenAI 兼容仍要求 Base URL + 密钥 + 模型 ID", () => {
		expect(validateApiConfiguration("act", configFor("openai"))).toBeTruthy()
		expect(
			validateApiConfiguration(
				"act",
				configFor("openai", {
					openAiBaseUrl: "http://localhost:11434/v1",
					openAiApiKey: "sk-test",
					actModeOpenAiModelId: "qwen2.5-coder",
				}),
			),
		).toBeUndefined()
	})

	it("plan 模式读的是 plan 侧 provider", () => {
		const config = {
			actModeApiProvider: "free",
			planModeApiProvider: "moonshot",
		} as ApiConfiguration
		expect(validateApiConfiguration("act", config)).toBeUndefined()
		expect(validateApiConfiguration("plan", config)).toContain("Moonshot")
	})

	it("没有配置对象时不拦（首启还没拉到状态）", () => {
		expect(validateApiConfiguration("act", undefined)).toBeUndefined()
	})
})

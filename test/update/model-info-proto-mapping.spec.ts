import assert from "node:assert/strict"
import { describe, it } from "node:test"

/**
 * #233 元测试：`MODEL_INFO_FIELD_PROTO_TYPE` 映射表与 proto 定义、转换路径三方一致。
 *
 * 期望值**来自 proto/cline/models.proto 文本本身**（不来自被测代码），防止「映射表照抄
 * 被测代码」式假绿（#231 教训：结构测试的期望值不能来自被测路径的产出）。
 *
 * 锁三层：
 * ① proto 文本 ↔ 映射表：ModelsApiConfiguration 的全部 `*model_info` 字段被映射表完整
 *   登记（不多不少），且登记的 message 类型与 proto 声明一致；
 * ② 映射表 ↔ 转换行为：每个映射字段喂进**真正的转换函数**后，按 proto 类型还原
 *   （Oca 误用 OpenRouter 转换会 TypeError、Aihubmix/LiteLLM 会丢 temperature）；
 * ③ proto message 类型 ↔ 转换结果形状：每个类型都有可观察的特征字段（防新增类型漏配）。
 *
 * #308 / C1b 重写：② 原先是「在 updateApiConfigurationProto.ts 里搜手写转换行」——
 * 那条判据本身在**要求**维护一张 44 字段手抄表（漏转 5 次的源头）。控制器改成复用
 * 共享转换后，判据改为行为断言：字段有没有被正确转换，由转换结果回答，而不是数代码行。
 */

import type { ModelsApiConfiguration } from "@shared/proto/cline/models"
import {
	convertUpdateSettingsApiConfiguration,
	MODEL_INFO_FIELD_PROTO_TYPE,
} from "@shared/proto-conversions/models/api-configuration-conversion"
import { readCode, readRaw } from "./source-probe"

/** proto message 类型 → 喂进去之后必须能观察到的特征（用于判断「有没有被这个类型的转换器处理」） */
const EXPECTED_MARKER_BY_TYPE = {
	OpenRouterModelInfo: "tiers",
	OpenAiCompatibleModelInfo: "temperature",
	LiteLLMModelInfo: "temperature",
	OcaModelInfo: "modelName",
} as const satisfies Record<string, string>

/** 按类型构造最小 proto 输入；contextWindow 逐字段不同，用来查串位 */
function buildProtoModelInfo(typeName: string, contextWindow: number): Record<string, unknown> {
	const base = { contextWindow, maxTokens: 8_000, supportsImages: false, supportsPromptCache: true }
	switch (typeName) {
		case "OpenAiCompatibleModelInfo":
			return { ...base, tiers: [], temperature: 0.7, isR1FormatRequired: false }
		case "LiteLLMModelInfo":
			return { ...base, tiers: [], temperature: 0.9 }
		case "OcaModelInfo":
			// 刻意不带 tiers：误用 OpenRouter 转换（protoInfo.tiers.length）会 TypeError
			return { ...base, temperature: 0.5, modelName: "oca-model", reasoningEffortOptions: ["low", "high"] }
		default:
			return { ...base, tiers: [] }
	}
}

const snakeToCamel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())

/** 括号配对截取 message 消息体（proto 文本不含字符串字面量花括号，计数安全） */
function extractMessageBody(protoText: string, messageName: string): string {
	const marker = `message ${messageName} {`
	const start = protoText.indexOf(marker)
	assert.ok(start >= 0, `proto/cline/models.proto 里找不到 message ${messageName}`)
	let depth = 0
	let end = -1
	for (let i = start + marker.length - 1; i < protoText.length; i++) {
		if (protoText[i] === "{") {
			depth++
		} else if (protoText[i] === "}") {
			depth--
			if (depth === 0) {
				end = i
				break
			}
		}
	}
	assert.ok(end > start, `无法截取 message ${messageName} 的完整消息体`)
	return protoText.slice(start + marker.length, end)
}

const PROTO_TEXT = readRaw("proto/cline/models.proto")
const MODEL_INFO_ENTRIES: Array<readonly [string, string]> = [
	...extractMessageBody(PROTO_TEXT, "ModelsApiConfiguration").matchAll(
		/(?:optional|repeated)\s+(\w+)\s+([a-z0-9_]+)\s*=\s*\d+[^;]*;/g,
	),
]
	.filter(([, typeName]) => typeName.endsWith("ModelInfo"))
	.map(([, typeName, fieldName]) => [snakeToCamel(fieldName), typeName] as const)

const UPDATE_PROTO_SOURCE = readCode("src/core/controller/models/updateApiConfigurationProto.ts")

describe("#233：ModelInfo proto 类型映射三方一致（期望值来自 proto 文本）", () => {
	it("探测自守门：从 proto 文本解析出的 *ModelInfo 字段数足够多（防正则失效假绿）", () => {
		assert.ok(
			MODEL_INFO_ENTRIES.length >= 30,
			`从 models.proto 解析出的 *ModelInfo 字段只有 ${MODEL_INFO_ENTRIES.length} 个，解析正则可能已失效`,
		)
	})

	it("proto 文本 ↔ 映射表：全部字段已登记且 message 类型一致，映射表无多登", () => {
		const parsed = new Map(MODEL_INFO_ENTRIES)
		for (const [camelField, protoType] of parsed) {
			const registered = (MODEL_INFO_FIELD_PROTO_TYPE as Record<string, string>)[camelField]
			assert.ok(registered, `映射表缺 ${camelField}（proto 类型 ${protoType}）`)
			assert.equal(registered, protoType, `${camelField} 登记类型 ${registered} 与 proto 声明 ${protoType} 不一致`)
		}
		for (const key of Object.keys(MODEL_INFO_FIELD_PROTO_TYPE)) {
			assert.ok(parsed.has(key), `映射表多登 ${key}：proto ModelsApiConfiguration 没有该字段`)
		}
	})

	it("映射表 ↔ 转换行为：每个字段经真实转换后按 proto 类型还原（不再数手写行）", () => {
		const fields = Object.entries(MODEL_INFO_FIELD_PROTO_TYPE)
		assert.ok(fields.length >= 40, `映射表条目异常（${fields.length}），探测可能失效`)

		fields.forEach(([field, protoType], index) => {
			const marker = EXPECTED_MARKER_BY_TYPE[protoType as keyof typeof EXPECTED_MARKER_BY_TYPE]
			assert.ok(marker, `proto 类型 ${protoType} 没有登记可观察特征（新增类型漏配）`)

			const protoValue = buildProtoModelInfo(protoType, 100_000 + index)
			const out = convertUpdateSettingsApiConfiguration({
				[field]: protoValue,
			} as unknown as ModelsApiConfiguration) as unknown as Record<string, Record<string, unknown> | undefined>

			const converted = out[field]
			assert.ok(converted, `${field} 转换后丢失`)
			assert.equal(converted.contextWindow, protoValue.contextWindow, `${field} contextWindow 丢失或串位`)

			if (protoType === "OpenRouterModelInfo") {
				assert.notDeepEqual(converted.tiers, [], `${field} 仍是 proto 形状（没走 OpenRouter 转换）`)
			} else {
				// OpenAiCompatible / LiteLLM / Oca：特征字段必须原样保留，否则就是被误转成 OpenRouter 形状
				assert.equal(
					converted[marker],
					protoValue[marker],
					`${field}（${protoType}）的 ${marker} 丢失（误用了别的转换器？）`,
				)
			}
		})
	})

	it("控制器写入路径复用共享转换（updateApiConfigurationProto.ts 不再手抄清单）", () => {
		assert.ok(
			UPDATE_PROTO_SOURCE.includes("convertUpdateSettingsApiConfiguration("),
			"updateApiConfigurationProto.ts 必须复用共享转换函数",
		)
		const handWritten = UPDATE_PROTO_SOURCE.match(/ModelInfo:\s*protoApiConfiguration\./g) ?? []
		assert.equal(handWritten.length, 0, `仍有 ${handWritten.length} 处手写 ModelInfo 映射：新增 provider 时必然再次漏转`)
	})
})

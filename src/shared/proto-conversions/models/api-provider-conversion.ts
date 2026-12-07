import { ApiProvider as ProtoApiProvider } from "@shared/proto/cline/models"
import type { ApiProvider } from "../../api"

/**
 * provider 枚举的双向转换（2026-11-28 从 api-configuration-conversion.ts 拆出，KB 08 #281）：
 * 该文件逼近 20KB 闸门，而每加一家 provider 都要在这里补两个方向——单独成文件后
 * 新 provider 只改这里，字段映射文件不再被枚举表挤爆（#233 model-info-proto-fields 同款拆法）。
 */

// Convert application ApiProvider to proto ApiProvider
//
// 注意：default 分支回落到 DEEPSEEK 是历史行为。新增 provider 必须同时在两个方向上补 case，
// 否则它会被静默存成 DeepSeek（配置看起来“没生效”，但又不报错）。
export function convertApiProviderToProto(provider: string | undefined): ProtoApiProvider {
	switch (provider) {
		case "free":
			return ProtoApiProvider.FREE
		case "openai":
			return ProtoApiProvider.OPENAI
		case "deepseek":
			return ProtoApiProvider.DEEPSEEK
		case "mimo":
			return ProtoApiProvider.MIMO
		case "bigmodel":
			return ProtoApiProvider.BIGMODEL
		case "bigmodel-plan":
			return ProtoApiProvider.BIGMODEL_PLAN
		case "moonshot":
			return ProtoApiProvider.MOONSHOT
		// 腾讯云（2026-11-24，KB 08 #270）：TokenHub 按量与 Coding Plan 套餐两个 provider。
		// 漏一个方向都会被静默存成 DeepSeek（见 default 分支的警告）。
		case "tencent-tokenhub":
			return ProtoApiProvider.TENCENT_TOKENHUB
		case "tencent-coding-plan":
			return ProtoApiProvider.TENCENT_CODING_PLAN
		// 硅基流动（2026-11-28，KB 08 #281）：国内/国际双入口同一 provider，入口由 api_line 决定。
		case "siliconflow":
			return ProtoApiProvider.SILICONFLOW
		// MiniMax（2026-12-07，KB 08 #288）：复用上游基线残留的枚举号（MINIMAX = 36），双入口同一 provider。
		case "minimax":
			return ProtoApiProvider.MINIMAX
		default:
			return ProtoApiProvider.DEEPSEEK
	}
}

// Convert proto ApiProvider to application ApiProvider
export function convertProtoToApiProvider(provider: ProtoApiProvider): ApiProvider {
	switch (provider) {
		case ProtoApiProvider.FREE:
			return "free"
		case ProtoApiProvider.OPENAI:
			return "openai"
		case ProtoApiProvider.DEEPSEEK:
			return "deepseek"
		case ProtoApiProvider.MIMO:
			return "mimo"
		case ProtoApiProvider.BIGMODEL:
			return "bigmodel"
		case ProtoApiProvider.BIGMODEL_PLAN:
			return "bigmodel-plan"
		case ProtoApiProvider.MOONSHOT:
			return "moonshot"
		case ProtoApiProvider.TENCENT_TOKENHUB:
			return "tencent-tokenhub"
		case ProtoApiProvider.TENCENT_CODING_PLAN:
			return "tencent-coding-plan"
		case ProtoApiProvider.SILICONFLOW:
			return "siliconflow"
		case ProtoApiProvider.MINIMAX:
			return "minimax"
		default:
			return "deepseek"
	}
}

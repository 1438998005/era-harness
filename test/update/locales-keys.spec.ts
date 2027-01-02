/**
 * 双语言 locale 键集合相等闸（报告 44 §2.3 C6，emuera-tty 的 i18n 模板过期测试同款语义）：
 * zh-CN 与 en 的每个 JSON 文件必须有一模一样的键路径集合——漏译 / 多键 / 拼写不一致在这里红，
 * 不再等用户在界面上看到英文原文或 undefined。
 */

import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

// run.mjs 会把 cwd 设为仓库根（打包成 CJS 后 import.meta.url 不可用）
const LOCALES_DIR = path.join(process.cwd(), "webview-ui", "src", "locales")
const LOCALE_FILES = ["common.json", "common-misc.json", "settings.json"]

/** 把嵌套对象展开成键路径集合（数组按索引展开；叶子值不参与比较） */
function flatKeys(value: unknown, prefix = ""): string[] {
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return prefix ? [prefix] : []
	}
	return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
		flatKeys(child, prefix ? `${prefix}.${key}` : key),
	)
}

function diffKeys(a: Set<string>, b: Set<string>): string[] {
	return [...a].filter((key) => !b.has(key))
}

for (const file of LOCALE_FILES) {
	test(`locale ${file}：zh-CN 与 en 键集合一致`, () => {
		const zhPath = path.join(LOCALES_DIR, "zh-CN", file)
		const enPath = path.join(LOCALES_DIR, "en", file)
		const zh = JSON.parse(fs.readFileSync(zhPath, "utf8")) as unknown
		const en = JSON.parse(fs.readFileSync(enPath, "utf8")) as unknown
		const zhKeys = new Set(flatKeys(zh))
		const enKeys = new Set(flatKeys(en))
		const missingInEn = diffKeys(zhKeys, enKeys)
		const missingInZh = diffKeys(enKeys, zhKeys)
		assert.deepEqual(
			{ missingInEn, missingInZh },
			{ missingInEn: [], missingInZh: [] },
			`locale ${file} 键集合不一致——漏译键先补齐再提交（zh-CN 缺于 en：${missingInEn.slice(0, 8).join(", ")}；en 缺于 zh-CN：${missingInZh.slice(0, 8).join(", ")}）`,
		)
	})
}

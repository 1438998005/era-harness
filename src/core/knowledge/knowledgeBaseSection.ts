/**
 * 任务创建时读一次「专属知识库」索引快照。
 *
 * 为什么在这里读、而不是在提示词组件里读：`PromptBuilder.build()` 是同步的，
 * 而读盘是异步的；照 `globalMemory` 的做法——先在 Task 里取好塞进
 * `SystemPromptContext`，组件只负责渲染。
 *
 * 只读 `index.md`，不读分片：一个游戏几千个函数，全量进提示词会直接吃掉上下文。
 */

import type { EraProjectProfile } from "@core/era/project-profile"
import { getEraProjectProfile } from "@core/era/project-profile"
import { readNowVersion } from "@core/update/discover"
import {
	buildKnowledgeBaseSection,
	type KnowledgeBaseSectionItem,
	listKnowledgeBases,
	readIndexText,
	resolveBuildStatus,
} from "@eraharness/gamekb/index"
import { Logger } from "@shared/services/Logger"

/** 路径比较：Windows 大小写不敏感，其余平台也按不敏感算（宁可多认一个根，不要漏认） */
function normalizeForCompare(value: string): string {
	return value.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
}

/**
 * 返回已格式化的提示词小节；没有可用知识库（或读盘失败）时返回空串。
 * ⛔ 任何异常都必须吞掉：知识库是增强项，不该因为它让任务建不起来。
 */
export async function loadKnowledgeBaseSection(cwd: string | undefined): Promise<string> {
	if (!cwd) {
		return ""
	}
	try {
		const entries = await listKnowledgeBases(cwd)
		const usable = entries.filter(
			(entry) => entry.manifest && entry.manifest.enabled !== false && !entry.broken && entry.hasIndex,
		)
		if (usable.length === 0) {
			return ""
		}

		let profile: EraProjectProfile | undefined
		try {
			profile = getEraProjectProfile(cwd)
		} catch {
			profile = undefined
		}
		// 每个库只认自己 manifest.gameRoot 绑定的那个根：多根工作区里 A 库比 A 的版本、
		// B 库比 B 的版本。旧实现把所有库都拿去比 roots[0]，A/B 互换顺序就会互相串版本。
		const knownRoots = profile?.roots ?? []
		const versionByRoot = new Map<string, Promise<string | undefined>>()
		const versionOfRoot = (root: string): Promise<string | undefined> => {
			const cached = versionByRoot.get(root)
			if (cached) {
				return cached
			}
			const pending = readNowVersion(root)
				.then((value) => value ?? undefined)
				.catch(() => undefined)
			// 一次装配里同一个根最多读一次盘
			versionByRoot.set(root, pending)
			return pending
		}

		const items: KnowledgeBaseSectionItem[] = []
		for (const entry of usable) {
			const manifest = entry.manifest
			if (!manifest) {
				continue
			}
			const index = await readIndexText(entry)
			if (!index) {
				continue
			}
			// 只注入 ready：骨架 / 构建中 / 失败的库不能当参考（#93）
			const buildStatus = resolveBuildStatus(manifest, entry.fileCount, index)
			if (buildStatus !== "ready") {
				continue
			}
			const boundRoot = manifest.gameRoot
				? knownRoots.find((root) => normalizeForCompare(root) === normalizeForCompare(manifest.gameRoot as string))
				: undefined
			const currentGameVersion = boundRoot ? await versionOfRoot(boundRoot) : undefined
			items.push({
				name: manifest.name,
				slug: entry.slug,
				index,
				updatedAt: manifest.updatedAt,
				gameVersion: manifest.gameVersion,
				currentGameVersion,
				// 有建库版本、但这个库的根读不到当前版本 → 如实说「判断不了」，不并入 roots[0]
				currentGameVersionUnknown: manifest.gameVersion !== undefined && currentGameVersion === undefined,
				counts: manifest.counts as Record<string, number> | undefined,
				buildStatus,
			})
		}

		return buildKnowledgeBaseSection(items)
	} catch (error) {
		Logger.warn(`[knowledge-base] 读取索引失败（本次不注入）：${error}`)
		return ""
	}
}

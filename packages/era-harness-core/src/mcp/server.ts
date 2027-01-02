#!/usr/bin/env node
/**
 * era harness MCP server（stdio 传输）。
 *
 * 暴露八个只读工具：
 *   - parse_emuera_log  日志 → 结构化诊断
 *   - profile_project   工程画像
 *   - read_erb_file     编码安全读取（UTF-8/UTF-16/UTF-32 BOM、CP932 兜底，自动探测转 UTF-8）
 *   - lookup_reference  Emuera 指令手册单条查询（在线优先，本地快照兜底）
 *   - search_reference  指令手册关键词检索（永远走内置索引，可离线）
 *   - lookup_knowledge  内嵌纪律/机制知识单条查询（条目清单见其工具描述，从条目表现算）
 *   - search_knowledge  内嵌知识关键词检索（可离线）
 *   - setting_help      emuera.config 配置键说明查询
 *
 * 依赖纪律：核心库入口（`src/index.ts`）保持零运行时依赖，
 * `@modelcontextprotocol/sdk` 只被本入口引用。
 *
 * 注意：stdio 传输下严禁向 stdout 打印（会污染 JSON-RPC 协议），调试信息走 stderr。
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { parseLog } from '../log/parser.js';
import { profileProject } from '../profile/profiler.js';
import { readTextFile } from '../encoding/encoding.js';
import {
  REFERENCE_ENTRIES,
  REFERENCE_ENTRY_COUNT,
  REFERENCE_FETCHED_AT,
  REFERENCE_SOURCE_SHA,
  discoverReference,
  findReference,
  formatReferenceEntry,
  formatReferenceHits,
  listReferenceNames,
  resolveReferenceOnline,
  searchReference,
} from '../reference/index.js';
import type { OnlineMode, ReferenceSourceOptions } from '../reference/index.js';
import {
  KNOWLEDGE_ENTRIES,
  KNOWLEDGE_ENTRY_COUNT,
  KNOWLEDGE_SNAPSHOT_AT,
  findKnowledge,
  formatKnowledgeEntry,
  formatKnowledgeHits,
  listKnowledgeSummaries,
  searchKnowledge,
} from '../knowledge/index.js';
import { ALLOWED_ROOTS_ENV, assertPathAllowed, parseAllowedRoots, rootsReminder } from './guard.js';
import { jsonResult } from './result.js';
import {
  SETTINGS_CATALOG,
  SETTINGS_CATEGORIES,
  SETTINGS_SNAPSHOT_AT,
  UNCOVERED_SETTINGS,
  findSetting,
  formatSetting,
  formatSettingHits,
  formatUncovered,
  listSettingSummaries,
  searchSettings,
} from '../settings/index.js';

/**
 * MCP initialize 响应里的 `instructions`：常量在 `./instructions.js`（独立模块，
 * server.ts 顶层 connect，测试不能直接 import 本文件）。
 */
import { MCP_SERVER_INSTRUCTIONS } from './instructions.js';

const server = new McpServer({ name: 'era-harness', version: '0.1.0' }, { instructions: MCP_SERVER_INSTRUCTIONS });

/**
 * 知识库目录的一行摘要：从条目表**现算**（⛔ 手写清单，新增条目时这里不会漏更新）。
 * 取标题里括号前的短名，保证工具描述随 `data/index.ts` 自动同步。
 */
const knowledgeCatalogLine = KNOWLEDGE_ENTRIES.map((entry) => entry.title.split('（')[0]).join('、');

/** 可选的范围限定：设了 ERA_HARNESS_MCP_ROOTS 就只放行其内的路径，否则不限制 */
const allowedRoots = parseAllowedRoots(process.env[ALLOWED_ROOTS_ENV]);

if (allowedRoots.length === 0) {
  // #68：默认不限制是用户裁定的方向（与宿主 read_file 同权限模型），但必须在启动时说一句。
  // ⛔ 只能走 stderr：stdio 传输下 stdout 是 JSON-RPC 通道，多一个字节就污染协议。
  const reminder = rootsReminder(allowedRoots);
  if (reminder) process.stderr.write(reminder);
}

/**
 * #67：单次读取上限。日志动辄上百 MB，整份读进来会同时打爆宿主内存与模型上下文；
 * 截断由 `readTextFile` 负责（按行边界切，不切坏多字节字符），这里只给上限。
 */
const MAX_READ_BYTES = 256 * 1024;

/**
 * 指令库的在线开关：
 * - `ERA_HARNESS_REFERENCE_ONLINE=off` 完全不出网，只用内置快照
 * - `ERA_HARNESS_REFERENCE_BASE` 覆盖上游 raw 根（自建镜像 / 换分支 / 内网代理）
 */
function referenceSourceOptions(useOnline: boolean | undefined): ReferenceSourceOptions {
  const mode = (process.env.ERA_HARNESS_REFERENCE_ONLINE ?? 'auto').trim().toLowerCase() as OnlineMode;
  return {
    mode: useOnline === false || mode === 'off' ? 'off' : 'auto',
    baseUrl: process.env.ERA_HARNESS_REFERENCE_BASE?.trim() || undefined,
  };
}

server.registerTool(
  'parse_emuera_log',
  {
    title: '解析 Emuera 日志',
    description:
      '读取 Emuera 引擎日志（UTF-8 BOM 自动剥离），返回结构化结果：引擎与变体信息、逐条诊断（分类/严重级/文件/行号/源码片段）、fatal 错误块、会话统计。日志路径为空时报错。单次最多读取 256KB（超出按行截断并标注 truncated）。建议用 ERA_HARNESS_MCP_ROOTS 限定可读范围。',
    inputSchema: {
      path: z.string().max(4096).describe('日志文件路径，如 emuera.log 或 YYYYMMDD-HHMMSS.log'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ path: logPath }) => {
    const source = await readTextFile(assertPathAllowed(logPath, allowedRoots), { maxBytes: MAX_READ_BYTES });
    const parsed = parseLog(source.text);
    // 只有截断时才补字段，正常响应形状保持不变（#67）
    return jsonResult(
      source.truncated
        ? {
            ...parsed,
            source: {
              path: source.path,
              encoding: source.encoding,
              totalBytes: source.totalBytes,
              readBytes: source.byteLength,
              truncated: true,
            },
          }
        : parsed,
    );
  },
);

server.registerTool(
  'profile_project',
  {
    title: '提取工程画像',
    description:
      '扫描 eratw 工程根目录，返回 ProjectProfile：引擎 exe/config/懒加载、版本变体、ERB/CSV 规模、变量家族、角色与口上结构、编码统计、harness 提示。只读，任何缺失降级为空值。建议用 ERA_HARNESS_MCP_ROOTS 限定可读范围。',
    inputSchema: {
      path: z.string().max(4096).describe('工程根目录路径（含 emuera.config 与 ERB/ 的目录）'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ path: root }) => {
    return jsonResult(await profileProject(assertPathAllowed(root, allowedRoots)));
  },
);

server.registerTool(
  'read_erb_file',
  {
    title: '编码安全读取文件',
    description:
      '读取 ERB/CSV/日志等工程文件并统一转为 UTF-8 文本：自动探测 UTF-8 BOM / UTF-8 / CP932 / UTF-16 BOM / UTF-32 BOM，剥离 BOM，CRLF 原样保留（行号保真）。返回文本 + encoding/bom/lossy/byteLength/truncated 元信息；lossy=true 表示有不可解码字节被替换符替代。单次最多读取 256KB（超出按行截断并标注 truncated）。建议用 ERA_HARNESS_MCP_ROOTS 限定可读范围。',
    inputSchema: {
      path: z.string().max(4096).describe('文件绝对路径'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ path: filePath }) => {
    const r = await readTextFile(assertPathAllowed(filePath, allowedRoots), { maxBytes: MAX_READ_BYTES });
    return jsonResult({
      path: r.path,
      encoding: r.encoding,
      bom: r.bom,
      lossy: r.lossy,
      byteLength: r.byteLength,
      totalBytes: r.totalBytes,
      truncated: r.truncated,
      text: r.text,
    });
  },
);

server.registerTool(
  'lookup_reference',
  {
    title: '查 Emuera 指令手册',
    description: `按名字（如 SETCOLOR / PRINTFORMS / #LOCALSIZE / #DIM）查一条 Emuera 指令或预处理器的完整说明：签名、参数、返回值、引入引擎、语义细节与示例。覆盖 **Reference API 页 + Emuera 语法/规格页 + tutorial 教程页**（内置 ${REFERENCE_ENTRY_COUNT} 条，快照对应上游 ${REFERENCE_SOURCE_SHA.slice(0, 8)}），**不是上游全量**。默认先取上游在线版本（只请求这一页），取不到才用内置快照；本地没有的名字会自动用上游搜索索引定位页面再取回。两端不会混用：返回的 origin 说明本次用的是哪一份。写 EraBasic 前不确定某条指令/预处理器的参数顺序、位置规则或哪个引擎才有，就先查这里。`,
    inputSchema: {
      name: z
        .string()
        .describe('指令名，大小写不敏感。带不带前缀都行：`#LOCALSIZE` 与 `LOCALSIZE` 等价；不要带参数列表'),
      online: z.boolean().optional().describe('false = 只用内置快照，完全不出网。默认 true（在线优先）'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
  },
  async ({ name, online }) => {
    const found = findReference(REFERENCE_ENTRIES, name);
    if (!found) {
      // 本地没有 ≠ 上游没有：先尝试在线发现，再退到「相近条目」建议
      const discovered = await discoverReference(name, referenceSourceOptions(online));
      if ('entries' in discovered) {
        return jsonResult({
          name,
          pageId: discovered.slug,
          origin: 'discovered',
          source: `上游文档站（本地快照未收录，页面 ${discovered.slug}）`,
          markdown: discovered.entries.map((entry) => formatReferenceEntry(entry)).join('\n\n---\n\n'),
        });
      }
      const suggestions = searchReference(REFERENCE_ENTRIES, name, 5).flatMap((hit) =>
        hit.entry.names.slice(0, 1),
      );
      return jsonResult({
        error: `指令库里没有名为 ${name} 的条目`,
        didYouMean: suggestions,
        hint: '用 search_reference 按关键词检索（英文原名命中率更高），或省略 query 获取全部指令名',
        discoverError: discovered.error,
      });
    }
    const resolved = await resolveReferenceOnline(
      found.entry,
      REFERENCE_SOURCE_SHA,
      referenceSourceOptions(online),
    );
    return jsonResult({
      name: found.name,
      pageId: resolved.entry.pageId ?? resolved.entry.id,
      sourcePath: resolved.entry.sourcePath,
      origin: resolved.origin,
      source: resolved.sourceNote,
      fallbackReason: resolved.fallbackReason,
      markdown: formatReferenceEntry(resolved.entry),
    });
  },
);

server.registerTool(
  'search_reference',
  {
    title: '检索 Emuera 指令手册',
    description: `在内置指令索引（名字 / 标题 / 正文关键词）里检索 Emuera 指令，返回命中条目与上下文片段，可离线使用。覆盖 Reference API + Emuera 语法/规格 + tutorial 教程，**非上游全量**；同一页最多占 2 个结果位。省略 query 时返回全部可检索的指令名。检索结果只给概要，取完整说明用 lookup_reference。`,
    inputSchema: {
      query: z.string().optional().describe('关键词，如 颜色、PRINT、LOCALSIZE、存档'),
      limit: z.number().int().min(1).max(50).optional().describe('返回条数，默认 8'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ query, limit }) => {
    const library = {
      entries: REFERENCE_ENTRY_COUNT,
      snapshotSha: REFERENCE_SOURCE_SHA,
      fetchedAt: REFERENCE_FETCHED_AT,
      license: 'CC BY-NC 4.0 (emuera.sk.doc)',
      scope: 'docs/Reference + docs/Emuera + docs/tutorial（非上游全量）',
    };
    if (!query || !query.trim()) {
      return jsonResult({ library, names: listReferenceNames(REFERENCE_ENTRIES) });
    }
    const hits = searchReference(REFERENCE_ENTRIES, query, limit ?? 8);
    return jsonResult({
      library,
      query,
      hits: hits.map((hit) => ({
        pageId: hit.entry.pageId ?? hit.entry.id,
        title: hit.entry.title,
        names: hit.entry.names,
        matchedIn: hit.field,
        snippet: hit.snippet,
      })),
      markdown: formatReferenceHits(hits, query),
    });
  },
);

server.registerTool(
  'lookup_knowledge',
  {
    title: '查内嵌知识条目',
    description: `按 id 取一条纪律/机制知识的完整内容：铁律、反模式（症状→根因→修法）与完整说明。内置 **${KNOWLEDGE_ENTRY_COUNT} 条精选**（快照 ${KNOWLEDGE_SNAPSHOT_AT}）：${knowledgeCatalogLine}。**这是精选子集，不是全量文档**：语法/预处理器（#LOCALSIZE、#DIM 等）与 API 签名请用 lookup_reference。涉及文件编码、更新合并、口上命名/分发、变量槽位与缓存版本、指令时序与回合快照的问题先查这里。`,
    inputSchema: {
      id: z.string().describe(`条目 id：${KNOWLEDGE_ENTRIES.map((entry) => entry.id).join(' / ')}`),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ id }) => {
    const entry = findKnowledge(KNOWLEDGE_ENTRIES, id);
    if (!entry) {
      return jsonResult({
        error: `知识库没有 id 为 ${id} 的条目`,
        available: listKnowledgeSummaries(KNOWLEDGE_ENTRIES),
        hint: '用 search_knowledge 按关键词检索；语法/预处理器问题改用 lookup_reference',
      });
    }
    return jsonResult({
      id: entry.id,
      title: entry.title,
      snapshotAt: entry.source.snapshotAt,
      markdown: formatKnowledgeEntry(entry),
    });
  },
);

server.registerTool(
  'search_knowledge',
  {
    title: '检索内嵌知识库',
    description:
      '在内嵌纪律/机制知识（铁律、反模式、正文）里关键词检索，返回命中条目与摘要，可离线。**只有精选条目，不是全量文档**：语法/预处理器（#LOCALSIZE、#DIM）与 API 签名去 search_reference。省略 query 时返回全部条目的目录。检索只给概要，取完整内容用 lookup_knowledge。',
    inputSchema: {
      query: z.string().optional().describe('关键词，如 BOM、乱码、RAND、口上、合并、槽位、NOW_VERSION、DOTRAIN'),
      limit: z.number().int().min(1).max(20).optional().describe('返回条数，默认 5'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ query, limit }) => {
    const library = { entries: KNOWLEDGE_ENTRY_COUNT, snapshotAt: KNOWLEDGE_SNAPSHOT_AT };
    if (!query || !query.trim()) {
      return jsonResult({ library, catalog: listKnowledgeSummaries(KNOWLEDGE_ENTRIES) });
    }
    const hits = searchKnowledge(KNOWLEDGE_ENTRIES, query, limit ?? 5);
    return jsonResult({
      library,
      query,
      hits: hits.map((hit) => ({
        id: hit.entry.id,
        title: hit.entry.title,
        matchedIn: hit.field,
        summary: hit.entry.summary,
      })),
      markdown: formatKnowledgeHits(hits, query),
    });
  },
);

server.registerTool(
  'setting_help',
  {
    title: '查插件设置说明',
    description: `查 era harness **自己的**设置项（不是游戏侧知识）：某个开关有什么用、默认值、取值范围、关掉会怎样。内置 ${SETTINGS_CATALOG.length} 项（手写补充快照 ${SETTINGS_SNAPSHOT_AT}），可离线。使用者问「这个开关有什么用 / 怎么配置 / 为什么是灰的 / 关掉会有什么影响」时先查这里，不要凭印象答。key 与 query 都给时以 key 为准；都不给返回分组目录。`,
    inputSchema: {
      key: z
        .string()
        .optional()
        .describe('设置键，如 eraHarness.erabasic.autoTakeover、subagents、checkpoints（允许只写后缀）'),
      query: z.string().optional().describe('关键词，如 检查点、子代理、自动批准、压缩、钩子'),
      limit: z.number().int().min(1).max(20).optional().describe('检索返回条数，默认 5'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  async ({ key, query, limit }) => {
    const library = { entries: SETTINGS_CATALOG.length, snapshotAt: SETTINGS_SNAPSHOT_AT };

    if (key && key.trim()) {
      const record = findSetting(SETTINGS_CATALOG, key);
      if (record) {
        return jsonResult({ library, key: record.key, markdown: formatSetting(record) });
      }
      const uncovered = Object.entries(UNCOVERED_SETTINGS).find(
        ([candidate]) => candidate.replace(/[._-]/g, '') === key.trim().replace(/[._-]/g, ''),
      );
      if (uncovered) {
        return jsonResult({ library, key: uncovered[0], covered: false, markdown: formatUncovered(uncovered[0], uncovered[1]) });
      }
      return jsonResult({
        library,
        error: `设置目录里没有 ${key}`,
        available: SETTINGS_CATALOG.map((record) => record.key),
        hint: '用 query 按关键词检索；也可能这一项被登记在「未收录」清单里',
      });
    }

    if (query && query.trim()) {
      const hits = searchSettings(SETTINGS_CATALOG, query, limit ?? 5);
      return jsonResult({
        library,
        query,
        hits: hits.map((hit) => ({
          key: hit.record.key,
          title: hit.record.title,
          matchedIn: hit.field,
          summary: hit.record.summary,
        })),
        markdown: formatSettingHits(hits, query),
      });
    }

    return jsonResult({ library, categories: listSettingSummaries(SETTINGS_CATALOG, SETTINGS_CATEGORIES) });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
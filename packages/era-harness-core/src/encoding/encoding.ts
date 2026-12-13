import { open, readFile } from 'node:fs/promises';
import { detectEncoding } from '../profile/scan.js';
import type { BomKind, DecodedText, ReadTextOptions, ReadTextResult } from './types.js';

/**
 * CP932 解码标签：WHATWG Encoding Standard 没有 'cp932' 标签（Node 下会直接抛
 * RangeError），full-ICU 构建的 Node 用 'windows-31j' 即 CP932（Windows-31J）。
 * 本项目目标游戏与 ERB/CSV 均由 Windows 编辑器落盘，CP932 语义以此标签覆盖。
 */
const CP932_LABEL = 'windows-31j';

/**
 * BOM 探测：只看前几个字节，不校验主体。
 * 顺序照引擎口径（.NET StreamReader / emuera-lsp decode_bytes_to_text）：
 * UTF-8 → UTF-32LE（`FF FE 00 00` 必须先于 UTF-16LE 判断）→ UTF-16LE → UTF-16BE → UTF-32BE。
 * 与 detectEncoding 的分工：detectEncoding 给粗分类（UTF-16/UTF-32 一律 unknown），
 * 本函数给细粒度字节序事实（utf16le / utf16be / utf32le / utf32be 可分）。
 */
export function detectBom(buffer: Buffer): BomKind {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return 'utf8';
  }
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xfe && buffer[2] === 0x00 && buffer[3] === 0x00) {
    return 'utf32le';
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return 'utf16le';
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return 'utf16be';
  }
  if (buffer.length >= 4 && buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0xfe && buffer[3] === 0xff) {
    return 'utf32be';
  }
  return 'none';
}

/** fatal 优先解码；失败分两种：标签不被支持（small-icu 极端构建）→ latin1 兜底；字节非法 → 非 fatal 重解（坏字节变 U+FFFD）。 */
function decodeWith(label: string, body: Buffer): { text: string; lossy: boolean } {
  try {
    return { text: new TextDecoder(label, { fatal: true }).decode(body), lossy: false };
  } catch (e) {
    if (e instanceof RangeError) {
      return { text: body.toString('latin1'), lossy: true };
    }
    return { text: new TextDecoder(label).decode(body), lossy: true };
  }
}

/**
 * UTF-32 解码（Node 没有这个标签，逐码位解）。
 * 非标量值（代理区 / > U+10FFFF）落 U+FFFD；尾部残字节（len % 4 ≠ 0）如实标 lossy
 * （上游 emuera-lsp 静默丢弃残字节，本库按自身契约给信号）。
 */
function decodeUtf32(body: Buffer, le: boolean): { text: string; lossy: boolean } {
  const units = Math.floor(body.length / 4);
  const parts: string[] = [];
  let lossy = body.length % 4 !== 0;
  for (let i = 0; i < units; i++) {
    const cp = le ? body.readUInt32LE(i * 4) : body.readUInt32BE(i * 4);
    if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      parts.push('\uFFFD');
      lossy = true;
    } else {
      parts.push(String.fromCodePoint(cp));
    }
  }
  return { text: parts.join(''), lossy };
}

/**
 * 把任意来源字节解码为统一 UTF-8 文本：剥离 BOM、CP932→UTF-8。
 * **不抛异常**——任何字节序列都有输出，质量信号看 `lossy`。
 * 复用 profile/scan.ts 的 detectEncoding 做编码粗分类。
 */
export function decodeToUtf8(buffer: Buffer): DecodedText {
  const bom = detectBom(buffer);
  const base = { encoding: detectEncoding(buffer), bom, byteLength: buffer.length };

  if (bom === 'utf16le') {
    const r = decodeWith('utf-16le', buffer.subarray(2));
    return { ...base, text: r.text, lossy: r.lossy };
  }
  if (bom === 'utf16be') {
    const body = buffer.subarray(2);
    if (body.length % 2 !== 0) {
      // 奇数字节（KB 08 #263）：完整的前半段先做 BE→LE 字节交换再解（原实现漏了
      // swap16，BE 字节按 LE 解整段变乱码），尾字节补替换符
      const prefix = Buffer.from(body.subarray(0, body.length - 1));
      prefix.swap16();
      const r = decodeWith('utf-16le', prefix);
      return { ...base, text: r.text + '\uFFFD', lossy: true };
    }
    const swapped = Buffer.from(body);
    swapped.swap16();
    const r = decodeWith('utf-16le', swapped);
    return { ...base, text: r.text, lossy: r.lossy };
  }
  if (bom === 'utf32le' || bom === 'utf32be') {
    const r = decodeUtf32(buffer.subarray(4), bom === 'utf32le');
    return { ...base, text: r.text, lossy: r.lossy };
  }
  if (bom === 'utf8') {
    const r = decodeWith('utf-8', buffer.subarray(3));
    return { ...base, text: r.text, lossy: r.lossy };
  }
  if (base.encoding === 'cp932') {
    const r = decodeWith(CP932_LABEL, buffer);
    return { ...base, text: r.text, lossy: r.lossy };
  }
  // 剩余只有 'utf8'：detectEncoding 已用 fatal 严格校验过，必然合法
  const r = decodeWith('utf-8', buffer);
  return { ...base, text: r.text, lossy: r.lossy };
}

/**
 * UTF-16 截断边界对齐（KB 08 #311 R8）。
 * 按字节切会把一个 code unit 劈成两半（奇数长度），甚至把代理对拆开；
 * 两者都会让解码产出 U+FFFD。这里把尾部收到 2 字节整数倍，再丢掉落单的高代理。
 */
function alignUtf16Chunk(chunk: Buffer, bom: BomKind): { body: Buffer; cut: number } {
  const start = 2;
  let end = chunk.length;
  if ((end - start) % 2 !== 0) {
    end--;
  }
  if (end - start >= 2) {
    const lastUnit =
      bom === 'utf16le' ? chunk.readUInt16LE(end - 2) : chunk.readUInt16BE(end - 2);
    if (lastUnit >= 0xd800 && lastUnit <= 0xdbff) {
      end -= 2;
    }
  }
  return { body: chunk.subarray(0, end), cut: chunk.length - end };
}

/**
 * UTF-32 截断边界对齐：尾部收到 4 字节整数倍（一个码位一个单元，没有代理对问题）。
 */
function alignUtf32Chunk(chunk: Buffer): { body: Buffer; cut: number } {
  const start = 4;
  let end = chunk.length;
  const rem = (end - start) % 4;
  if (rem !== 0) {
    end -= rem;
  }
  return { body: chunk.subarray(0, end), cut: chunk.length - end };
}

/**
 * 编码安全读文件：探测 → 解码 → 统一 UTF-8。
 * IO 错误（文件不存在等）照常抛错，不吞。
 * 注意：只解决**读**；harness 写文件必须按原编码还原（判据见内嵌知识条目
 * `interpreter-encoding-discipline`，正本＝shared-trae `knowledge/lazyloading/encoding-discipline.md`），
 * 本模块不含写路径。
 *
 * 传 `maxBytes` 时只读文件开头那一段（日志上百 MB 时整份读进来会卡死宿主），
 * 返回的 `truncated` / `totalBytes` 让调用方把「我只看了开头」如实告诉模型。
 */
export async function readTextFile(filePath: string, options: ReadTextOptions = {}): Promise<ReadTextResult> {
  const limit = options.maxBytes;
  if (limit === undefined || limit <= 0) {
    const buffer = await readFile(filePath);
    return { path: filePath, ...decodeToUtf8(buffer), totalBytes: buffer.length, truncated: false };
  }

  const handle = await open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size <= limit) {
      const buffer = await handle.readFile();
      return { path: filePath, ...decodeToUtf8(buffer), totalBytes: size, truncated: false };
    }
    const buffer = Buffer.alloc(limit);
    const { bytesRead } = await handle.read(buffer, 0, limit, 0);
    // 截断点必须落在整行边界上：切在多字节字符中间会让 detectEncoding 误判整个文件
    // （UTF-8 尾部残字节校验失败 → 分到 cp932 → 整个开头变成乱码）。
    // 0x0A 在 UTF-8 与 CP932 里都不会出现在多字节字符内部，退到最后一个换行是安全的。
    const chunk = buffer.subarray(0, bytesRead);
    const bom = detectBom(chunk);
    let body: Buffer;
    let cut = 0;
    if (bom === 'utf16le' || bom === 'utf16be') {
      // UTF-16 不能按 0x0A 找换行（上 0x4E0A 的低字节就是 0x0A），只能按 code unit 对齐
      const aligned = alignUtf16Chunk(chunk, bom);
      body = aligned.body;
      cut = aligned.cut;
    } else if (bom === 'utf32le' || bom === 'utf32be') {
      // UTF-32 同理按 4 字节码位对齐
      const aligned = alignUtf32Chunk(chunk);
      body = aligned.body;
      cut = aligned.cut;
    } else {
      const lastBreak = chunk.lastIndexOf(0x0a);
      // 旧写法 `lastBreak > 0` 有两个洞（KB 08 #304）：
      // ① 换行正好在第 0 字节时被当成「没有换行」；
      // ② 全文没有换行（单行大文件/无尾换行）时整段送解码，尾部残字节让严格 UTF-8 校验失败
      //    → 落到 CP932 → 开头整段变乱码，且 CP932 解码「成功」时不带任何信号。
      // 现在：有换行就退到换行；没有换行就按 1~3 字节回退，直到解出无损文本为止。
      if (lastBreak >= 0) {
        body = chunk.subarray(0, lastBreak + 1);
      } else {
        body = chunk;
        // 先试整块：正好切在字符边界时不得白丢 1 字节并误标有损（KB 08 #311 R8）
        if (decodeToUtf8(chunk).lossy) {
          for (let drop = 1; drop <= 3 && drop < chunk.length; drop++) {
            const candidate = chunk.subarray(0, chunk.length - drop);
            if (!decodeToUtf8(candidate).lossy) {
              body = candidate;
              cut = drop;
              break;
            }
          }
        }
      }
    }
    const decoded = decodeToUtf8(body);
    return {
      path: filePath,
      ...decoded,
      // 回退掉的字节里可能是半个字符：如实标记「有损」，别让调用方以为拿到了完整前缀
      lossy: decoded.lossy || cut > 0,
      text: `${decoded.text}\n[已截断：只读取了前 ${body.length} 字节（文件共 ${size} 字节）]`,
      totalBytes: size,
      truncated: true,
    };
  } finally {
    await handle.close();
  }
}

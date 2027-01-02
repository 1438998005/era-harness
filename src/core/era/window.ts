/**
 * 隐藏引擎 GUI 窗口（KB 33 §33.3 P0；报告 43 §5.1 P1「隐藏窗口按 KB 33 P0 先做」）。
 *
 * 只依赖 `node:child_process`，不依赖 vscode / dsh。要点（来自 dsh 侧实测踩坑）：
 * - 不能用 `MainWindowHandle`（实测为 0）；必须按 PID 枚举**全部可见顶层窗口**再逐个隐藏
 *   （引擎有「调试窗口」与「游戏窗口」两个顶层窗口，只隐藏第一个不够）；
 * - 用 `powershell.exe` → `pwsh.exe` 依次尝试，`-EncodedCommand`（UTF-16LE + Base64）避免中文路径/引号问题；
 * - 隐藏后短暂重扫，捕获稍后创建的游戏窗口；失败不抛，返回 `{supported, hidden, ...}` 让报告如实展示；
 * - 非 Windows 不调用 PowerShell（直接返回 `supported:false`）。
 * - 隐藏窗口**不是真无头**（KB 17 §17.6 / 33 §33.2）：窗口只是不可见，仍依赖交互式桌面。
 */

import { execFile } from "node:child_process"

export interface WindowHideResult {
	/** 平台是否支持（Windows = true；非 Windows 直接 false） */
	supported: boolean
	/** 是否至少隐藏了一个窗口且复核后没有残留可见窗口 */
	hidden: boolean
	/** 隐藏过的窗口数（按句柄去重） */
	windows: number
	/** 隐藏过的窗口句柄（十进制字符串化后的数字） */
	handles: number[]
	/** 未隐藏/不支持/失败的原因码 */
	reason?: string
	/** 补充细节（PowerShell stderr / 原始输出片段等，已截断） */
	detail?: string
	/** 实际使用的 shell（powershell.exe / pwsh.exe） */
	shell?: string
}

export type HideWindowRunner = (
	shell: string,
	encodedCommand: string,
	timeoutMs: number,
) => Promise<{ stdout: string; stderr?: string }>

export interface HideWindowOptions {
	/** 轮询等待窗口出现并隐藏的总时长（默认 5 秒，最低 500ms） */
	timeoutMs?: number
	/** 测试注入点：默认 execFile 调 powershell（-NoProfile -NonInteractive -EncodedCommand） */
	runner?: HideWindowRunner
	/** 测试注入点：平台判断（默认 process.platform） */
	platform?: NodeJS.Platform
}

/** hideMainWindow 的签名（供 clidebug / selftest / handler 注入） */
export type HideWindowFn = (pid: number | undefined, options?: HideWindowOptions) => Promise<WindowHideResult>

const DEFAULT_HIDE_TIMEOUT_MS = 5000
const SHELLS = ["powershell.exe", "pwsh.exe"] as const

/**
 * 生成 PowerShell 脚本：按 PID 枚举可见顶层窗口 → ShowWindow(SW_HIDE) → 短暂重扫 → 输出一行 JSON。
 * 输出形状：`{"windows":N,"handles":[...],"visibleAfter":M}`。
 */
export function buildHideWindowScript(pid: number, timeoutMs: number): string {
	const safePid = Math.max(1, Math.floor(pid))
	const safeTimeout = Math.max(500, Math.floor(timeoutMs))
	return `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class EraWindowHider {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  public static List<long> FindVisible(uint pid) {
    var list = new List<long>();
    EnumWindows((h, l) => {
      uint wp;
      GetWindowThreadProcessId(h, out wp);
      if (wp == pid && IsWindowVisible(h)) list.Add(h.ToInt64());
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
'@
$target = [uint32]${safePid}
$deadline = [DateTime]::UtcNow.AddMilliseconds(${safeTimeout})
$seen = New-Object 'System.Collections.Generic.List[long]'
$quiet = 0
while ([DateTime]::UtcNow -lt $deadline) {
  $visible = [EraWindowHider]::FindVisible($target)
  if ($visible.Count -gt 0) {
    foreach ($raw in $visible) {
      [void][EraWindowHider]::ShowWindow([IntPtr]$raw, 0)
      if (-not $seen.Contains($raw)) { $seen.Add($raw) }
    }
    $quiet = 0
  } elseif ($seen.Count -gt 0) {
    $quiet++
    if ($quiet -ge 2) { break }
  }
  Start-Sleep -Milliseconds 150
}
$remaining = [EraWindowHider]::FindVisible($target).Count
$handleText = ($seen | ForEach-Object { $_.ToString() }) -join ','
Write-Output ('{"windows":' + $seen.Count + ',"handles":[' + $handleText + '],"visibleAfter":' + $remaining + '}')
`
}

interface ScriptOutput {
	windows: number
	handles: number[]
	visibleAfter: number
}

function parseScriptOutput(stdout: string): ScriptOutput | undefined {
	const lines = stdout
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
	for (let index = lines.length - 1; index >= 0; index--) {
		const line = lines[index] as string
		if (!line.startsWith("{")) continue
		try {
			const parsed = JSON.parse(line) as { windows?: unknown; handles?: unknown; visibleAfter?: unknown }
			const windows = typeof parsed.windows === "number" ? parsed.windows : Number(parsed.windows)
			const visibleAfter = typeof parsed.visibleAfter === "number" ? parsed.visibleAfter : Number(parsed.visibleAfter)
			if (!Number.isFinite(windows) || !Number.isFinite(visibleAfter)) continue
			const handles = Array.isArray(parsed.handles)
				? parsed.handles.map((value) => Number(value)).filter((value) => Number.isFinite(value))
				: []
			return { windows, handles, visibleAfter }
		} catch {}
	}
	return undefined
}

function defaultRunner(shell: string, encodedCommand: string, timeoutMs: number): Promise<{ stdout: string; stderr?: string }> {
	return new Promise((resolve, reject) => {
		execFile(
			shell,
			["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedCommand],
			{ windowsHide: true, timeout: timeoutMs + 2000, maxBuffer: 256 * 1024 },
			(error, stdout, stderr) => {
				if (error) {
					const detail = String(stderr ?? "").trim() || error.message
					const wrapped = new Error(detail) as Error & { code?: string }
					if (typeof (error as NodeJS.ErrnoException).code === "string") {
						wrapped.code = (error as NodeJS.ErrnoException).code
					}
					reject(wrapped)
					return
				}
				resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? "") })
			},
		)
	})
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}

/** 隐藏指定 PID 的全部可见顶层窗口；失败不抛，返回结构化结果。 */
export async function hideMainWindow(pid: number | undefined, options: HideWindowOptions = {}): Promise<WindowHideResult> {
	const platform = options.platform ?? process.platform
	if (platform !== "win32") {
		return { supported: false, hidden: false, windows: 0, handles: [], reason: "not-windows" }
	}
	if (pid === undefined || !Number.isFinite(pid) || pid <= 0) {
		return { supported: true, hidden: false, windows: 0, handles: [], reason: "invalid-pid" }
	}
	const timeoutMs = Math.max(500, Math.floor(options.timeoutMs ?? DEFAULT_HIDE_TIMEOUT_MS))
	const runner = options.runner ?? defaultRunner
	const script = buildHideWindowScript(pid, timeoutMs)
	const encoded = Buffer.from(script, "utf16le").toString("base64")
	let lastError = "未找到可用的 PowerShell"
	const failures: string[] = []
	for (const shell of SHELLS) {
		try {
			const { stdout } = await runner(shell, encoded, timeoutMs + 2000)
			const parsed = parseScriptOutput(stdout)
			if (!parsed) {
				return {
					supported: true,
					hidden: false,
					windows: 0,
					handles: [],
					reason: "parse-error",
					detail: stdout.trim().slice(0, 200),
					shell,
				}
			}
			if (parsed.visibleAfter > 0) {
				return {
					supported: true,
					hidden: false,
					windows: parsed.windows,
					handles: parsed.handles,
					reason: "still-visible",
					detail: `隐藏后仍有 ${parsed.visibleAfter} 个可见窗口`,
					shell,
				}
			}
			if (parsed.windows === 0) {
				return {
					supported: true,
					hidden: false,
					windows: 0,
					handles: [],
					reason: "no-visible-window",
					shell,
				}
			}
			return {
				supported: true,
				hidden: true,
				windows: parsed.windows,
				handles: parsed.handles,
				shell,
			}
		} catch (error) {
			failures.push(`${shell}：${errorText(error).slice(0, 160)}`)
		}
	}
	if (failures.length > 0) {
		lastError = failures.join("；").slice(0, 300)
	}
	return { supported: true, hidden: false, windows: 0, handles: [], reason: "no-powershell", detail: lastError }
}

/**
 * 调 hideMainWindow（或注入的 hideWindowFn）并吞掉意外抛错：隐藏失败只降级标注，
 * 绝不让它把已启动的引擎会话变成抛错路径（跳过 quit/dispose 或留下孤儿登记）。
 */
export async function runHideWindow(
	fn: HideWindowFn | undefined,
	pid: number | undefined,
	options?: HideWindowOptions,
): Promise<WindowHideResult> {
	try {
		return await (fn ?? hideMainWindow)(pid, options)
	} catch (error) {
		return {
			supported: true,
			hidden: false,
			windows: 0,
			handles: [],
			reason: "exception",
			detail: errorText(error).slice(0, 200),
		}
	}
}

/** 报告里展示窗口隐藏结果的统一一行 */
export function formatWindowHideLine(result: WindowHideResult | undefined): string {
	if (!result) {
		return "- 窗口：未尝试隐藏"
	}
	if (!result.supported) {
		return `- 窗口：当前平台不支持隐藏（${result.reason ?? "unknown"}）`
	}
	if (result.hidden) {
		return `- 窗口：已隐藏（${result.windows} 个顶层窗口${result.shell ? `，${result.shell}` : ""}）`
	}
	const detail = result.detail ? `：${result.detail}` : ""
	return `- 窗口：⚠️ 未能隐藏（${result.reason ?? "unknown"}${detail}）——引擎窗口可能仍在屏幕上/任务栏可见（隐藏失败不影响本次运行结果）`
}

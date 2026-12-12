/**
 * StandaloneTerminalProcess - Manages command execution in standalone environments.
 *
 * This class handles subprocess management for terminal commands when running
 * outside of VSCode (CLI, JetBrains). It spawns child processes and streams
 * their output through events.
 *
 * Implements ITerminalProcess interface for polymorphic usage with CommandExecutor.
 */

import { telemetryService } from "@services/telemetry"
import { ChildProcess, spawn } from "child_process"
import { EventEmitter } from "events"
import { terminateProcessTree } from "@/utils/process-termination"

import {
	isCompilingOutput,
	MAX_FULL_OUTPUT_SIZE,
	MAX_UNRETRIEVED_LINES,
	MAX_UNTERMINATED_LINE_CHARS,
	PROCESS_HOT_TIMEOUT_COMPILING,
	PROCESS_HOT_TIMEOUT_NORMAL,
	TRUNCATE_KEEP_LINES,
} from "../constants"
import type { ITerminal, ITerminalProcess, TerminalCompletionDetails, TerminalProcessEvents } from "../types"

/**
 * Manages the execution of a command in a standalone terminal environment.
 * Extends EventEmitter to provide real-time output streaming.
 *
 * Implements ITerminalProcess for polymorphic usage with CommandExecutor.
 *
 * Events:
 * - 'line': Emitted for each line of output
 * - 'completed': Emitted when the process completes
 * - 'continue': Emitted when continue() is called
 * - 'error': Emitted on process errors
 * - 'no_shell_integration': Emitted for compatibility (never actually emitted in standalone)
 */
export class StandaloneTerminalProcess extends EventEmitter<TerminalProcessEvents> implements ITerminalProcess {
	/** We don't need to wait since we control the process directly */
	waitForShellIntegration = false

	/** Whether we're actively listening for output */
	isListening = true

	/** Buffer for incomplete lines */
	private buffer = ""

	/** 尾部可能被截断的多字节序列，留待下一个 chunk 拼合解码 */
	private decodePending: Buffer = Buffer.alloc(0)

	/** UTF-8 严格解码器（非法字节抛错，用于探测「输出不是 UTF-8」） */
	private utf8StrictDecoder = new TextDecoder("utf-8", { fatal: true })

	/** GBK 解码器（cmd.exe 本地化报错等非 UTF-8 输出的回退通道） */
	private gbkDecoder = new TextDecoder("gbk")

	/**
	 * era harness（2026-10-25 真实任务 1792887990433 取证）：Windows 子进程输出有两个
	 * 非 UTF-8 源——cmd.exe 自身的本地化报错（如「不是内部或外部命令」）按控制台代码页
	 * （GBK/cp936）写 stderr；未启用 UTF-8 模式的 python 管道输出同样按 cp936 编码。
	 * 之前一律 `toString()`（UTF-8）解读，GBK 汉字几乎不可能撞成合法 UTF-8，于是成串
	 * U+FFFD 乱码。逐 chunk 先按 UTF-8 严格解码、失败再按 GBK 解码；末尾可能被截断的
	 * 多字节序列留到下一个 chunk 拼合，避免把合法 UTF-8 误判成 GBK。
	 * 只解输出这一条管道；回退仅对**单个 chunk** 生效（不粘滞），混合编码输出各自取所长。
	 */
	private decodeChunk(data: Buffer): string {
		let buf = Buffer.concat([this.decodePending, data])
		this.decodePending = Buffer.alloc(0)
		// 从末尾找最后一个多字节序列的起始字节；它声明的长度超出剩余字节 → 序列被截断
		for (let i = buf.length - 1, scanned = 0; i >= 0 && scanned < 4; i--, scanned++) {
			const b = buf[i]
			if ((b & 0xc0) === 0x80) continue // 续字节，继续向前找序列首
			const expected = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1
			if (expected > 1 && buf.length - i < expected) {
				this.decodePending = Buffer.from(buf.subarray(i))
				buf = buf.subarray(0, i)
			}
			break
		}
		if (buf.length === 0) {
			return ""
		}
		try {
			return this.utf8StrictDecoder.decode(buf)
		} catch {
			return this.gbkDecoder.decode(buf)
		}
	}

	/** Full output captured from the process */
	private fullOutput = ""

	/** Index of last retrieved output position */
	private lastRetrievedIndex = 0

	/** Whether the process is actively outputting */
	isHot = false

	/** Timer for tracking hot state */
	private hotTimer: NodeJS.Timeout | null = null

	/** The spawned child process */
	private childProcess: ChildProcess | null = null

	/** Exit code from the process */
	private exitCode: number | null = null

	/** Exit signal from the process */
	private signal: NodeJS.Signals | null = null

	/** Whether the process has completed */
	private isCompleted = false

	constructor() {
		super()
	}

	/**
	 * Run a command in the terminal.
	 * @param terminal The terminal instance to run in
	 * @param command The command to execute
	 */
	async run(terminal: ITerminal, command: string): Promise<void> {
		// Get shell and working directory from terminal
		const shell = (terminal as any)._shellPath || this.getDefaultShell()
		const cwd = (terminal as any)._cwd || process.cwd()

		// Prepare command for execution
		const shellArgs = this.getShellArgs(shell, command)

		try {
			// Create shell options
			const shellOptions: {
				cwd: string
				stdio: ["ignore", "pipe", "pipe"]
				env: NodeJS.ProcessEnv
				shell?: boolean
			} = {
				cwd: cwd,
				stdio: ["ignore", "pipe", "pipe"], // Disable STDIN to prevent interactivity
				env: {
					...process.env,
					TERM: "xterm-256color",
					PAGER: "cat", // Prevent less from being used, reducing interactivity
					EDITOR: process.env.EDITOR || "cat", // Set EDITOR if not already set
					GIT_PAGER: "cat", // Prevent git from using less
					SYSTEMD_PAGER: "", // Disable systemd pager
					MANPAGER: "cat", // Disable man pager
					// era harness（2026-10-25 真实任务 1792887990433 取证）：Windows 上 python 管道
					// 输出默认按控制台代码页（GBK/cp936）编码，片假名等不在 GBK 的字符被打成 `?`，
					// 宿主再按 UTF-8 解读就成串乱码。VS Code 终端路径已在 VscodeTerminalRegistry
					// 注入同款变量（v3.91.9），这里补齐 Standalone 路径。
					PYTHONUTF8: "1",
				},
			}

			// Enable the shell option for "cmd.exe" to prevent double quotes from being over escaped
			if (shell.toLowerCase().includes("cmd")) {
				shellOptions.shell = true

				// Spawn the process with special handling for "cmd.exe"
				this.childProcess = spawn("cmd.exe", shellArgs, shellOptions)
			} else {
				// Spawn the process with detached: true to create a process group
				// This allows us to kill the entire process tree when terminating
				this.childProcess = spawn(shell, shellArgs, {
					...shellOptions,
					detached: true,
				})
			}

			// Track process state
			let didEmitEmptyLine = false

			// Handle stdout
			this.childProcess.stdout?.on("data", (data: Buffer) => {
				const output = this.decodeChunk(data)
				this.handleOutput(output, didEmitEmptyLine)
				if (!didEmitEmptyLine && output) {
					this.emit("line", "") // Signal start of output
					didEmitEmptyLine = true
				}
			})

			// Handle stderr
			this.childProcess.stderr?.on("data", (data: Buffer) => {
				const output = this.decodeChunk(data)
				this.handleOutput(output, didEmitEmptyLine)
				if (!didEmitEmptyLine && output) {
					this.emit("line", "")
					didEmitEmptyLine = true
				}
			})

			// Handle process completion
			this.childProcess.on("close", (code: number | null, signal: NodeJS.Signals | null) => {
				this.exitCode = code
				this.signal = signal
				this.isCompleted = true
				this.emitRemainingBuffer()

				// Clear hot timer
				if (this.hotTimer) {
					clearTimeout(this.hotTimer)
					this.isHot = false
				}

				// Track terminal execution telemetry with exit code for failure diagnosis
				const success = code === 0 || code === null
				telemetryService.captureTerminalExecution(success, "standalone", "child_process", code)

				this.emit("completed", { exitCode: this.exitCode, signal: this.signal })
				this.emit("continue")
			})

			// Handle process errors (spawn failures)
			this.childProcess.on("error", (error: Error) => {
				// Track terminal execution error telemetry
				// method: "child_process_error" already indicates spawn failure
				telemetryService.captureTerminalExecution(false, "standalone", "child_process_error")
				this.emit("error", error)
			})

			// Update terminal's process reference
			;(terminal as any)._process = this.childProcess
			;(terminal as any)._processId = this.childProcess.pid
		} catch (error) {
			this.emit("error", error)
		}
	}

	/**
	 * Handle output from the process.
	 * @param data The output data
	 * @param _didEmitEmptyLine Whether we've already emitted an empty line
	 */
	private handleOutput(data: string, _didEmitEmptyLine: boolean): void {
		// Set process as hot (actively outputting)
		this.isHot = true
		if (this.hotTimer) {
			clearTimeout(this.hotTimer)
		}

		// Check for compilation markers to adjust hot timeout
		const isCompiling = isCompilingOutput(data)
		const hotTimeout = isCompiling ? PROCESS_HOT_TIMEOUT_COMPILING : PROCESS_HOT_TIMEOUT_NORMAL
		this.hotTimer = setTimeout(() => {
			this.isHot = false
		}, hotTimeout)

		// Store full output with size cap to prevent memory exhaustion
		this.fullOutput += data

		// Cap fullOutput at MAX_FULL_OUTPUT_SIZE to prevent memory exhaustion
		if (this.fullOutput.length > MAX_FULL_OUTPUT_SIZE) {
			// Keep last half of max size
			this.fullOutput = this.fullOutput.slice(-MAX_FULL_OUTPUT_SIZE / 2)
			// Reset lastRetrievedIndex since we truncated the beginning
			this.lastRetrievedIndex = 0
		}

		if (this.isListening) {
			this.emitLines(data)
		}
	}

	/**
	 * Emit lines from the buffer.
	 * @param chunk The chunk of data to process
	 */
	private emitLines(chunk: string): void {
		this.buffer += chunk
		let lineEndIndex: number
		while ((lineEndIndex = this.buffer.indexOf("\n")) !== -1) {
			const line = this.buffer.slice(0, lineEndIndex).trimEnd()
			this.emit("line", line)
			this.buffer = this.buffer.slice(lineEndIndex + 1)
		}
		// B2：一直没有换行的长输出按块吐出，别憋到命令结束（KB 08 #308）
		if (this.buffer.length >= MAX_UNTERMINATED_LINE_CHARS) {
			const chunkText = this.buffer.slice(0, MAX_UNTERMINATED_LINE_CHARS).trimEnd()
			this.buffer = this.buffer.slice(MAX_UNTERMINATED_LINE_CHARS)
			if (chunkText) {
				this.emit("line", chunkText)
			}
		}
	}

	/**
	 * Emit any remaining content in the buffer.
	 */
	private emitRemainingBuffer(): void {
		if (this.buffer && this.isListening) {
			const remainingBuffer = this.removeLastLineArtifacts(this.buffer)
			if (remainingBuffer) {
				this.emit("line", remainingBuffer)
			}
			this.buffer = ""
			this.lastRetrievedIndex = this.fullOutput.length
		}
	}

	/**
	 * Continue execution without waiting for completion.
	 * Emits "continue" event but keeps emitting "line" events for background tracking.
	 *
	 * Note: We intentionally do NOT call removeAllListeners("line") or set isListening=false
	 * because background command tracking needs to continue receiving output lines
	 * after the user clicks "Proceed While Running".
	 */
	continue(): void {
		this.emitRemainingBuffer()
		// Keep isListening = true so we continue emitting "line" events
		// This is needed for background command tracking to log output to file
		this.emit("continue")
	}

	/**
	 * Get output that hasn't been retrieved yet.
	 * Truncates if output is too large to prevent context window overflow.
	 * @returns The unretrieved output (truncated if necessary)
	 */
	getUnretrievedOutput(): string {
		const unretrieved = this.fullOutput.slice(this.lastRetrievedIndex)
		this.lastRetrievedIndex = this.fullOutput.length

		// Truncate if too many lines to prevent context overflow
		const lines = unretrieved.split("\n")
		if (lines.length > MAX_UNRETRIEVED_LINES) {
			const first = lines.slice(0, TRUNCATE_KEEP_LINES)
			const last = lines.slice(-TRUNCATE_KEEP_LINES)
			const skipped = lines.length - first.length - last.length
			return this.removeLastLineArtifacts([...first, `\n... (${skipped} lines truncated) ...\n`, ...last].join("\n"))
		}

		return this.removeLastLineArtifacts(unretrieved)
	}

	getCompletionDetails(): TerminalCompletionDetails {
		return {
			exitCode: this.exitCode,
			signal: this.signal,
		}
	}

	/**
	 * Remove shell prompt artifacts from the end of output.
	 * @param output The output to clean
	 * @returns Cleaned output
	 */
	private removeLastLineArtifacts(output: string): string {
		const lines = output.trimEnd().split("\n")
		if (lines.length > 0) {
			const lastLine = lines[lines.length - 1]
			lines[lines.length - 1] = lastLine.replace(/[%$#>]\s*$/, "")
		}
		return lines.join("\n").trimEnd()
	}

	/**
	 * Get the default shell for the current platform.
	 * @returns The default shell path
	 */
	private getDefaultShell(): string {
		if (process.platform === "win32") {
			return process.env.COMSPEC || "cmd.exe"
		}
		return process.env.SHELL || "/bin/bash"
	}

	/**
	 * Get shell arguments for executing a command.
	 * @param shell The shell path
	 * @param command The command to execute
	 * @returns Array of shell arguments
	 */
	private getShellArgs(shell: string, command: string): string[] {
		if (process.platform === "win32") {
			if (shell.toLowerCase().includes("powershell") || shell.toLowerCase().includes("pwsh")) {
				return ["-Command", command]
			}
			return ["/c", command]
		}
		// Use -l for login shell, -c for command
		return ["-l", "-c", command]
	}

	/**
	 * Terminate the process and all its children.
	 *
	 * Uses terminateProcessTree utility which handles:
	 * - Cross-platform process tree termination via tree-kill
	 * - Graceful shutdown with SIGTERM
	 * - SIGKILL fallback after 2 second timeout
	 */
	async terminate(): Promise<void> {
		if (!this.childProcess || this.isCompleted) {
			return
		}

		const pid = this.childProcess.pid
		if (!pid) {
			// Fallback: try to kill the process directly if PID is unavailable
			this.childProcess.kill("SIGTERM")
			return
		}

		await terminateProcessTree({
			pid,
			childProcess: this.childProcess,
			isCompleted: () => this.isCompleted,
		})
	}
}

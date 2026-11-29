// 08 #280：审批卡片「解释」按钮的交互测试（脱离 MessageRenderer / ChatRow 的巨型依赖）。
// 运行：npm run test:ui
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ explainApproval: vi.fn() }))

vi.mock("@/services/grpc-client", () => ({
	UiServiceClient: { explainApproval: mocks.explainApproval },
}))

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key }),
}))

import type { ClineMessage } from "@shared/ExtensionMessage"
import { ExplainApproval } from "./ExplainApproval"

const askCommand = (ts = 100, text = "copy a.erb b.erb"): ClineMessage =>
	({ type: "ask", ask: "command", text, ts }) as unknown as ClineMessage

const sayTool = (ts = 100): ClineMessage =>
	({ type: "say", say: "tool", text: JSON.stringify({ tool: "readFile", path: "a.erb" }), ts }) as unknown as ClineMessage

const partialAsk = (ts = 100): ClineMessage => ({ ...askCommand(ts), partial: true }) as unknown as ClineMessage

describe("ExplainApproval", () => {
	beforeEach(() => {
		mocks.explainApproval.mockReset()
	})

	it("不可解释的消息（say / partial ask）不渲染任何内容", () => {
		const say = render(<ExplainApproval message={sayTool()} />)
		expect(say.container.querySelector("[data-explain-approval]")).toBeNull()
		say.unmount()
		const partial = render(<ExplainApproval message={partialAsk()} />)
		expect(partial.container.querySelector("[data-explain-approval]")).toBeNull()
		partial.unmount()
	})

	it("点击发送 kind/title/details 三段载荷", async () => {
		mocks.explainApproval.mockReturnValue(new Promise(() => {}))
		const onHeightChange = vi.fn()
		const view = render(<ExplainApproval message={askCommand()} onHeightChange={onHeightChange} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(mocks.explainApproval).toHaveBeenCalledTimes(1))
		expect(mocks.explainApproval).toHaveBeenCalledWith({
			value: JSON.stringify({ kind: "command", title: "执行终端命令", details: "copy a.erb b.erb" }),
		})
		expect(onHeightChange).toHaveBeenCalledWith(true)
		expect(screen.getByRole("button")).toHaveProperty("disabled", true)
	})

	it("请求中禁用且不重复发；成功渲染要点且按钮消失", async () => {
		let resolve: ((value: unknown) => void) | undefined
		mocks.explainApproval.mockReturnValue(
			new Promise((res) => {
				resolve = res
			}),
		)
		const view = render(<ExplainApproval message={askCommand()} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(screen.getByRole("button")).toHaveProperty("disabled", true))
		fireEvent.click(screen.getByRole("button"))
		expect(mocks.explainApproval).toHaveBeenCalledTimes(1)

		await act(async () => {
			resolve?.({ value: JSON.stringify({ ok: true, points: ["会复制一个文件", "不会修改原文件", "完成后不自动打开"] }) })
		})
		await waitFor(() => expect(screen.queryByRole("button")).toBeNull())
		expect(screen.getByText("会复制一个文件")).toBeTruthy()
		expect(screen.getByText("不会修改原文件")).toBeTruthy()
		expect(screen.getByText("完成后不自动打开")).toBeTruthy()
		view.unmount()
	})

	it("宿主返回 ok:false 时保留按钮可重试", async () => {
		mocks.explainApproval
			.mockResolvedValueOnce({ value: JSON.stringify({ ok: false, message: "模型没有返回可用的解释" }) })
			.mockResolvedValueOnce({ value: JSON.stringify({ ok: true, points: ["会新建文件"] }) })
		const view = render(<ExplainApproval message={askCommand()} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(screen.getByText("模型没有返回可用的解释")).toBeTruthy())
		expect(screen.getByRole("button")).toHaveProperty("disabled", false)

		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(screen.queryByRole("button")).toBeNull())
		expect(screen.getByText("会新建文件")).toBeTruthy()
		expect(mocks.explainApproval).toHaveBeenCalledTimes(2)
		view.unmount()
	})

	it("请求异常显示失败文案，按钮保留", async () => {
		mocks.explainApproval.mockRejectedValue(new Error("provider down"))
		const view = render(<ExplainApproval message={askCommand()} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(screen.getByText("chat.explainApprovalFailed")).toBeTruthy())
		expect(screen.getByRole("button")).toBeTruthy()
		view.unmount()
	})

	it("消息换了（ts 变化）状态归零，按钮重新出现", async () => {
		mocks.explainApproval.mockResolvedValue({
			value: JSON.stringify({ ok: true, points: ["会复制一个文件"] }),
		})
		const view = render(<ExplainApproval message={askCommand(100)} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(screen.queryByRole("button")).toBeNull())

		view.rerender(<ExplainApproval message={askCommand(200)} />)
		expect(screen.getByRole("button")).toBeTruthy()
		expect(screen.queryByText("会复制一个文件")).toBeNull()
		view.unmount()
	})

	it("卸载后响应到达不抛错", async () => {
		let resolve: ((value: unknown) => void) | undefined
		mocks.explainApproval.mockReturnValue(
			new Promise((res) => {
				resolve = res
			}),
		)
		const view = render(<ExplainApproval message={askCommand()} />)
		fireEvent.click(screen.getByRole("button"))
		await waitFor(() => expect(mocks.explainApproval).toHaveBeenCalledTimes(1))
		view.unmount()
		expect(() => resolve?.({ value: JSON.stringify({ ok: true, points: ["不会执行任何操作"] }) })).not.toThrow()
		await new Promise((r) => setTimeout(r, 10))
	})
})

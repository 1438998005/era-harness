import { afterEach, describe, expect, it } from "vitest"
import {
	clearIdentitySkipNextPrompt,
	consumeIdentitySkipNextPrompt,
	IDENTITY_SKIP_NEXT_PROMPT_KEY,
	markIdentityChosenInOnboarding,
} from "./identity"

describe("identity 跳过下一次身份询问标记", () => {
	afterEach(() => {
		sessionStorage.clear()
	})

	it("没打过标记时不跳过", () => {
		expect(consumeIdentitySkipNextPrompt()).toBe(false)
	})

	it("打过标记后只跳过一次，读取即清除", () => {
		markIdentityChosenInOnboarding()
		expect(sessionStorage.getItem(IDENTITY_SKIP_NEXT_PROMPT_KEY)).toBe("1")
		expect(consumeIdentitySkipNextPrompt()).toBe(true)
		expect(consumeIdentitySkipNextPrompt()).toBe(false)
		expect(sessionStorage.getItem(IDENTITY_SKIP_NEXT_PROMPT_KEY)).toBeNull()
	})

	it("clearIdentitySkipNextPrompt 丢弃遗留标记", () => {
		markIdentityChosenInOnboarding()
		clearIdentitySkipNextPrompt()
		expect(consumeIdentitySkipNextPrompt()).toBe(false)
	})
})

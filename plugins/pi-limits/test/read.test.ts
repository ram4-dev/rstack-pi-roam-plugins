import assert from "node:assert/strict";
import { it } from "node:test";
import { chatgptAccount, claudeAccount } from "../account.ts";
import { waitOf, whoOnChatgpt } from "../ask-provider.ts";
import type { Why } from "../contract.ts";
import {
	chatgptUsage,
	claudeCodeAccount,
	claudeCodeUsage,
	claudeProfile,
	claudeUsage,
	codexAccount,
	codexUsage,
	NoLimits,
	radiusUsage,
} from "../read.ts";

const says = (why: Why) => (error: unknown) => error instanceof NoLimits && error.why === why;
const RESET = "2026-12-24T18:00:00Z";
const AT = Date.parse(RESET);

it("Claude's rows: five hours, the week, and the week of a model", () => {
	const limits = [
		{ kind: "session", group: "session", percent: 42, resets_at: RESET, severity: "normal", is_active: true },
		{ kind: "weekly_all", group: "weekly", percent: 18, resets_at: RESET, severity: "normal", is_active: false },
		{
			...{ kind: "weekly_scoped", group: "weekly", percent: 96, resets_at: null, severity: "critical" },
			scope: { model: { display_name: "Opus" } },
		},
		{ kind: "a_new_one", group: "else", percent: 3 },
	];
	const windows = [
		{ minutes: 300, scope: "", percent: 42, resetsAt: AT },
		{ minutes: 10080, scope: "", percent: 18, resetsAt: AT },
		{ minutes: 10080, scope: "Opus", percent: 96, resetsAt: 0 },
	];
	assert.deepEqual(claudeUsage({ limits }), windows);
	const line = JSON.stringify({ type: "assistant", usage_report: { session: {}, rate_limits: { limits } } });
	assert.deepEqual(claudeCodeUsage(`{"type":"system"}\n${line}\n`), windows);
});

it("Claude's older fields, and an answer that isn't what was expected", () => {
	assert.deepEqual(claudeUsage({ five_hour: { utilization: 7.5, resets_at: RESET }, seven_day: null }), [
		{ minutes: 300, scope: "", percent: 7.5, resetsAt: AT },
	]);
	assert.throws(() => claudeUsage({ usage: 3 }), says("changed"));
	assert.throws(() => claudeUsage({ limits: [] }), says("none"));
	assert.throws(() => claudeCodeUsage(""), says("noReport"));
	assert.throws(() => claudeCodeUsage('{"usage_report":{"rate_limits":null}}'), says("noReport"));
});

it("ChatGPT's windows are named by how long they last, whichever comes first", () => {
	const answer = {
		plan_type: "pro",
		rate_limit: {
			primary_window: { used_percent: 61, limit_window_seconds: 604800, reset_at: AT / 1000 },
			secondary_window: null,
		},
		additional_rate_limits: [
			{
				limit_name: "Astra",
				rate_limit: { primary_window: { used_percent: 5, limit_window_seconds: 18000, reset_at: AT / 1000 } },
			},
		],
		spend_control: { individual_limit: { unit: "usd", limit: "50", used: "20", reset_at: AT / 1000 } },
	};
	assert.deepEqual(chatgptUsage(answer), [
		{ minutes: 10080, scope: "", percent: 61, resetsAt: AT },
		{ minutes: 300, scope: "Astra", percent: 5, resetsAt: AT },
		{ minutes: 43200, scope: "", percent: 40, resetsAt: AT, money: { used: 20, limit: 50 } },
	]);
	assert.throws(() => chatgptUsage({ rate_limit: null }), says("none"));
	assert.throws(() => chatgptUsage({ rate_limit: { primary_window: { used_percent: 4 } } }), says("changed"));
	assert.throws(() => chatgptUsage({ detail: "no" }), says("changed"));
});

it("Codex's app-server: the same windows in its own words", () => {
	const codex = {
		...{ limitId: "codex", limitName: null },
		primary: { usedPercent: 30, windowDurationMins: 300, resetsAt: AT / 1000 },
		secondary: { usedPercent: 81, windowDurationMins: 10080, resetsAt: AT / 1000 },
	};
	const result = { accountId: "acct_secret", rateLimits: codex, rateLimitsByLimitId: { codex } };
	const windows = codexUsage(`${JSON.stringify({ id: 2, result })}\n`);
	assert.deepEqual(windows, [
		{ minutes: 300, scope: "", percent: 30, resetsAt: AT },
		{ minutes: 10080, scope: "", percent: 81, resetsAt: AT },
	]);
	assert.throws(() => codexUsage('{"id":2,"error":{"code":-32600,"message":"sign in as a@b.c"}}'), says("signIn"));
	assert.throws(() => codexUsage(""), says("noReport"));
});

it("Radius's budgets: one's own and shared, never an average", () => {
	const budget = { id: "b", name: "Equipo", enabled: true };
	const limits = [
		{ period: "day", perMember: { limit: 10, used: 9, resetAt: RESET, kind: "principal" }, shared: null },
		{ period: "week", perMember: null, shared: { limit: 200, used: 20, resetAt: null } },
		{ period: "month", perMember: { limit: 9, used: 1, resetAt: null, kind: "average" }, shared: null },
	];
	assert.deepEqual(radiusUsage({ overview: { budgets: [{ budget, limits }] } }), [
		{ minutes: 1440, scope: "Equipo", percent: 90, resetsAt: AT, money: { used: 9, limit: 10 } },
		{ minutes: 10080, scope: "Equipo", percent: 10, resetsAt: 0, money: { used: 20, limit: 200 } },
	]);
	assert.throws(() => radiusUsage({ overview: { budgets: [] } }), says("noBudget"));
	assert.throws(() => radiusUsage({ ok: true }), says("changed"));
});

it("how long an address asks to wait", () => {
	assert.equal(waitOf("90"), 90_000);
	assert.equal(waitOf(new Date(AT + 5000).toUTCString(), AT), 5000);
	assert.equal(waitOf(null), 0);
	assert.equal(waitOf("soon"), 0);
});

it("whose they are: the same from Claude's address and its CLI, and from ChatGPT's token and Codex", () => {
	const claude = claudeAccount("org", "ana@example.com");
	assert.deepEqual(claudeProfile({ account: { email: "ana@example.com" }, organization: { uuid: "org" } }), claude);
	assert.deepEqual(claudeCodeAccount('{"loggedIn":true,"email":"Ana@example.com","orgId":"org"}\n'), claude);
	assert.equal(claudeCodeAccount('{"loggedIn":true,"authMethod":"api_key"}'), undefined);
	assert.throws(() => claudeCodeAccount('{"loggedIn":false}'), says("signIn"));
	const auth = { chatgpt_account_id: "w", chatgpt_user_id: "u" };
	const claims = {
		"https://api.openai.com/auth": auth,
		"https://api.openai.com/profile": { email: "ana@example.com" },
	};
	const token = `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
	const result = {
		...{ account: { type: "chatgpt", email: "ana@example.com" }, requiresOpenaiAuth: true },
		...{ userId: "u", workspaceRouting: { chatgptAccountId: "w" } },
	};
	const chat = chatgptAccount("w", "u", "ana@example.com");
	assert.deepEqual(whoOnChatgpt(token), chat);
	assert.deepEqual(codexAccount(JSON.stringify({ id: 3, result })), chat);
	assert.equal(whoOnChatgpt("sk-test"), undefined);
	assert.equal(codexAccount(JSON.stringify({ id: 3, result: { ...result, workspaceRouting: null } })), undefined);
	const out = JSON.stringify({ id: 3, result: { account: null, requiresOpenaiAuth: true } });
	assert.throws(() => codexAccount(out), says("signIn"));
});

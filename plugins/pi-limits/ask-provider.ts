// The questions Pi's server asks a provider itself. The credential comes from Pi's own `authorize`, for this one
// request to that provider's own address, and nothing of the answer but its windows is kept.
import { type Context, isChordError, PluginError } from "@earendil-works/pi-roam/v1";
import type { RequestAuth } from "@earendil-works/pi-roam/v1/providers";
import type { RadiusAccessValue } from "@earendil-works/pi-roam/v1/server/radius";
import type { LimitWindow } from "./contract.ts";
import { chatgptUsage, claudeUsage, NoLimits, radiusUsage } from "./read.ts";

const TIMEOUT_MS = 20_000;
/** An answer is a few KB: more is not what was asked. */
const MOST_BYTES = 512_000;

async function answerOf(url: URL, headers: Readonly<Record<string, string>>, context: Context): Promise<unknown> {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	const signal = context.abortSignal === undefined ? timeout : AbortSignal.any([timeout, context.abortSignal]);
	let response: Response;
	let text: string;
	try {
		// A redirect would take the credential elsewhere.
		response = await fetch(url, {
			headers: { accept: "application/json", "user-agent": "pi-roam-limits", ...headers },
			redirect: "error",
			signal,
		});
		text = await response.text();
	} catch {
		throw new NoLimits("network");
	}
	if (response.status === 429) throw new NoLimits("tooMany", waitOf(response.headers.get("retry-after")));
	if (response.status === 401 || response.status === 403) throw new NoLimits("refused");
	if (response.status >= 500) throw new NoLimits("network");
	if (!response.ok || text.length > MOST_BYTES) throw new NoLimits("changed");
	try {
		return JSON.parse(text);
	} catch {
		throw new NoLimits("changed");
	}
}

/** `Retry-After`: seconds, or a date. */
export function waitOf(header: string | null, now = Date.now()): number {
	if (header === null) return 0;
	const ms = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - now;
	return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

/** One request's token from Pi, which refreshes it when it expired. */
export async function tokenOf(authorize: () => Promise<RequestAuth>): Promise<string> {
	try {
		const token = (await authorize()).auth.apiKey;
		if (token !== undefined) return token;
	} catch (error) {
		// Pi gives a provider with an address or headers of its own a credential only for a model's request.
		if (codeOf(error) === "pi.providers.needs-model") throw new NoLimits("ownAddress");
	}
	throw new NoLimits("signIn");
}
const codeOf = (error: unknown) => (error instanceof PluginError || isChordError(error) ? error.code : undefined);

export const askClaude = async (token: string, context: Context): Promise<LimitWindow[]> =>
	claudeUsage(
		await answerOf(
			new URL("https://api.anthropic.com/api/oauth/usage"),
			{ authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
			context,
		),
	);

export async function askChatgpt(token: string, context: Context): Promise<LimitWindow[]> {
	const account = accountOf(token);
	if (account === undefined) throw new NoLimits("changed");
	const headers = { authorization: `Bearer ${token}`, "chatgpt-account-id": account };
	return chatgptUsage(await answerOf(new URL("https://chatgpt.com/backend-api/wham/usage"), headers, context));
}

/** The account a ChatGPT token is for, which its address asks for beside it. */
function accountOf(token: string): string | undefined {
	try {
		const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
		const account = claims?.["https://api.openai.com/auth"]?.chatgpt_account_id;
		return typeof account === "string" && account !== "" ? account : undefined;
	} catch {
		return undefined;
	}
}

export async function askRadius(access: RadiusAccessValue | undefined, context: Context): Promise<LimitWindow[]> {
	if (access === undefined) throw new NoLimits("signIn");
	const token = await access.token(context).catch(() => {
		throw new NoLimits("signIn");
	});
	const path = `/v1/organizations/${encodeURIComponent(access.organization)}/budgets/usage`;
	const url = new URL(path, access.gateway);
	url.searchParams.set("selection", "principal");
	url.searchParams.set("principalId", access.principal);
	return radiusUsage(await answerOf(url, { authorization: `Bearer ${token}` }, context));
}

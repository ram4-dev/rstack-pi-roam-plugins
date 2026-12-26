// What each provider answers, read into windows. Only what is used is read, so a new field breaks nothing; an answer
// without what is expected is `changed`, never a guess. Where each comes from: README.md, "De dónde sale cada dato".
import { type Account, chatgptAccount, claudeAccount } from "./account.ts";
import { DAY_MINUTES, type LimitWindow, MONTH_MINUTES, WEEK_MINUTES, type Why } from "./contract.ts";

/** Why a question gave no windows; `waitMs`: how long it asked to be left alone. */
export class NoLimits extends Error {
	readonly why: Why;
	readonly waitMs: number;
	constructor(why: Why, waitMs = 0) {
		super(`limits: ${why}`);
		this.why = why;
		this.waitMs = waitMs;
	}
}

type Json = { readonly [key: string]: unknown };
const objectOf = (value: unknown): Json | undefined =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const numberOf = (value: unknown): number | undefined => {
	const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	return typeof number === "number" && Number.isFinite(number) ? number : undefined;
};
const textOf = (value: unknown): string => (typeof value === "string" ? value.slice(0, 80) : "");
/** An ISO time or epoch seconds, as epoch ms; 0 for none. */
const timeOf = (value: unknown): number => {
	const at = typeof value === "number" ? value * 1000 : typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isFinite(at) && at > 0 ? Math.round(at) : 0;
};

const FIVE_HOURS = 5 * 60;

/** Claude's rows (`limits`), the same from its usage address and from Claude Code's `/usage`. */
function claudeRows(rows: unknown): LimitWindow[] {
	return listOf(rows).flatMap((each): LimitWindow[] => {
		const row = objectOf(each);
		const percent = numberOf(row?.percent);
		if (row === undefined || percent === undefined) return [];
		const minutes = row.group === "session" || row.kind === "session" ? FIVE_HOURS : undefined;
		const weekly = row.group === "weekly" || textOf(row.kind).startsWith("weekly") ? WEEK_MINUTES : undefined;
		const window = minutes ?? weekly;
		if (window === undefined) return [];
		const scope = objectOf(row.scope);
		const of = objectOf(scope?.model) ?? objectOf(scope?.surface);
		return [{ minutes: window, scope: textOf(of?.display_name), percent, resetsAt: timeOf(row.resets_at) }];
	});
}

/** The older shape: a field for each window. */
const CLAUDE_FIELDS = [
	["five_hour", FIVE_HOURS, ""],
	["seven_day", WEEK_MINUTES, ""],
	["seven_day_opus", WEEK_MINUTES, "Opus"],
	["seven_day_sonnet", WEEK_MINUTES, "Sonnet"],
] as const;

/** `GET https://api.anthropic.com/api/oauth/usage`. */
export function claudeUsage(answer: unknown): LimitWindow[] {
	const body = objectOf(answer);
	if (body === undefined) throw new NoLimits("changed");
	const rows = claudeRows(body.limits);
	if (rows.length > 0) return rows;
	const fields = CLAUDE_FIELDS.flatMap(([field, minutes, scope]): LimitWindow[] => {
		const window = objectOf(body[field]);
		const percent = numberOf(window?.utilization);
		return percent === undefined ? [] : [{ minutes, scope, percent, resetsAt: timeOf(window?.resets_at) }];
	});
	if (fields.length === 0) throw new NoLimits(Array.isArray(body.limits) ? "none" : "changed");
	return fields;
}

/** `GET https://api.anthropic.com/api/oauth/profile`: whose a token is. */
export function claudeProfile(answer: unknown): Account | undefined {
	const body = objectOf(answer);
	return claudeAccount(objectOf(body?.organization)?.uuid, objectOf(body?.account)?.email);
}

/** What `claude auth status --json` prints, in one line, among what else was printed. */
export function claudeCodeAccount(output: string): Account | undefined {
	const said = output
		.split("\n")
		.map((line) => objectOf(jsonOf(line)))
		.find((each) => each !== undefined && "loggedIn" in each);
	if (said?.loggedIn === false) throw new NoLimits("signIn");
	return claudeAccount(said?.orgId, said?.email);
}

/** What `claude -p /usage` prints, a JSON line each: `usage_report` is there only for a subscription. */
export function claudeCodeUsage(output: string): LimitWindow[] {
	for (const line of output.split("\n")) {
		const report = objectOf(objectOf(jsonOf(line))?.usage_report);
		if (report === undefined) continue;
		const limits = objectOf(report.rate_limits);
		if (limits === undefined) throw new NoLimits("noReport");
		const rows = claudeRows(limits.limits);
		if (rows.length === 0) throw new NoLimits(listOf(limits.limits).length === 0 ? "none" : "changed");
		return rows;
	}
	throw new NoLimits("noReport");
}

function jsonOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** A ChatGPT window, in the words of its address (`snake_case`) or of `codex app-server`. */
function chatgptWindow(value: unknown, scope: string): LimitWindow[] {
	const window = objectOf(value);
	const percent = numberOf(window?.used_percent ?? window?.usedPercent);
	const seconds = numberOf(window?.limit_window_seconds);
	const minutes = seconds === undefined ? numberOf(window?.windowDurationMins) : seconds / 60;
	// Without its length there is no saying which window it is.
	if (percent === undefined || minutes === undefined || minutes <= 0) return [];
	return [{ minutes: Math.round(minutes), scope, percent, resetsAt: timeOf(window?.reset_at ?? window?.resetsAt) }];
}

/** A workspace's own cap on a member, only in dollars: credits are no money. */
function chatgptCap(value: unknown): LimitWindow[] {
	const cap = objectOf(value);
	const used = numberOf(cap?.used);
	const limit = numberOf(cap?.limit);
	if (cap?.unit !== "usd" || used === undefined || limit === undefined || limit <= 0) return [];
	const resetsAt = timeOf(cap.reset_at ?? cap.resetsAt);
	return [{ minutes: MONTH_MINUTES, scope: "", percent: (used / limit) * 100, resetsAt, money: { used, limit } }];
}

/** `GET https://chatgpt.com/backend-api/wham/usage`. */
export function chatgptUsage(answer: unknown): LimitWindow[] {
	const body = objectOf(answer);
	if (body === undefined || !("rate_limit" in body)) throw new NoLimits("changed");
	const of = (limit: unknown, scope: string) => {
		const windows = objectOf(limit);
		return [...chatgptWindow(windows?.primary_window, scope), ...chatgptWindow(windows?.secondary_window, scope)];
	};
	const found = [
		...of(body.rate_limit, ""),
		...listOf(body.additional_rate_limits).flatMap((each) => {
			const extra = objectOf(each);
			return of(extra?.rate_limit, textOf(extra?.limit_name));
		}),
		...chatgptCap(objectOf(body.spend_control)?.individual_limit),
	];
	if (found.length === 0) throw new NoLimits(body.rate_limit === null ? "none" : "changed");
	return found;
}

/** What `codex app-server` answered to the question `id`, one JSON line. */
const codexAnswer = (output: string, id: number): Json | undefined =>
	output
		.split("\n")
		.map((line) => objectOf(jsonOf(line)))
		.find((each) => each?.id === id);

/** The answer of `account/read`. */
export function codexAccount(output: string): Account | undefined {
	const result = objectOf(codexAnswer(output, WHO_ID)?.result);
	if (result?.account === null && result.requiresOpenaiAuth === true) throw new NoLimits("signIn");
	const account = objectOf(result?.account);
	return chatgptAccount(objectOf(result?.workspaceRouting)?.chatgptAccountId, result?.userId, account?.email);
}

/** The answer of `account/rateLimits/read`. */
export function codexUsage(output: string): LimitWindow[] {
	const answer = codexAnswer(output, READ_ID);
	if (answer === undefined) throw new NoLimits("noReport");
	const result = objectOf(answer.result);
	// Its own words may name the account: only that it refused is told.
	if (result === undefined) throw new NoLimits(objectOf(answer.error) === undefined ? "changed" : "signIn");
	const byId = objectOf(result.rateLimitsByLimitId);
	const main = objectOf(result.rateLimits);
	const limits = byId === undefined ? [main] : Object.values(byId).map(objectOf);
	const found = limits.flatMap((limit) => {
		const scope = limit?.limitId === "codex" || limit?.limitId === main?.limitId ? "" : textOf(limit?.limitName);
		return [
			...chatgptWindow(limit?.primary, scope),
			...chatgptWindow(limit?.secondary, scope),
			...chatgptCap(limit?.individualLimit),
		];
	});
	if (found.length === 0) throw new NoLimits(main === undefined ? "changed" : "none");
	return found;
}
/** The ids `codex app-server` answers the readings with (`ask-machine.ts`). */
export const READ_ID = 2;
export const WHO_ID = 3;

const RADIUS_PERIODS: Readonly<Record<string, number>> = {
	five_hours: FIVE_HOURS,
	day: DAY_MINUTES,
	week: WEEK_MINUTES,
	month: MONTH_MINUTES,
};

/** Radius's `GET /v1/organizations/{organization}/budgets/usage`, for the principal that asks. */
export function radiusUsage(answer: unknown): LimitWindow[] {
	const overview = objectOf(objectOf(answer)?.overview);
	if (!Array.isArray(overview?.budgets)) throw new NoLimits("changed");
	const found = overview.budgets.flatMap((each): LimitWindow[] => {
		const budget = objectOf(each);
		const named = objectOf(budget?.budget);
		if (named?.enabled === false) return [];
		return listOf(budget?.limits).flatMap((one) => {
			const limit = objectOf(one);
			const minutes = RADIUS_PERIODS[textOf(limit?.period)];
			if (minutes === undefined) return [];
			return [limit?.perMember, limit?.shared].flatMap((cap): LimitWindow[] => {
				const money = objectOf(cap);
				const used = numberOf(money?.used);
				const most = numberOf(money?.limit);
				// An average over the members is nobody's own use.
				if (used === undefined || most === undefined || most <= 0 || money?.kind === "average") return [];
				return [
					{
						minutes,
						scope: textOf(named?.name),
						percent: (used / most) * 100,
						resetsAt: timeOf(money?.resetAt),
						money: { used, limit: most },
					},
				];
			});
		});
	});
	if (found.length === 0) throw new NoLimits("noBudget");
	return found;
}

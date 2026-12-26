// What the page reads: each provider's limits as it last told them, and what the sessions its reader may read consumed.
// Nothing here carries a credential, a header, a mail or an account's own id, only a digest of it: a failure is one of
// `WHYS`, never its text.
import {
	arr,
	bool,
	int,
	KindName,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { limitsPlugin } from "./plugin.ts";

/** Pi's kinds, by name: this plugin asks only these, so a credential goes to its own provider alone. */
export const KINDS = {
	anthropic: "pi.providers.anthropic",
	openai: "pi.providers.openai",
	openaiCodex: "pi.providers.openai-codex",
	compatible: "pi.providers.compatible",
	radius: "pi.radius.models",
	claudeCode: "ram4.antigravity.claude-code",
	codex: "ram4.antigravity.codex",
	antigravity: "ram4.antigravity.provider",
	openCode: "ram4.antigravity.opencode",
} as const;

/** A harness's turns: Pi counts their input by the length of the chat, not by what the CLI spent. */
export const isEstimated = (kind: string): boolean => kind.startsWith("ram4.antigravity.");

const TYPES: Readonly<Record<string, string>> = { [KINDS.radius]: "radius", [KINDS.antigravity]: "antigravity" };
/** pi-ai's id of the provider whose accounts are things of `kind`. */
export const typeOf = (kind: string): string => TYPES[kind] ?? kind.slice(kind.lastIndexOf(".") + 1);

export const DAY_MINUTES = 24 * 60;
export const WEEK_MINUTES = 7 * DAY_MINUTES;
export const MONTH_MINUTES = 30 * DAY_MINUTES;

/** One limit as its provider tells it: how long its window is, and how much of it is used. */
export const LimitWindow = obj({
	minutes: int(),
	/** What it is of, when not of everything: a model, a budget. */
	scope: str(),
	/** 0 to 100, or above once over. */
	percent: num(),
	/** Epoch ms; 0: it didn't say. */
	resetsAt: int(),
	/** In dollars, where the limit is money. */
	money: opt(obj({ used: num(), limit: num() })),
});
export type LimitWindow = Static<typeof LimitWindow>;

/** Why a provider shows no limit (the first seven), or why its last question failed. */
export const WHYS = [
	"none",
	"apiKey",
	"chatgpt",
	"ownAddress",
	"noBudget",
	"noReport",
	"unknown",
	"signIn",
	"refused",
	"tooMany",
	"network",
	"changed",
	"offline",
	"notInstalled",
	"noAccount",
] as const;
export type Why = (typeof WHYS)[number];

/** A provider of the place, whether or not it tells a limit. */
export const Provider = obj({
	provider: ProviderId,
	kind: KindName,
	/** pi-ai's id of the provider, by which what was consumed is told. */
	type: str(),
	name: str(),
});
export type Provider = Static<typeof Provider>;

/** One account's limits, wherever it is signed in; or a provider's, when it has no account that can be told. */
export const AccountLimits = obj({
	/** `family:digest` of an account, the same on every machine; `family:` while it is being asked; else the provider's own. */
	id: str(),
	/** Those of one family may be of one account: Claude Code and Pi's Anthropic. */
	family: str(),
	/** `unknown`: signed in, but nothing says as whom, so it is joined to none. `none`: no account to speak of. */
	account: oneOf("known", "unknown", "asking", "none"),
	providers: arr(ProviderId),
	kind: KindName,
	name: str(),
	/** What tells it from another account of its family here; `""`: there is no other. */
	hint: str(),
	/** Where it is signed in; `""`: in Pi itself. `reached`: it can be asked there now. */
	places: arr(obj({ machine: str(), reached: bool() })),
	/** `waiting`: not asked yet. `silent`: it tells no limit. `failed`: `windows` are of `at`, from before. */
	state: oneOf("waiting", "ok", "silent", "failed"),
	why: oneOf(...WHYS),
	/** Whether what told it is documented for this use. */
	documented: bool(),
	/** When it last told; 0: never. */
	at: int(),
	windows: arr(LimitWindow),
});
export type AccountLimits = Static<typeof AccountLimits>;

/** Harnesses that say nothing from a machine, and why: a line of the panel, and nothing in the bar. */
export const Apart = obj({ machine: str(), why: oneOf(...WHYS), names: arr(str()) });
export type Apart = Static<typeof Apart>;

export const Totals = obj({ input: int(), output: int(), cacheRead: int(), cacheWrite: int(), cost: num() });
export type Totals = Static<typeof Totals>;

/** What was consumed from the first of `starts` on, in the sessions the reader may read. */
export const Report = obj({
	/** When this Pi began to count, epoch ms. */
	since: int(),
	/** One for each of `starts`: from it to the next. */
	buckets: arr(Totals),
	/** `type`: a provider's, as `Provider` says it; the accounts of one type are together. */
	models: arr(obj({ type: str(), model: str(), totals: Totals })),
	/** Those that took the most, the first first. */
	sessions: arr(obj({ session: SessionId, totals: Totals })),
	sessionCount: int(),
});
export type Report = Static<typeof Report>;

/** The providers of `workspace` that its reader may see there; asked again only while someone holds this. */
export const Limits = limitsPlugin.remote("limits", {
	version: 2,
	params: { workspace: WorkspaceId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		providers: whileFollowed(arr(Provider)),
		accounts: whileFollowed(arr(AccountLimits)),
		apart: whileFollowed(arr(Apart)),
	},
	methods: {
		/** Asks now those not asked in the last minute; one that said to wait keeps its wait. */
		refresh: method(obj({}), nul()),
		report: method(obj({ starts: arr(int(), { min: 1, max: 32 }) }), Report),
	},
});

/** What each person sees: the bar, and what is left out of it: an account, or a provider with all its accounts. */
export const Shown = limitsPlugin.preference<{ bar: boolean; hidden: string[] }>("shown", {
	version: 1,
	schema: obj({ bar: bool(), hidden: arr(str(), { max: 200 }) }),
	default: { bar: true, hidden: [] },
});

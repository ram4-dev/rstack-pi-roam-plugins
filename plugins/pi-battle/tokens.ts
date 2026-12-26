// How many tokens each person used, from what Limits counts by session and hour. A session is its maker's: Pi gives who
// makes one Admin there by a row of its own. One made by an agent has none, and it is of whoever made the place it is in
// (a collie's, for one), up to Pi's owner. Where two could be, it is nobody's.
import {
	arr,
	type Context,
	type Ctx,
	int,
	Locate,
	method,
	NO_THING,
	NOT_ASKED,
	num,
	obj,
	type PiRoamPrincipal,
	plugin,
	SessionId,
	ShareList,
	type Static,
	str,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { DAYS } from "./level.ts";

const TOTALS = { input: int(), output: int(), cacheRead: int(), cacheWrite: int(), cost: num() };
const Hour = obj({ hour: int(), session: SessionId, provider: str(), model: str(), ...TOTALS });
/** Limits' own store (pi-limits/store.ts), as far as its contract goes: `test/server.test.ts` plays with the real one. */
const Consumed = plugin("ram4.limits").local("store", {
	version: 1,
	params: {},
	members: {
		begin: method(obj({ now: int() }), int()),
		tell: method(
			obj({
				...{ session: SessionId, madeAt: int(), now: int() },
				spent: arr(obj({ provider: str(), model: str(), ...TOTALS })),
			}),
		),
		hours: method(obj({ from: int() }), arr(Hour)),
		forget: method(obj({ session: SessionId })),
	},
});

type Host = Pick<ServerRuntime["host"], "root">;
export type Used = { readonly tokens: number; readonly sessions: number };
/** `undefined`: Limits isn't there to tell. */
export type AllUsed = ReadonlyMap<string, Used> | undefined;

/** Without Limits nobody answers, so it is not waited for long. */
const PATIENCE_MS = 4_000;
const AT_ONCE = 16;
/** Who made a session doesn't change. */
export type Makers = Map<SessionId, string>;

function isHour(value: unknown): value is Static<typeof Hour> {
	const hour = value as Partial<Static<typeof Hour>> | null;
	return (
		typeof hour?.session === "string" &&
		[hour.input, hour.output, hour.cacheRead, hour.cacheWrite].every((each) => Number.isFinite(each) && each! >= 0)
	);
}

/** Never rejects. */
export async function allUsed(host: Host, makers: Makers, context: Context): Promise<AllUsed> {
	const hours = await host
		.root(
			async (ctx) => (await ctx.get(Consumed, {})).hours({ from: Date.now() - DAYS * 24 * 3_600_000 }, ctx),
			withAbortSignal(AbortSignal.timeout(PATIENCE_MS), context),
		)
		.catch(() => undefined);
	// Another Limits may count in another way: then it isn't told, and everybody is at the lowest level.
	if (!Array.isArray(hours) || !hours.every(isHour)) return undefined;
	const sessions = new Map<SessionId, number>();
	for (const { session, input, output, cacheRead, cacheWrite } of hours)
		sessions.set(session, (sessions.get(session) ?? 0) + input + output + cacheRead + cacheWrite);
	const unknown = [...sessions.keys()].filter((session) => !makers.has(session));
	for (let at = 0; at < unknown.length; at += AT_ONCE)
		await Promise.all(
			unknown.slice(at, at + AT_ONCE).map(async (session) => {
				const maker = await host.root((ctx) => makerOf(session, ctx), context).catch(() => undefined);
				if (maker !== undefined) makers.set(session, maker);
			}),
		);
	const used = new Map<string, Used>();
	for (const [session, tokens] of sessions) {
		const person = makers.get(session);
		if (person === undefined || tokens === 0) continue;
		const before = used.get(person) ?? { tokens: 0, sessions: 0 };
		used.set(person, { tokens: before.tokens + tokens, sessions: before.sessions + 1 });
	}
	return used;
}

/** Who made `session`; for one made by agents, who made the nearest place it is in, and Pi's owner at the top. */
async function makerOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<string | undefined> {
	const located = await ctx.get(Locate, { ...NOT_ASKED, workspace: session });
	const above = located.located.value.kind === "ready" ? located.located.value.path : [];
	located.release();
	const places = [session, ...above.map(({ workspace }) => workspace).reverse()];
	for (const place of new Set<WorkspaceId>(places)) {
		const share = await ctx.get(ShareList, { workspace: place, thing: NO_THING });
		const watch = await share.list.watch(ctx);
		await watch.stop();
		share.release();
		const admins = watch.value.rows.flatMap(({ party, role, rowHere, by }) =>
			party.kind === "person" && role === "admin" && rowHere ? [{ person: party.person, by }] : [],
		);
		// Its maker's row is written by Pi itself; one written by hand is of somebody who was let in later.
		const made = admins.find(({ by }) => by.kind === "system") ?? (admins.length === 1 ? admins[0] : undefined);
		if (made !== undefined) return made.person;
		if (admins.length > 1) return undefined;
	}
	return undefined;
}

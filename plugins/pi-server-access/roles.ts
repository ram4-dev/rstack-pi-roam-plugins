// Pi's roles, as this plugin reads and writes them. A session loses Work on This device by a row of its own on that
// machine (`none`), which nothing but Admin of all of Pi passes. It writes as the machine's owner, whom Pi never locks out,
// and Pi's answer is always asked for: nothing here is remembered.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	ShareList,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, OneThing, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { within } from "./limits.ts";

export type Root = Ctx<PiRoamPrincipal>;
/** How one is Admin of all of Pi: by a role, with these plugin roles; or for a while (an elevation). */
export type Admin = { readonly role: boolean; readonly lent: boolean; readonly extras: readonly string[] };
/**
 * What one has on the machine of its own. `row`: its role; `""`: none; `none`: kept out. A row that keeps one out is in no
 * list of Pi's: it is what is left when the machine isn't hidden in the session's place, and Pi still doesn't give it.
 */
export type Own = { readonly row: string; readonly may: boolean };

/** What a list of roles calls the place itself. */
const PLACE = "" as ThingId;

export class Roles {
	readonly #runtime: () => ServerRuntime;
	readonly #late = new Map<string, Promise<unknown>>();
	#root!: Root;
	owner!: PersonId;
	things!: Reference<typeof Things>;
	pi!: WorkspaceId;
	device!: ThingId;

	constructor(runtime: () => ServerRuntime) {
		this.#runtime = runtime;
	}

	async open(root: Root): Promise<void> {
		this.#root = root;
		this.things = await root.get(Things, {});
		this.pi = await this.things.pi({}, root);
		this.owner = await this.things.owner({}, root);
		const { thing } = await root.get(OneThing, { kind: ThisDevice.name });
		this.device = (await until(thing, (id) => id !== "", root)) as ThingId;
	}

	/** `fn` as Pi's server; what it holds goes when it ends. */
	asServer = <T>(what: string, fn: (own: Root) => Promise<T>): Promise<T> =>
		within(what, this.#runtime().host.root(fn, this.#root) as Promise<T>);

	/** `fn` as the machine's owner. */
	asOwner = <T>(what: string, fn: (own: Root) => Promise<T>): Promise<T> => within(what, this.#asOwner(fn));

	#asOwner = <T>(fn: (own: Root) => Promise<T>): Promise<T> =>
		this.#runtime().host.root(fn, this.#root, {
			principal: { kind: "person", person: this.owner, name: "" },
		}) as Promise<T>;

	/** The same, for what changes something of `about`. */
	change(what: string, about: string, fn: (own: Root) => Promise<unknown>): Promise<unknown> {
		const change = this.#asOwner(fn);
		const all = Promise.allSettled([this.#late.get(about), change]).then(() => {
			if (this.#late.get(about) === all) this.#late.delete(about);
		});
		this.#late.set(about, all);
		return within(what, change);
	}

	/** Ends once Pi answered all changes of `about`: until then, any may still be written. */
	late = (about: string): Promise<unknown> | undefined => this.#late.get(about);

	/** The ticks the agents of `session` have on `thing`, seen from `workspace`. */
	async ticks(session: SessionId, workspace: WorkspaceId, thing: ThingId | WorkspaceId): Promise<readonly string[]> {
		const asked = { workspace, thing, callerKey: callerKey({ kind: "worker", session }) };
		return (await within("Pi's answer", this.things.answerOf(asked, this.#root)))?.ticks ?? [];
	}

	async may(session: SessionId): Promise<boolean> {
		return (await this.ticks(session, session, this.device)).includes("work");
	}

	async own(session: SessionId): Promise<Own> {
		const may = await this.may(session);
		return this.asOwner("a role on the machine", async (own) => {
			const { list } = await own.get(ShareList, { workspace: this.pi, thing: this.device });
			const found = (await until(list, () => true, own)).rows.find(
				({ party, rowHere, from }) =>
					party.kind === "agent" && party.session === session && rowHere && from === null,
			);
			if (found !== undefined) {
				const { elevation, set } = found;
				return { row: elevation?.decides === true ? elevation.under : set, may };
			}
			if (may) return { row: "", may };
			const things = await own.get(ThingsList, { workspace: session, kind: ThisDevice.name, from: "" });
			const { rows } = await until(things.list, () => true, own);
			const hidden = rows.some((row) => row.thing === this.device && row.hidden);
			return { row: hidden ? "" : "none", may };
		});
	}

	/** The sessions whose agents are Admin of all of Pi. */
	admins(): Promise<ReadonlyMap<string, Admin>> {
		return this.asOwner("who administers Pi", async (own) => {
			const admins = new Map<string, Admin>();
			for (const thing of [PLACE, this.device]) {
				const { list } = await own.get(ShareList, { workspace: this.pi, thing });
				for (const { party, set, elevation, extrasHere } of (await until(list, () => true, own)).rows) {
					if (party.kind !== "agent") continue;
					// One over the machine alone is its own role there, and goes with it.
					const role = thing === PLACE && (elevation?.decides === true ? elevation.under : set) === "admin";
					if (!role && elevation === null) continue;
					const had = admins.get(party.session);
					admins.set(party.session, {
						role: role || had?.role === true,
						lent: elevation !== null || had?.lent === true,
						extras: thing === this.device ? (had?.extras ?? []) : extrasHere,
					});
				}
			}
			return admins;
		});
	}

	#share(
		session: SessionId,
		fn: (share: NonNullable<ReturnType<typeof shareOf>>, own: Root) => Promise<unknown>,
	): Promise<unknown> {
		return this.change("a role", session, async (own) => {
			const share = shareOf(await own.get(Workspace, { workspace: this.pi }));
			if (share === undefined) throw new Error("Pi's owner has no Share there");
			return fn(share, own);
		});
	}

	/** Writes `session`'s own role on the machine: `""` leaves what Pi gives every session. */
	setRow(session: SessionId, row: string): Promise<unknown> {
		const party = { kind: "agent", session } as const;
		return this.#share(session, (share, own) =>
			row === ""
				? share.unsetRole({ party, thing: this.device }, own)
				: share.setRole({ party, role: row as "none", thing: this.device }, own),
		);
	}

	lower(session: SessionId, { role, lent }: Admin): Promise<unknown> {
		const party = { kind: "agent", session } as const;
		return this.#share(session, async (share, own) => {
			if (lent) await share.takeBack({ party }, own);
			if (role) await share.unsetRole({ party }, own);
		});
	}

	raise(session: SessionId, extras: readonly string[]): Promise<unknown> {
		const party = { kind: "agent", session } as const;
		return this.#share(session, async (share, own) => {
			await share.setRole({ party, role: "admin" }, own);
			for (const extra of extras) await share.setRoleExtra({ party, extra, on: true }, own);
		});
	}
}

const shareOf = (held: Awaited<ReturnType<typeof placeOf>>) => withTicks(held, "share");
const placeOf = (root: Root) => root.get(Workspace, { workspace: "" as WorkspaceId });

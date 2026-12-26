// The MCP servers that are a program on Pi's machine. Each is a door: whoever may use it makes that program do things
// there, without the machine's role; and an agent that had it may have made one that never stops. So one that a session
// without the machine could use is turned off, for everyone: its address becomes one where nothing answers. How it was is
// noted first, and put back only when a person gives back what was taken.
//
// Where they are reached is read from the MCP plugin's own store, bound by name and version because no entry of Pi's API
// exports it, and because holding the server to ask it would start its program. On a Pi where it is another, each is
// told as one that can't be turned off.

import {
	arr,
	bool,
	FolderColumn,
	int,
	keyed,
	lit,
	method,
	nul,
	obj,
	opt,
	PluginName,
	plugin,
	type Reference,
	reportError,
	type SessionId,
	str,
	type ThingId,
	union,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerId, McpServerKind, McpTransport } from "@earendil-works/pi-roam/v1/mcp";
import { each, Lines, over, within, words } from "./limits.ts";
import { accessPlugin } from "./plugin.ts";
import type { Roles, Root } from "./roles.ts";
import type { Noted, Stopped } from "./store.ts";

type Server = { readonly server: ThingId; readonly name: string };
/** Those without the machine now: the ones there, and the ones in the archive. */
export type Without = { readonly here: readonly SessionId[]; readonly away: readonly SessionId[] };
type Doors = Map<ThingId, { readonly name: string; readonly users: ReadonlySet<SessionId> }>;
type Write = (write: { stopped?: Stopped[]; started?: ThingId[]; notes?: Noted[] }) => Promise<void>;

export const AllMcp = accessPlugin.selection("mcp", { kinds: [McpServerKind], depth: "everything", sort: [] });

/** The discard port, which only the system's administrator could answer on. */
const NOWHERE = "http://127.0.0.1:9/turned-off-by-server-access";
const Stored = obj({
	transport: union([
		obj({ kind: lit("http"), url: str() }),
		obj({ kind: lit("stdio"), command: str(), args: arr(str()), folder: opt(FolderColumn) }),
		nul(),
	]),
	alias: str(),
	source: str(),
	token: str(),
	retired: arr(str()),
	life: str(),
});
const Writer = union([
	obj({ kind: lit("caller") }),
	obj({ kind: lit("keeper"), keeper: PluginName, file: str({ min: 1 }), generation: int({ min: 1 }) }),
]);
/** Whole, as Chord takes no part of a contract. Only `servers` is read, and nothing is written through it. */
export const McpStore = plugin("pi.mcp").local("store", {
	version: 1,
	params: {},
	members: {
		servers: keyed(Stored),
		make: method(obj({ server: McpServerId, transport: McpTransport, source: str() })),
		setTransport: method(
			obj({ server: McpServerId, transport: McpTransport, writer: Writer, life: opt(str()) }),
			union([lit("written"), lit("unchanged"), lit("gone")]),
		),
		recover: method(obj({ server: McpServerId })),
		setAlias: method(obj({ server: McpServerId, alias: str() })),
		setToken: method(obj({ server: McpServerId, token: str({ min: 1 }), url: str() }), bool()),
		dropToken: method(obj({ server: McpServerId })),
		forget: method(obj({ server: McpServerId, tokens: arr(str()) })),
		clear: method(obj({ server: McpServerId })),
		ids: method(obj({}), arr(McpServerId)),
	},
});

export class Mcp {
	readonly #roles: Roles;
	readonly #write: Write;
	#root!: Root;
	#store: Reference<typeof McpStore> | undefined;
	#stopped = new Map<ThingId, Stopped>();
	/** Those that run programs here still, for all that sessions without the machine may use them. */
	readonly #doors: Doors = new Map();
	/** One thing at a time about one server: turning it off and giving it back never cross. */
	readonly #lines = new Lines<ThingId>();
	/** The change of a server that Pi hasn't answered yet: it may still come, so nothing is decided over it. */
	readonly #pending = new Map<ThingId, Promise<unknown>>();

	/** Why those that were given back are not on again. */
	readonly #stuck = new Map<ThingId, string>();
	/** Where each is now: a person may move it while it is off. */
	readonly #placeOf: (server: ThingId) => WorkspaceId | undefined;

	constructor(roles: Roles, write: Write, placeOf: (server: ThingId) => WorkspaceId | undefined) {
		this.#placeOf = placeOf;
		this.#roles = roles;
		this.#write = write;
	}

	open(stopped: readonly Stopped[], root: Root): void {
		this.#root = root;
		this.#stopped = new Map(stopped.map((one) => [one.server, one]));
	}

	async #transportOf(server: ThingId): Promise<McpTransport | null> {
		this.#store ??= await within("Pi's MCP servers", this.#root.get(McpStore, {}));
		const kept = await within("an MCP server", this.#store.servers.get(server as string, this.#root));
		return (kept?.transport ?? null) as McpTransport | null;
	}

	/** Changes how `server` is reached, and answers whether it is seen so. */
	async #reach(server: ThingId, transport: McpTransport): Promise<boolean> {
		const workspace = this.#placeOf(server);
		if (workspace === undefined) throw new Error("it is in no place that is open now");
		const change = this.#roles.asOwnerUnbound(async (own) => {
			const held = await own.get(McpServerKind.contract, { workspace, thing: server as McpServerId });
			await withTicks(held, "configure")!.setTransport({ transport }, own);
		});
		const settled = change.then(
			() => this.#pending.delete(server),
			() => this.#pending.delete(server),
		);
		this.#pending.set(server, settled);
		await within("an MCP server", change);
		return same(await this.#transportOf(server), transport);
	}

	/** Those of `sessions` that may use `server`; one that Pi doesn't answer for may. */
	async #usersOf(server: ThingId, sessions: readonly SessionId[]): Promise<SessionId[]> {
		const users: SessionId[] = [];
		await each(sessions, async (session) => {
			const ticks = await this.#roles.ticks(session, session, server).catch(() => ["use"]);
			if (ticks.includes("use")) users.push(session);
		});
		return users;
	}

	/**
	 * Turns off each of `servers` with a program here that one without the machine may use, and goes on with what was left
	 * halfway. It puts back none that a person didn't give back.
	 */
	async shut(servers: readonly Server[], cut: () => Without): Promise<void> {
		const there = new Set(servers.map(({ server }) => server));
		for (const server of this.#doors.keys()) if (!there.has(server)) this.#doors.delete(server);
		const others = [...this.#stopped.values()].filter(({ server }) => !there.has(server));
		await each([...servers, ...others], (one) => this.#look(one, cut).catch(() => undefined));
	}

	/** Keeps a person's word: what is off is to be on again, unless one without the machine may use it. */
	async release(only?: ThingId): Promise<void> {
		await each([...this.#stopped.keys()], async (server) => {
			if (only !== undefined && only !== server) return;
			await this.#lines.in(server, async () => {
				const noted = this.#stopped.get(server);
				if (noted !== undefined && noted.phase !== "back") await this.#keep({ ...noted, phase: "back" });
			});
		});
	}

	/** The same, and does it. */
	async giveBack(cut: () => Without, only?: ThingId): Promise<void> {
		await this.release(only);
		const those = [...this.#stopped.values()].filter(({ server }) => only === undefined || only === server);
		await each(those, (one) =>
			this.#look(one, cut).catch((error) => {
				if (only !== undefined) throw error;
			}),
		);
	}

	/** Settles one. What fails is told, and tried again at the next round. */
	#look({ server, name }: Server, cut: () => Without): Promise<void> {
		return this.#lines.in(server, async () => {
			try {
				await this.#settle({ server, name }, cut());
				this.#stuck.delete(server);
			} catch (error) {
				if (over(this.#root)) return;
				const back = this.#stopped.get(server)?.phase === "back";
				if (!(back ? this.#stuck : this.#doors).has(server))
					reportError("server access: an MCP server is not as it should be yet", error, this.#root);
				if (back) this.#stuck.set(server, words(error));
				// Not known: whoever is without the machine may use it.
				else this.#doors.set(server, { name, users: new Set(cut().here) });
				throw error;
			}
		});
	}

	/** Makes one server be as it should, by who is without the machine now. In its line. */
	async #settle({ server, name }: Server, { here, away }: Without): Promise<void> {
		await within("an MCP server's last change", this.#pending.get(server) ?? Promise.resolve());
		const noted = this.#stopped.get(server);
		if (noted === undefined && here.length === 0) {
			this.#doors.delete(server);
			return;
		}
		const now = await this.#transportOf(server);
		const users = noted !== undefined || now?.kind === "stdio" ? await this.#usersOf(server, here) : [];
		const were = noted?.users.split("\n") ?? [];
		if (users.length === 0) {
			this.#doors.delete(server);
			// One in the archive can't be asked for: what was noted says whether it is off for it too.
			if (noted?.phase !== "back") return;
			if (were.some((session) => away.includes(session as SessionId))) await this.#keep({ ...noted, phase: "off" });
			else await this.#back(noted, now);
			return;
		}
		const door = () => this.#doors.set(server, { name, users: new Set(users) });
		// One that a config file keeps is that file's.
		if (
			noted === undefined &&
			(await within("an MCP server", this.#roles.things.keptOf({ thing: server }, this.#root))) !== null
		) {
			door();
			return;
		}
		const was = noted === undefined ? now! : (JSON.parse(noted.transport) as McpTransport);
		const stopped: Stopped = {
			...{ server, name, transport: JSON.stringify(was), users: [...new Set([...were, ...users])].join("\n") },
			phase: noted?.phase === "off" || isOff(now) ? "off" : "turning",
		};
		if (stopped.users !== noted?.users || stopped.phase !== noted.phase) await this.#keep(stopped);
		if (!isOff(now)) {
			// Someone reaches it some other way by now: that is not this plugin's to undo.
			if (stopped.phase === "off" || !same(now, was)) {
				if (now?.kind === "stdio") door();
				else this.#doors.delete(server);
				return;
			}
			if (!(await this.#reach(server, OFF))) throw new Error(`${name} is still on`);
			await this.#keep({ ...stopped, phase: "off" }, [{ act: "mcpOff", who: "", name }]);
		}
		this.#doors.delete(server);
	}

	/** Its note goes only once it is seen to be as it was, or as someone else put it. */
	async #back({ server, name, transport }: Stopped, now: McpTransport | null): Promise<void> {
		const was = JSON.parse(transport) as McpTransport;
		if (isOff(now) && !(await this.#reach(server, was))) throw new Error(`${name} is not as it was yet`);
		const act = isOff(now) || same(now, was) ? "mcpOn" : "mcpChanged";
		await this.#write({ started: [server], notes: [{ act, who: "", name }] });
		this.#stopped.delete(server);
	}

	async #keep(stopped: Stopped, notes: Noted[] = []): Promise<void> {
		await this.#write({ stopped: [stopped], notes });
		this.#stopped.set(stopped.server, stopped);
	}

	/** The names of those with a program here that one of `sessions` may use. */
	async usedBy(
		servers: readonly Pick<Server, "server" | "name">[],
		sessions: readonly SessionId[],
	): Promise<string[]> {
		const names: string[] = [];
		for (const { server, name } of servers) {
			if ((await this.#transportOf(server).catch(() => null))?.kind !== "stdio") continue;
			if ((await this.#usersOf(server, sessions)).length > 0) names.push(name);
		}
		return names;
	}

	doorsOf(session: SessionId): string[] {
		return [...this.#doors.values()].flatMap(({ name, users }) => (users.has(session) ? [name] : []));
	}

	/** Those that are off; `free`: nobody of `cut` is left for whom it was turned off. */
	off(cut: readonly SessionId[]): { server: ThingId; name: string; free: boolean; why: string }[] {
		return [...this.#stopped.values()]
			.filter(({ server, phase }) => phase === "back" || !this.#doors.has(server))
			.map(({ server, name, users }) => {
				const noted = new Set(users.split("\n"));
				const free = !cut.some((session) => noted.has(session));
				return { server, name, free, why: this.#stuck.get(server) ?? "" };
			});
	}
}

const OFF: McpTransport = { kind: "http", url: NOWHERE };
/** Whether both reach it the same way, whatever the order Pi keeps their fields in. */
function same(a: McpTransport | null, b: McpTransport): boolean {
	if (a?.kind === "http" && b.kind === "http") return a.url === b.url;
	if (a?.kind !== "stdio" || b.kind !== "stdio") return false;
	return a.command === b.command && a.folder === b.folder && JSON.stringify(a.args) === JSON.stringify(b.args);
}
const isOff = (transport: McpTransport | null): boolean => same(transport, OFF);

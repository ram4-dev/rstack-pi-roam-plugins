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
import { each, over, within } from "./limits.ts";
import { accessPlugin } from "./plugin.ts";
import type { Roles, Root } from "./roles.ts";
import type { Noted, Stopped } from "./store.ts";

type Server = { readonly server: ThingId; readonly name: string; readonly place: WorkspaceId };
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
	/** One was cut, and these were not looked at since. */
	stale = false;
	readonly #roles: Roles;
	readonly #write: Write;
	#root!: Root;
	#store: Reference<typeof McpStore> | undefined;
	#stopped = new Map<ThingId, Stopped>();
	/** Those that run programs here still, for all that sessions without the machine may use them. */
	#doors: Doors = new Map();

	constructor(roles: Roles, write: Write) {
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

	#reach({ server, place }: Pick<Server, "server" | "place">, transport: McpTransport): Promise<unknown> {
		return this.#roles.asOwner("an MCP server", async (own) => {
			const held = await own.get(McpServerKind.contract, { workspace: place, thing: server as McpServerId });
			await withTicks(held, "configure")!.setTransport({ transport }, own);
		});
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

	/** Turns off each of `servers` with a program here that one of `cut` may use. What one it turned off is by now, stays. */
	async shut(servers: readonly Server[], cut: readonly SessionId[]): Promise<void> {
		this.stale = false;
		const doors: Doors = new Map();
		for (const one of cut.length === 0 ? [] : servers) {
			const { server, name } = one;
			const stopped = this.#stopped.get(server);
			let users: SessionId[] = [];
			try {
				const transport = await this.#transportOf(server);
				if (transport?.kind !== "stdio" && !(stopped !== undefined && isOff(transport))) continue;
				users = await this.#usersOf(server, cut);
				if (users.length === 0) continue;
				if (stopped !== undefined) {
					const all = [...new Set([...stopped.users.split("\n"), ...users])].join("\n");
					if (all !== stopped.users) await this.#keep({ ...stopped, users: all });
					// Someone reaches it some other way by now: that is not this plugin's to undo.
					if (!isOff(transport)) doors.set(server, { name, users: new Set(users) });
					continue;
				}
				// One that a config file keeps is that file's.
				if ((await within("an MCP server", this.#roles.things.keptOf({ thing: server }, this.#root))) !== null) {
					doors.set(server, { name, users: new Set(users) });
					continue;
				}
				await this.#keep({ ...one, transport: JSON.stringify(transport), users: users.join("\n") });
				await this.#reach(one, { kind: "http", url: NOWHERE }).catch((error) =>
					reportError("server access: an MCP server can't be turned off", error, this.#root),
				);
				if (isOff(await this.#transportOf(server))) {
					await this.#write({ notes: [{ act: "mcpOff", who: "", name }] });
					continue;
				}
				await this.#forget(server);
				doors.set(server, { name, users: new Set(users) });
			} catch (error) {
				if (over(this.#root)) return;
				reportError("server access: an MCP server can't be looked at", error, this.#root);
				doors.set(server, { name, users: new Set(users.length > 0 ? users : cut) });
			}
		}
		this.#doors = doors;
	}

	async #keep(stopped: Stopped): Promise<void> {
		await this.#write({ stopped: [stopped] });
		this.#stopped.set(stopped.server, stopped);
	}

	async #forget(server: ThingId, notes: Noted[] = []): Promise<void> {
		await this.#write({ started: [server], notes });
		this.#stopped.delete(server);
	}

	/**
	 * Puts back how each was reached, but one that a session of `cut` could use: asked of Pi for one that is `here`, and of
	 * what was noted for one in the archive. One that someone reaches some other way by now is left so, and told.
	 */
	async giveBack(cut: readonly SessionId[], here: ReadonlySet<SessionId>, only?: ThingId): Promise<void> {
		for (const stopped of [...this.#stopped.values()]) {
			const { server, name, users } = stopped;
			if (only !== undefined && only !== server) continue;
			const noted = new Set(users.split("\n"));
			if (cut.some((session) => !here.has(session) && noted.has(session))) continue;
			const live = cut.filter((session) => here.has(session));
			if ((await this.#usersOf(server, live)).length > 0) continue;
			try {
				const off = isOff(await this.#transportOf(server));
				if (off) await this.#reach(stopped, JSON.parse(stopped.transport) as McpTransport);
				await this.#forget(server, [{ act: off ? "mcpOn" : "mcpChanged", who: "", name }]);
			} catch (error) {
				// Still noted, and shown with a button of its own.
				reportError("server access: an MCP server is not on again", error, this.#root);
				if (only !== undefined) throw error;
			}
		}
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
	off(cut: readonly SessionId[]): { server: ThingId; name: string; free: boolean }[] {
		return [...this.#stopped.values()]
			.filter(({ server }) => !this.#doors.has(server))
			.map(({ server, name, users }) => {
				const noted = new Set(users.split("\n"));
				return { server, name, free: !cut.some((session) => noted.has(session)) };
			});
	}
}

const isOff = (transport: McpTransport | null): boolean => transport?.kind === "http" && transport.url === NOWHERE;

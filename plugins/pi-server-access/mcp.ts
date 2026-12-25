// The MCP servers that are a program on Pi's machine. Each is a door: whoever may use it makes that program do things
// there, without the machine's role; and an agent that had it may have made one that never stops. So for as long as a
// session without access could use one, it is turned off, for everyone: its address becomes one where nothing answers. How
// it was is kept, and put back when no such session is left.
//
// Where they are reached is read from the MCP plugin's own store, bound by name and version because no entry of Pi's API
// exports it, and because holding the server to ask it would start its program. On a Pi where it is another, each is
// told as one that can't be turned off.

import {
	arr,
	bool,
	type Ctx,
	FolderColumn,
	int,
	keyed,
	lit,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	PluginName,
	plugin,
	type Reference,
	type SessionId,
	str,
	type ThingId,
	union,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerId, McpServerKind, McpTransport } from "@earendil-works/pi-roam/v1/mcp";
import { callerKey, type Things } from "@earendil-works/pi-roam/v1/server";
import { within } from "./limits.ts";
import { accessPlugin } from "./plugin.ts";
import type { Stopped } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Server = { readonly server: ThingId; readonly name: string; readonly place: WorkspaceId };
type AsOwner = <T>(fn: (own: Root) => Promise<T>, root: Root) => Promise<T>;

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
export type McpStoreHeld = Reference<typeof McpStore>;

export async function transportOf(server: ThingId, store: McpStoreHeld, root: Root): Promise<McpTransport | null> {
	const kept = await within("an MCP server", store.servers.get(server as string, root));
	return (kept?.transport ?? null) as McpTransport | null;
}
export const isOff = (transport: McpTransport | null): boolean =>
	transport?.kind === "http" && transport.url === NOWHERE;

export async function mayUse(
	session: SessionId,
	server: ThingId,
	things: Reference<typeof Things>,
	root: Root,
): Promise<boolean> {
	const answer = await within(
		"who may use an MCP server",
		things.answerOf({ workspace: session, thing: server, callerKey: callerKey({ kind: "worker", session }) }, root),
	);
	return answer?.ticks.includes("use") === true;
}

async function reach({ server, place }: Server, transport: McpTransport, asOwner: AsOwner, root: Root): Promise<void> {
	await within(
		"an MCP server",
		asOwner(async (own) => {
			const held = await own.get(McpServerKind.contract, { workspace: place, thing: server as McpServerId });
			await withTicks(held, "configure")!.setTransport({ transport }, own);
		}, root),
	);
}

/** Turns `one` off once `keep` has kept how it was. Throws when it can't be, as one that a config file keeps. */
export async function turnOff(
	one: Server,
	keep: (stopped: Stopped) => Promise<unknown>,
	store: McpStoreHeld,
	asOwner: AsOwner,
	root: Root,
): Promise<boolean> {
	const was = await transportOf(one.server, store, root);
	if (was?.kind !== "stdio") return false;
	await keep({ ...one, transport: JSON.stringify(was) });
	await reach(one, { kind: "http", url: NOWHERE }, asOwner, root);
	if (!isOff(await transportOf(one.server, store, root))) throw new Error(`${one.name} is still on`);
	return true;
}

/** Puts back how it was, unless a person reaches it some other way by now. */
export async function turnOn(
	stopped: Stopped,
	place: WorkspaceId,
	store: McpStoreHeld,
	asOwner: AsOwner,
	root: Root,
): Promise<void> {
	if (!isOff(await transportOf(stopped.server, store, root))) return;
	await reach({ ...stopped, place }, JSON.parse(stopped.transport) as McpTransport, asOwner, root);
}

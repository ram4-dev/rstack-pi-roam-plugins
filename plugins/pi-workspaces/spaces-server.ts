// Making the hub and the spaces, and deleting an empty one. The server does it, once it has checked what the person
// asking may do: they are Editor where it happens, as Pi asks for any place made or removed below another.
import {
	type Admission,
	ArchivedList,
	allow,
	type Ctx,
	constant,
	deny,
	eq,
	type FacetHost,
	forbidden,
	type Host,
	int,
	invalid,
	method,
	obj,
	type PersonId,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	queries,
	query,
	str,
	ThingsList,
	type Watchable,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { Hub, LookKind, MainSpace, Space, Spaces } from "./contract.ts";
import { messages } from "./messages.ts";
import { workspacesPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

const Rows = workspacesPlugin.table("hub", {
	version: 1,
	columns: { key: str(), hub: WorkspaceId },
	key: ["key"],
});
/** Which place is the hub: known also while it is archived, when no list shows it. */
const HubStore = workspacesPlugin.local("hub-store", {
	version: 1,
	params: {},
	members: {
		hub: queries(obj({ hub: WorkspaceId }), { one: obj({ key: str() }) }),
		set: method(obj({ hub: WorkspaceId })),
	},
});

const Mains = workspacesPlugin.table("main", {
	version: 1,
	columns: { key: str(), name: str(), icon: str(), color: str(), changed: int() },
	key: ["key"],
});
const MainRow = obj({ name: str(), icon: str(), color: str(), changed: int() });
const MainStore = workspacesPlugin.local("main-store", {
	version: 1,
	params: {},
	members: {
		main: queries(MainRow, { one: obj({ key: str() }) }),
		set: method(obj({ name: str(), icon: str(), color: str() })),
	},
});
const MAIN = { key: "main" };
const FIRST = { name: "", icon: "home", color: "blue" };

/** Root as a space: its look, for those let in on Root to read and for its Editors to change. */
export function serveMain(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(MainStore, (_params, self) => {
		const rows = self.table(Mains);
		return {
			main: self.queries(
				rows,
				{ map: ({ name, icon, color, changed }) => ({ name, icon, color, changed }) },
				{ one: ({ key }: { key: string }) => query(Mains).where((row) => eq(row.key, key)) },
			),
			set: (look, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { ...MAIN, ...look, changed: Date.now() });
					return null;
				}, ctx),
		};
	});
	host.serve(
		MainSpace,
		(_params, principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const store = self.get(MainStore, {});
			const { person } = principal as Extract<PiRoamPrincipal, { kind: "person" }>;
			const may = (tick: "present" | "move", ctx: Root) => mayAtPi(runtime.value.host, person, tick, ctx);
			return {
				changed: self.derive(
					[self.liveQuery(store.main.one, MAIN, { first: 1 })],
					([{ rows }]) => rows[0]?.changed ?? 0,
				),
				read: async (_args, ctx) => {
					if (!(await may("present", ctx))) return null;
					const row = (await store.main.one.page(MAIN, 1, ctx)).items[0] ?? FIRST;
					return { name: row.name, icon: row.icon, color: row.color };
				},
				set: async (look, ctx) => {
					if (!(await may("move", ctx)))
						throw forbidden("workspaces: not Editor of Root", { message: messages.message("mayNot") });
					return store.set({ ...look, name: look.name.trim() }, ctx);
				},
			};
		},
		{ admit: admitPerson },
	);
}

/** Whether `person` has `tick` in Root: `present`, let in on it; `move`, Editor of it. */
function mayAtPi(
	host: Pick<Host<PiRoamPrincipal>, "root">,
	person: PersonId,
	tick: "present" | "move",
	ctx: Root,
): Promise<boolean> {
	return host.root(
		async (root) => {
			try {
				return withTicks(await root.get(Workspace, { workspace: PI_WORKSPACE }), tick) !== undefined;
			} catch {
				return false;
			}
		},
		ctx,
		{ principal: { kind: "person", person, name: "" } },
	);
}

export function serveSpaces(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(HubStore, (_params, self) => {
		const rows = self.table(Rows);
		return {
			hub: self.queries(
				rows,
				{ map: ({ hub }) => ({ hub }) },
				{
					one: ({ key }: { key: string }) => query(Rows).where((row) => eq(row.key, key)),
				},
			),
			set: ({ hub }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { key: "hub", hub });
					return null;
				}, ctx),
		};
	});
	// One make or removal at a time, so two devices never make two hubs.
	let line: Promise<unknown> = Promise.resolve();
	const inLine = <T>(run: () => Promise<T>): Promise<T> => {
		const next = line.then(run, run);
		line = next.catch(() => {});
		return next;
	};
	host.serve(
		Spaces,
		(_params, principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const { person } = principal as Extract<PiRoamPrincipal, { kind: "person" }>;
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root) => runtime.value.host.root(fn, ctx);
			const asPerson = <T>(fn: (root: Root) => Promise<T>, ctx: Root) =>
				runtime.value.host.root(fn, ctx, { principal: { kind: "person", person, name: "" } });
			/** Whether the person is Editor at `workspace` (none, where they aren't let in at all). */
			const edits = (workspace: WorkspaceId | typeof PI_WORKSPACE, ctx: Root) =>
				asPerson(async (root) => {
					try {
						return withTicks(await root.get(Workspace, { workspace }), "move") !== undefined;
					} catch {
						return false;
					}
				}, ctx);
			return {
				mayCreate: async (_args, ctx) => {
					const hub = await asServer(findHub, ctx);
					return edits(hub?.workspace ?? PI_WORKSPACE, ctx);
				},
				create: ({ name, icon, color }, ctx) =>
					inLine(async () => {
						const known = await asServer(findHub, ctx);
						// An archived hub comes back with what it held rather than leaving two: that is Root's to say.
						const at = known?.live === true ? known.workspace : PI_WORKSPACE;
						if (!(await edits(at, ctx)))
							throw forbidden("workspaces: not Editor there", { message: messages.message("mayNot") });
						return asServer(async (root) => {
							const hub = await openHub(known, root);
							const made = await makeWorkspace(
								await root.get(Things, {}),
								Space,
								{ workspace: hub, name: name.trim(), input: { icon, color }, by: { kind: "person", person } },
								root,
							);
							return { space: made.workspace };
						}, ctx);
					}),
				remove: ({ space }, ctx) =>
					inLine(async () => {
						const hub = await asServer(findHub, ctx);
						if (hub === undefined || !(await edits(hub.workspace, ctx)))
							throw forbidden("workspaces: not Editor there", { message: messages.message("mayNot") });
						return asServer(async (root) => {
							const place = await root.get(Workspace, { workspace: hub.workspace });
							const rows = await rowsOf(place.children, root);
							if (!rows.some((row) => row.workspace === space && row.kind === Space.name))
								throw invalid("args", "workspaces: no such workspace", { message: messages.message("gone") });
							// Asked as the server: a place private to someone else counts too.
							if (!(await isEmpty(space, runtime.value.host, root)))
								throw invalid("args", "workspaces: it is not empty", { message: messages.message("notEmpty") });
							await withTicks(place, "move")!.removeWorkspace({ workspace: space }, root);
							return null;
						}, ctx);
					}),
			};
		},
		{ admit: admitPerson },
	);
}

const PERSON: Admission<Record<never, never>> = allow({});
const NOT_A_PERSON = deny("workspaces: only a person makes workspaces", messages.message("mayNot"));

function admitPerson(_params: object, principal: PiRoamPrincipal): Watchable<Admission<object>> {
	return constant(principal.kind === "person" ? PERSON : NOT_A_PERSON);
}

type Found = { readonly workspace: WorkspaceId; readonly live: boolean };

/** The hub, live or archived; none when it was never made or was deleted. */
async function findHub(root: Root): Promise<Found | undefined> {
	const top = await rowsOf((await root.get(Workspace, { workspace: PI_WORKSPACE })).children, root);
	const live = top.find((row) => row.kind === Hub.name);
	if (live !== undefined) return { workspace: live.workspace, live: true };
	const kept = (await (await root.get(HubStore, {})).hub.one.page({ key: "hub" }, 1, root)).items[0]?.hub;
	if (kept === undefined) return undefined;
	const [state] = await (await root.get(Things, {})).archivedOf({ workspaces: [kept] }, root);
	return state === undefined ? undefined : { workspace: kept, live: !state.archived };
}

async function openHub(known: Found | undefined, root: Root): Promise<WorkspaceId> {
	if (known?.live === true) return known.workspace;
	if (known !== undefined) {
		const pi = withTicks(await root.get(Workspace, { workspace: PI_WORKSPACE }), "move")!;
		await pi.archiveWorkspace({ workspace: known.workspace, archived: false }, root);
		return known.workspace;
	}
	const things = await root.get(Things, {});
	const { workspace } = await makeWorkspace(
		things,
		Hub,
		{
			workspace: await things.pi({}, root),
			name: "Workspaces",
			input: {},
			by: { kind: "plugin", plugin: workspacesPlugin.name },
		},
		root,
	);
	await (await root.get(HubStore, {})).set({ hub: workspace }, root);
	return workspace;
}

/** Nothing in it but its look: no place, live or archived, and no thing anyone made there. */
async function isEmpty(space: WorkspaceId, host: Pick<Host<PiRoamPrincipal>, "root">, root: Root): Promise<boolean> {
	const children = await rowsOf((await root.get(Workspace, { workspace: space })).children, root);
	if (children.length > 0) return false;
	// The archive list is a person's: the owner's shows every place, private ones too.
	const owner = await (await root.get(Things, {})).owner({}, root);
	const archived = await host.root(
		async (as) => {
			const { list } = await as.get(ArchivedList, { workspace: space, screen: workspacesPlugin.id("empty") });
			return (await rowsOf(list, as)).length;
		},
		root,
		{ principal: { kind: "person", person: owner, name: "" } },
	);
	if (archived > 0) return false;
	const things = await root.get(ThingsList, { workspace: space, kind: "" as never, from: "here" });
	return (await rowsOf(things.list, root)).every((row) => row.kind === LookKind.name);
}

/** A live list's rows now. */
async function rowsOf<R>(
	list: {
		watch(
			ctx: Root,
		): Promise<{ readonly value: { readonly rows: readonly R[] }; stop(): Promise<unknown> | unknown }>;
	},
	root: Root,
): Promise<readonly R[]> {
	const watch = await list.watch(root);
	await watch.stop();
	return watch.value.rows;
}

// Errands on the server: made and told as the person, by the same ways they have by hand, and followed from here.

import {
	allow,
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	int,
	invalid,
	method,
	obj,
	type PiRoamPrincipal,
	PluginError,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callerKey, ServerRuntime, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { type LocationChoiceInput, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type Asked, ErrandCaptainsRegistry, ErrandEntry, ErrandPlacers, Errands, Heard } from "./errand-contract.ts";
import { type By, ErrandKeeper } from "./errand-keeper.ts";
import { ErrandStore, serveErrandStore } from "./errand-store.ts";
import { errandText } from "./errand-text.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { SorterStore } from "./sorter-store.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
const EVERY_MS = 3_000;
const HEAR_MS = 20_000;
const SEND_MS = 60_000;
const NAME_MAX = 80;
const PEOPLE = constant(allow({}));
const NOBODY = constant(deny("inbox: a person's own"));
const Pulse = inboxPlugin.local("errand-pulse", {
	version: 1,
	params: {},
	members: { beat: int(), up: method(obj({})) },
});
const refused = (message: ReturnType<typeof messages.message>) =>
	new PluginError(inboxPlugin.id("not-given"), "inbox: not given", { message });

export function serveErrands(host: FacetHost<PiRoamPrincipal>): void {
	serveErrandStore(host);
	host.serve(ErrandPlacers, { compose: (table) => table[0]?.value });
	host.serve(ErrandCaptainsRegistry, { compose: (table) => table[0]?.value });
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		return {
			beat: self.derive([beat], ([value]) => value),
			up: async () => {
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	let running: ErrandKeeper | undefined;
	contribute(host, inboxPlugin.id("errand-keeper"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const placers = self.registry(ErrandPlacers);
		const captains = self.registry(ErrandCaptainsRegistry);
		self.onLive(async (ctx) => {
			const pi = () => runtime.value.host;
			const asServer = <T>(fn: (root: Root) => Promise<T>, ms = SEND_MS) =>
				pi().root(fn, withAbortSignal(AbortSignal.timeout(ms), BACKGROUND_CONTEXT));
			const asPerson = <T>(by: By, fn: (own: Root) => Promise<T>, root: Root) =>
				pi().root(fn, root, { principal: { kind: "person", ...by } as PiRoamPrincipal });
			const make = async (by: By, { who, subject }: Asked, root: Root) => {
				const home = await (await root.get(Things, {})).pi({}, root);
				const name = [who, subject].filter(Boolean).join(": ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
				const at = (location: LocationChoiceInput | undefined) =>
					asPerson(
						by,
						async (own) => {
							const here = await own.get(Workspace, { workspace: home });
							const may = withTicks(here, "make");
							if (may === undefined) throw refused(messages.message("askCantMake"));
							// What it is given is the person's own mail: nobody else's to read, where Pi lets them say so.
							const alone = withTicks(here, "share") === undefined ? {} : { shared: false };
							const input = { ...alone, ...(location === undefined ? {} : { location }) };
							const made = await may.makeWorkspace(
								{ kind: SessionWorkspace.name, name: name || "Inbox", input },
								own,
							);
							return sessionOf(made.workspace);
						},
						root,
					);
				const { location: usual } = await nearestDefaults(home, root);
				const placed = await placers.value?.place({ home, owner: by.person, usual }, at, root);
				if (typeof placed === "string") throw refused(messages.message("askNoRoom", placed));
				return { session: placed?.session ?? (await at(undefined)), name: "" };
			};
			/** The collie's own session: Collies says which; without its word, the one that goes by its place's name. */
			const collieAt = async (place: WorkspaceId, name: string, root: Root): Promise<SessionId> => {
				const there = await captains.value?.captainAt(place, root);
				if (there != null) return there.captain;
				const { children } = await root.get(Workspace, { workspace: place });
				const { rows } = await until(children, () => true, root);
				const sessions = rows.filter(({ kind }) => kind === SessionWorkspace.name);
				const own = sessions.find((row) => row.name === name) ?? sessions[0];
				if (own === undefined) throw refused(messages.message("askGone"));
				return sessionOf(own.workspace);
			};
			const maySend = async ({ person, name }: By, session: SessionId, root: Root) => {
				const key = callerKey({ kind: "person", person, name });
				const access = await root.get(SessionAccess, { session, callerKey: key });
				try {
					const now = await until(access.answer, (answer) => answer !== undefined, root);
					if (now?.ticks.includes("send") !== true) throw refused(messages.message("askGone"));
				} finally {
					access.release();
				}
			};
			const keeper = new ErrandKeeper({
				keep: {
					put: (person, errand) =>
						asServer(
							async (root) => void (await (await root.get(ErrandStore, {})).put({ person, errand }, root)),
						),
					drop: (person, ids) =>
						asServer(
							async (root) =>
								void (await (await root.get(ErrandStore, {})).drop({ person, ids: [...ids] }, root)),
						),
					remember: (person, source, whom) =>
						asServer(
							async (root) =>
								void (await (
									await root.get(ErrandStore, {})
								).remember({ person, last: { source, whom } }, root)),
						),
				},
				session: (by, asked) =>
					asServer(async (root) => {
						const no = world().refuse?.() ?? "";
						if (no !== "") throw refused(messages.message("askNoRoom", no));
						const { to, id, name } = asked.whom;
						if (to === "new") return make(by, asked, root);
						const place = id as WorkspaceId;
						const session = to === "collie" ? await collieAt(place, name, root) : sessionOf(place);
						await maySend(by, session, root);
						// Where messages are sorted, nobody is there to ask.
						const { engine } = await (await root.get(SorterStore, {})).engine({ person: by.person }, root);
						if (engine?.session === session) throw refused(messages.message("askGone"));
						return { session, name };
					}),
				send: (by, session, asked) =>
					asServer(async (root) => {
						await maySend(by, session as SessionId, root);
						const about = [asked.who, asked.subject].filter(Boolean).join(": ");
						const data = { id: asked.id, about, wants: asked.wants, given: asked.given.text };
						await (await root.get(SessionControl, { session: session as SessionId })).send(
							{
								text: errandText(asked),
								author: { kind: "person", ...by },
								entry: { kind: ErrandEntry.kind, data },
								requestId: `${inboxPlugin.name}:${asked.id}`,
								whenBusy: "followUp",
							},
							root,
						);
					}),
				facts: (sessions) =>
					asServer(async (root) => {
						const things = await root.get(Things, {});
						const rows = sessions as SessionId[];
						const [lines, facts] = await Promise.all([
							things.archivedOf({ workspaces: rows }, root),
							things.factsOf({ rows }, root),
						]);
						const live = new Set(lines.filter(({ archived }) => !archived).map(({ workspace }) => workspace));
						return new Map(
							facts
								.filter(({ row }) => live.has(row as WorkspaceId))
								.map(({ row, attention }) => [
									row as string,
									attention === "failed" ? "failed" : attention === "none" ? "idle" : "working",
								]),
						);
					}),
				hear: (session, id) =>
					asServer(
						async (root) => (await root.get(Heard, { session: session as SessionId })).of({ id }, root),
						HEAR_MS,
					),
				changed: () =>
					void pi()
						.root(async (root) => (await root.get(Pulse, {})).up({}, root), BACKGROUND_CONTEXT)
						.catch(() => undefined),
				heard: (error) => world().heard?.(error),
			});
			const { errands, last } = await asServer(async (root) => (await root.get(ErrandStore, {})).all({}, root));
			keeper.load(errands, last);
			running = keeper;
			const clock = setInterval(() => {
				if (keeper.busy) void keeper.look();
			}, world().every ?? EVERY_MS);
			try {
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				clearInterval(clock);
				if (running === keeper) running = undefined;
			}
		});
	});

	host.serve(
		Errands,
		(_params, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("inbox: a person's own");
			const { person, name } = principal;
			const pulse = self.get(Pulse, {});
			const runtime = self.registry(ServerRuntime);
			const now = (): ErrandKeeper => {
				if (running === undefined) throw invalid("args", "inbox: still starting");
				return running;
			};
			return {
				mine: self.derive([pulse.beat], () => running?.view(person) ?? { errands: [], last: [] }),
				give: (asked) => now().give({ person, name }, asked),
				answer: async ({ id }) => {
					const errand = now().one(person, id);
					if (errand === undefined) return { text: "" };
					const { text } = await runtime.value.host.root(
						async (root) => (await root.get(Heard, { session: errand.session as SessionId })).of({ id }, root),
						withAbortSignal(AbortSignal.timeout(SEND_MS), BACKGROUND_CONTEXT),
					);
					return { text };
				},
				see: async ({ id, seen }) => {
					await now().see(person, id, seen);
					return null;
				},
			};
		},
		{ admit: (_params, principal) => (principal.kind === "person" ? PEOPLE : NOBODY), untraced: true },
	);
}

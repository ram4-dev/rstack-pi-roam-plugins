// The logbook on the server: what a captain keeps, and its acts on its crew. The captain and its crew are ordinary
// sessions of the captain's place; membership is where a session lives, so one moved in joins the crew. The caller is
// always the principal's: only the captain's own session leads, only another session of the place reports. The server
// then acts for them (makes a session as the captain's owner, places an input by the session that sent it).

import {
	BACKGROUND_CONTEXT,
	type Caller,
	type ChildRow,
	type Ctx,
	epochNow,
	type FacetHost,
	forbidden,
	type Host,
	invalid,
	nul,
	obj,
	type PiRoamPrincipal,
	type Reference,
	reportError,
	type SessionId,
	type Static,
	sessionOf,
	union,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callerOf, makeWorkspace, ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { type LocationChoiceInput, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { asked as askedHere } from "./automations.ts";
import { Boards, boardOf } from "./board-desk.ts";
import { checkThisDevice } from "./captain.ts";
import { type CrewEnd, CrewListeners, type CrewPlaced, CrewPlacers, CrewQueues } from "./contract.server.ts";
import {
	Book,
	CrewPosts,
	type CrewRow,
	DEFAULT_LIMIT,
	Icon,
	LIMIT_MAX,
	LogbookKind,
	type PlaceAsked,
	type Report,
	type Started,
} from "./contract.ts";
import { sameRepo } from "./github-contract.ts";
import { iconNamed, library } from "./library.ts";
import { lines } from "./lines.ts";
import { FROM_US, unlikeUs } from "./owed.ts";
import { Oweds, owedOf, shownOwed } from "./owed-desk.ts";
import { ownerFor } from "./owner.ts";
import { type Desk, inTime, locationFor, machineOf, machinesHere, usualPlace } from "./places.ts";
import { captainsPlugin } from "./plugin.ts";
import { conversationsOf, Signs, signsOf, stoppedNow } from "./signs-desk.ts";
import { Copies, Links, trackerOf } from "./tracker.ts";
import { trackerMembers } from "./tracker-members.ts";
import {
	askedAgain,
	endedText,
	noteOpened,
	openedAs,
	openedText,
	openingOnce,
	type Pending,
	Pendings,
	Standings,
	shownWaiting,
	stillAsked,
	ticketOf,
	withOver,
	without,
	withPlace,
} from "./waiting.ts";
import type { InQueue, StartedOrWaits } from "./waiting-contract.ts";
import { EMPTY_WIKI } from "./wiki.ts";
import { Wiki } from "./wiki-contract.ts";
import { wikiMembers } from "./wiki-members.ts";

/** A captain's logbook, stored per thing: it outlives the session's worker, a restart and a compaction. */
export const Books = captainsPlugin.thingValue(LogbookKind, "book", {
	version: 1,
	schema: Book,
	empty: {
		mission: "",
		rules: "",
		crew: "",
		notes: "",
		limit: DEFAULT_LIMIT,
		home: null,
		captain: null,
		owner: null,
		issues: [],
		nextIssue: 1,
		reports: [],
	},
});

/** A captain's icon, apart from its book: added later, so no stored book changes. */
const Looks = captainsPlugin.thingValue(LogbookKind, "look", {
	version: 1,
	schema: obj({ icon: union([Icon, nul()]) }),
	empty: { icon: null },
});

/** The captain's pages, apart from its book too: an older version of the plugin leaves them be and reads the notes. */
const Wikis = captainsPlugin.thingValue(LogbookKind, "wiki", { version: 1, schema: Wiki, empty: EMPTY_WIKI });

/** What the logbook keeps of a report; the captain gets more of it, and reads all of it in the session. */
const KEPT_REPORT = 1_500;
const SENT_REPORT = 24_000;

type Root = Ctx<PiRoamPrincipal>;
type StartAsked = Parameters<NonNullable<Reference<typeof LogbookKind.contract>["startOrWait"]>>[0];

const sameArgs = <T>(args: T): T => args;
/** Holders built before a session's newest entry was listed. */
const BEFORE_ENTRIES = {
	listCrew: {
		result: (rows: readonly Static<typeof CrewRow>[]) => rows.map(({ lastEntryAt: _lastEntryAt, ...row }) => row),
	},
};
/** Holders built before `write` told what it replaced. */
const BEFORE_PAGES = { write: { args: sameArgs, result: () => null } };
const onlySession = ({ session }: Started) => ({ session });
/** Holders built before crew sessions had a role and a machine. */
const BEFORE_PLACES = {
	methods: {
		...BEFORE_PAGES,
		start: { args: sameArgs, result: onlySession },
		listCrew: {
			result: (rows: readonly Static<typeof CrewRow>[]) =>
				rows.map(({ session, name, state, report }) => ({ session, name, state, report })),
		},
	},
};

/** Holders built before a balancer and the architect. */
const BEFORE_BALANCER = {
	methods: {
		...BEFORE_PAGES,
		start: { args: sameArgs, result: onlySession },
		listCrew: {
			result: (rows: readonly Static<typeof CrewRow>[]) =>
				rows.map(({ role, lastEntryAt: _lastEntryAt, ...row }) => ({
					...row,
					role: role === "architect" ? null : role,
				})),
		},
	},
};

export function serveLogbook(host: FacetHost<PiRoamPrincipal>): void {
	// A captain's starts one at a time, from the count of its crew to the session made: two at once never both take the
	// last place.
	const crewLine = lines<WorkspaceId>();
	thingServer(host, LogbookKind, {
		values: [Books, Looks, Links, Copies, Wikis, Boards, Pendings, Standings, Oweds, Signs],
		// Sessions still on an older version's code while an update is applied go on leading and reporting.
		accepts: {
			1: BEFORE_PLACES,
			2: BEFORE_PLACES,
			3: BEFORE_PLACES,
			4: BEFORE_PLACES,
			5: BEFORE_BALANCER,
			6: { methods: { ...BEFORE_PAGES, ...BEFORE_ENTRIES } },
			7: { methods: { ...BEFORE_PAGES, ...BEFORE_ENTRIES } },
			// Only added to since.
			8: { methods: BEFORE_ENTRIES },
			9: { methods: BEFORE_ENTRIES },
			10: { methods: BEFORE_ENTRIES },
		},
		making: async ({ thing, workspace, input, by }, ctx) => {
			const icon = input.icon === undefined ? undefined : iconNamed(input.icon);
			if (icon !== undefined) await Looks.start(thing, { icon }, ctx);
			if (input.repos !== undefined) await Links.start(thing, linkedTo(input.repos), ctx);
			await Books.start(
				thing,
				{
					mission: input.mission,
					rules: "",
					crew: "",
					notes: "",
					limit: DEFAULT_LIMIT,
					home: workspace,
					captain: null,
					owner: await ownerFor(callerOf(by), ctx),
					issues: [],
					nextIssue: 1,
					reports: [],
				},
				ctx,
			);
		},
		// Retried until it succeeds, also after a restart: `launch` is safe to repeat.
		made: async ({ thing, workspace }, ctx) => {
			const book = await ctx.get(LogbookKind.contract, { workspace, thing });
			await withTicks(book, "work")!.launch({}, ctx);
		},
		implement: ({ thing, caller, self }) => {
			const value = Books.at(self, thing);
			const look = Looks.at(self, thing);
			const kept = Wikis.at(self, thing);
			const pages = wikiMembers({ thing, caller, book: value, kept });
			const runtime = self.registry(ServerRuntime);
			const connections = self.registry(MachineConnections);
			const placer = self.registry(CrewPlacers);
			const queue = self.registry(CrewQueues);
			const pendings = Pendings.at(self, thing);
			const standing = Standings.at(self, thing);
			const listeners = self.registry(CrewListeners);
			const now = () => value.value.value;
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				(runtime.value.host as Pick<Host<PiRoamPrincipal>, "root">).root(fn, ctx);
			/** The captain's session and place, when it is the captain calling. */
			const lead = () => leading(caller, now());
			const desk = (home: WorkspaceId): Desk => {
				const { owner } = now();
				if (owner === null) throw forbidden("collies: this collie has no owner to start sessions for");
				return { home, owner, host: runtime.value.host, keep: connections.value };
			};
			const tracking = trackerOf(self, thing);
			const board = boardOf(self, thing);
			const owed = owedOf(self, thing);
			const signs = signsOf(self, thing);
			/** It has work from here on: signs of it are looked for. */
			const gave = async (session: SessionId, ctx: Root) => {
				await signs.gave(session, ctx);
				owed.poke();
			};
			/** Adds or changes an issue of the logbook's own. */
			const localIssue = async (
				{ id, title, status, session }: Partial<Book["issues"][number]>,
				ctx: Root,
			): Promise<Book["issues"][number]> => {
				const { home, captain } = lead();
				if (session !== undefined && session !== null)
					await asServer((root) => crewMember(home, captain, session, root), ctx);
				if (id === undefined && title === undefined) throw invalid("args", "collies: a new issue needs a title");
				if (id !== undefined && !now().issues.some((issue) => issue.id === id))
					throw invalid("args", `collies: no issue ${id}`);
				let written: Book["issues"][number] | undefined;
				await value.update((book) => {
					let issue = book.issues.find((each) => each.id === id);
					if (issue === undefined) {
						issue = { id: book.nextIssue++, title: title ?? "", status: "todo", session: null };
						book.issues.push(issue);
						issue = book.issues.at(-1)!;
					}
					if (title !== undefined) issue.title = title;
					if (status !== undefined) issue.status = status;
					if (session !== undefined) issue.session = session;
					written = { id: issue.id, title: issue.title, status: issue.status, session: issue.session };
					return book;
				}, ctx);
				return written!;
			};
			/** Puts a session on an issue, of the logbook or of GitHub, checked now; and gives the issue back as it was. */
			const workOn = (issue: number | string) => {
				if (typeof issue === "string") return tracking.workOn(issue);
				const ref = tracking.movedTo(issue);
				if (ref !== undefined) return tracking.workOn(ref);
				if (!now().issues.some((each) => each.id === issue)) throw invalid("args", `collies: no issue ${issue}`);
				let before: Pick<Book["issues"][number], "session" | "status"> | undefined;
				return {
					take: (session: SessionId, ctx: Root) =>
						value.update((book) => {
							const own = book.issues.find((each) => each.id === issue);
							if (own === undefined) throw invalid("args", `collies: no issue ${issue}`);
							before = { session: own.session, status: own.status };
							own.session = session;
							own.status = "doing";
							return book;
						}, ctx),
					giveBack: async (session: SessionId, ctx: Root) => {
						await value.update((book) => {
							const own = book.issues.find((each) => each.id === issue && each.session === session);
							if (own !== undefined && before !== undefined) Object.assign(own, before);
							return book;
						}, ctx);
						// Moved to GitHub meanwhile, its session with it.
						const moved = tracking.movedTo(issue);
						if (moved !== undefined) await tracking.giveBack(moved, session, before?.session ?? null, ctx);
					},
				};
			};
			/** Lets other plugins hear a report before its captain does; what they answer, to add to it. */
			const told = async (end: Pick<CrewEnd, "run" | "session" | "text">, root: Root): Promise<string> => {
				const all = listeners.value ?? [];
				if (all.length === 0) return "";
				const role = (await (await root.get(CrewPosts, {})).all({}, root)).find(
					(each) => each.session === end.session,
				);
				const heard = { ...end, role: role?.role ?? null, repos: tracking.links.value.value.repos };
				const answers = await Promise.all(
					all.map((each) =>
						inTime((context) => runtime.value.host.root((at) => each.ended(heard, at), context), root).catch(
							(error) => {
								reportError("collies: a plugin failed on a flock session's report", error, root);
								return undefined;
							},
						),
					),
				);
				return answers.map((each) => (each === undefined ? "" : `\n\n---\n${each}`)).join("");
			};
			/** In the server's own context: a caller gone while it is made must not hide the session from the undo. */
			const makeOne = (
				{ home, owner }: Desk,
				{ name, model }: Pick<StartAsked, "name" | "model">,
				location: LocationChoiceInput | undefined,
			) =>
				runtime.value.host.root(async (root) => {
					const input = {
						...(model === undefined ? {} : { model }),
						...(location === undefined ? {} : { location }),
					};
					const by = { kind: "person", person: owner } as const;
					const things = await root.get(Things, {});
					const made = await makeWorkspace(things, SessionWorkspace, { workspace: home, name, input, by }, root);
					return sessionOf(made.workspace);
				}, BACKGROUND_CONTEXT);
			const forgetPending = async (id: string, ctx: Root) => {
				await standing.update((now) => without(now, id), ctx);
				return pendings.update((all) => all.filter((each) => each.id !== id), ctx);
			};
			/** Told once whatever is repeated; a collie that takes no message any more holds up nothing. */
			const tellCollie = (id: string, what: string, text: string, ctx: Root) =>
				asServer(async (root) => {
					const { home, captain } = now();
					if (captain === null || home === null) return;
					if (await isStopped(home, captain, root)) return owed.holdNote(`waiting:${id}:${what}`, text, root);
					const author = { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" } as const;
					await (await root.get(SessionControl, { session: captain }))
						.send({ text, author, requestId: `waiting:${id}:${what}`, whenBusy: "followUp" }, root)
						.catch((error: unknown) => reportError("collies: a collie was not told of its session", error, root));
				}, ctx);
			/**
			 * Opens one whose turn came, as `begin` would have. All is done before the balancer forgets it, and each step may
			 * be repeated: cut off anywhere, it is told again and goes on with the session it finds.
			 */
			const openWaiting = async (id: string, ctx: Root): Promise<null> => {
				const find = () => pendings.value.value.find((each) => each.id === id);
				// It may be told before the start that asked is done writing it.
				for (let tries = 0; find() === undefined && tries < 20; tries++)
					await new Promise((resolve) => setTimeout(resolve, 250));
				const one = find();
				const { home, captain } = now();
				const live =
					home !== null &&
					(await asServer(async (root) => {
						const [row] = await (await root.get(Things, {})).archivedOf({ workspaces: [home] }, root);
						return row !== undefined && !row.archived;
					}, ctx));
				if (one === undefined || home === null || captain === null || !live || (one.door && !stillAsked(id))) {
					await asServer(async (root) => queue.value?.leave(id, root), ctx);
					return forgetPending(id, ctx);
				}
				// Its automation asks again within half a minute, and it opens then.
				if (one.door) return null;
				const { name, brief, model, issue, call } = one;
				const at = desk(home);
				await asServer(async (root) => {
					const crew = await crewOf(home, captain, root);
					if (crew.length >= LIMIT_MAX)
						throw forbidden(`collies: the flock has ${crew.length} sessions, its limit`);
					const asked = JSON.parse(one.asked) as PlaceAsked & { ramGb?: number };
					const { preset } = await usualPlace(home, root);
					const ticket = { id, name, by: await nameOf(home, root) };
					const open = async (location: LocationChoiceInput) => {
						const here = crew.filter((row) => row.name === name).map((row) => sessionOf(row.workspace));
						const { before } = one;
						const left = before === null ? undefined : here.find((each) => !before.includes(each));
						if (before === null)
							await pendings.update((all) => {
								const row = all.find((each) => each.id === id);
								if (row !== undefined) row.before = here;
								return all;
							}, root);
						const session = left ?? (await makeOne(at, { name, model }, location));
						const { role } = asked;
						if (role !== undefined) await (await root.get(CrewPosts, {})).put({ session, role }, root);
						let note = "";
						if (issue !== undefined)
							// Much may have happened to it since: no reason not to open.
							await Promise.resolve()
								.then(() => workOn(issue).take(session, root))
								.catch((error: unknown) => {
									note = ` Its issue was not put on it: ${error instanceof Error ? error.message : String(error)}`;
								});
						await send(captain, home, session, brief, call, "followUp", root);
						await gave(session, root);
						const machine = await machineOf(session, root);
						const machines = await machinesHere(at, root);
						const where = machines.find((each) => each.machine === machine)?.name ?? "its machine";
						noteOpened(id, session);
						await tellCollie(id, "opened", openedText(name, session, where, note), root);
						await forgetPending(id, root);
						return session;
					};
					await queue.value?.place(
						{ home, owner: at.owner, captain, usual: preset, ...asked, ticket },
						open,
						root,
					);
				}, ctx);
				return null;
			};
			/** Starts one as the captain asks; `waits`: where there is no machine for it now, it waits for one. */
			const begin = async (
				{ name, brief, model, issue, call, ramGb, priority, ...asked }: StartAsked,
				waits: boolean,
				ctx: Root,
			): Promise<StartedOrWaits> => {
				const { home, captain } = lead();
				const { limit } = now();
				const at = desk(home);
				const id = ticketOf(home, thing, call);
				// Asked by the server's code (`automations.ts`): it sends the first message itself.
				const door = askedHere.get(call);
				const over = standing.value.value.over.find((each) => each.id === id);
				if (door !== undefined && over !== undefined) {
					door.over = over.how;
					door.full = over.why;
					throw forbidden(`collies: it waits no more: ${over.why}`);
				}
				const work = issue === undefined ? undefined : workOn(issue);
				const make = (location: LocationChoiceInput | undefined) => makeOne(at, { name, model }, location);
				/** Undoes a start that failed, each step whatever becomes of the others, also when the caller is gone. */
				const undo = (session: SessionId) =>
					runtime.value.host.root(async (root) => {
						const undone = await Promise.allSettled([
							archive(home, session, root),
							root.get(CrewPosts, {}).then((posts) => posts.drop({ session }, root)),
							work?.giveBack(session, root),
						]);
						for (const step of undone)
							if (step.status === "rejected")
								reportError("collies: a start that failed was not undone whole", step.reason, root);
					}, BACKGROUND_CONTEXT);
				/** Where a balancer puts it, the session made there; none without one, or with one not set up. */
				const placeIt = async (
					root: Root,
				): Promise<{ session: SessionId; placed: CrewPlaced } | { queued: Omit<InQueue, "id"> } | undefined> => {
					let made: SessionId | undefined;
					try {
						const { preset } = await usualPlace(home, root);
						const wanted = { home, owner: at.owner, captain, usual: preset, ...asked };
						const makeHere = async (location: LocationChoiceInput) => {
							made = await make(location);
							return made;
						};
						const waiting = waits ? queue.value : undefined;
						const placed =
							waiting === undefined
								? await placer.value?.place(wanted, makeHere, root)
								: await waiting.place(
										{
											...{ ...wanted, ramGb },
											ticket: { id, name, by: await nameOf(home, root), urgent: priority === "high" },
										},
										makeHere,
										root,
									);
						if (placed != null && "queued" in placed) return placed;
						return made === undefined || placed == null ? undefined : { session: made, placed };
					} catch (error) {
						if (made !== undefined) await undo(made);
						// Refused before it was made: no machine takes it now.
						else if (door !== undefined) door.full = error instanceof Error ? error.message : String(error);
						throw error;
					}
				};
				const started = await crewLine(home, async (): Promise<Started | { queued: Omit<InQueue, "id"> }> => {
					ctx.abortSignal?.throwIfAborted();
					return asServer(async (root) => {
						const others = pendings.value.value.filter((each) => each.id !== id);
						const crew = [...(await crewOf(home, captain, root)), ...others];
						const refuseOver = (most: number) => {
							if (crew.length < most) return;
							if (door !== undefined) door.full = `its flock is full: ${crew.length} of ${most}`;
							throw forbidden(
								`collies: your flock has ${crew.length} sessions, its limit. Release one whose work is done` +
									(most === LIMIT_MAX ? "." : ", or ask your owner to raise the flock size."),
							);
						};
						// A runaway captain stops here, whoever decides the rest.
						refuseOver(LIMIT_MAX);
						// A balancer weighs the machines' CPU and memory: the crew size is for where there is none.
						const balanced =
							placer.value === undefined && queue.value === undefined ? undefined : await placeIt(root);
						if (balanced === undefined) refuseOver(limit);
						if (balanced !== undefined && "queued" in balanced) return balanced;
						if (balanced !== undefined) {
							const { machine, why, discarded } = balanced.placed;
							return { session: balanced.session, placed: { machine, why, discarded: [...discarded] } };
						}
						return { session: await make(await locationFor(at, asked, root)) };
					}, ctx);
				});
				if ("queued" in started) {
					const { place, why } = started.queued;
					const row: Pending = {
						...{ id, name, brief, call, asked: JSON.stringify({ ...asked, ramGb }), door: door !== undefined },
						...{ at: epochNow(), before: null },
						...(model === undefined ? {} : { model }),
						...(issue === undefined ? {} : { issue }),
					};
					await pendings.update((all) => (all.some((each) => each.id === id) ? all : [...all, row]), ctx);
					await standing.update((now) => withPlace(now, { id, place, why }), ctx);
					if (door === undefined) return { queued: { id, place, why } };
					askedAgain(id);
					door.full = `it waits in the queue, place ${place}: ${why}`;
					throw forbidden(`collies: ${door.full}`);
				}
				const { session, placed } = started;
				try {
					ctx.abortSignal?.throwIfAborted();
					const { role } = asked;
					if (role !== undefined)
						await asServer(async (root) => (await root.get(CrewPosts, {})).put({ session, role }, root), ctx);
					await work?.take(session, ctx);
					if (door === undefined)
						await asServer(async (root) => {
							await send(captain, home, session, brief, call, "followUp", root);
							await gave(session, root);
						}, ctx);
				} catch (error) {
					await undo(session);
					throw error;
				}
				if (pendings.value.value.some((each) => each.id === id)) await forgetPending(id, ctx);
				return placed === undefined ? { session } : { session, placed };
			};
			const issueMembers = trackerMembers(tracking, {
				thing,
				book: value,
				localIssue,
				checkLead: async (session, ctx) => {
					const { home, captain } = lead();
					if (session !== null) await asServer((root) => crewMember(home, captain, session, root), ctx);
				},
				checkLinker: async (ctx) => {
					const { home } = now();
					if (home === null) throw forbidden("collies: this logbook has no collie");
					await asServer((root) => checkThisDevice(home, caller, root), ctx);
				},
			});
			return {
				...issueMembers,
				track: async (asked, ctx) => {
					const issue = await issueMembers.track(asked, ctx);
					if (asked.status !== undefined) await board.closed(String(issue.id), issue.status === "done", ctx);
					return issue;
				},
				linkRepo: async (asked, ctx) => {
					await issueMembers.linkRepo(asked, ctx);
					const { repos } = tracking.links.value.value;
					const repo = repos.find((each) => sameRepo(each, asked.repo)) ?? asked.repo;
					await board.members.begin({ repo, at: epochNow() }, ctx);
					return null;
				},
				unlinkRepo: async (asked, ctx) => {
					await issueMembers.unlinkRepo(asked, ctx);
					return board.forget(asked.repo, ctx);
				},
				board: () => self.derive([board.value.value], ([{ on }]) => ({ on })),
				setBoard: ({ on }, ctx) => board.turn(on, ctx),
				sawPull: async (seen, ctx) => {
					const { home, captain } = now();
					if (caller.kind !== "agent" || home === null || captain === null)
						throw forbidden("collies: only a collie and its flock say what they did");
					const { session } = caller;
					if (session !== captain) await asServer((root) => crewMember(home, captain, session, root), ctx);
					await board.saw(seen, session, ctx);
					return null;
				},
				...pages.members,
				wiki: () => self.derive([kept.value, value.value], () => pages.wiki()),
				book: () => value.value,
				captain: () => self.derive([value.value], ([book]) => book.captain),
				icon: () => self.derive([look.value], ([{ icon }]) => icon),
				icons: async () => [...library().values()],
				setIcon: ({ name }, ctx) => {
					const icon = name === null ? null : iconNamed(name);
					if (icon === undefined) throw invalid("args", `collies: no icon "${name}"`);
					return look.update(() => ({ icon }), ctx);
				},
				setFile: ({ file, text }, ctx) => pages.setWhole(file, text, undefined, ctx).then(() => null),
				setLimit: ({ limit }, ctx) =>
					value.update((book) => {
						book.limit = limit;
						return book;
					}, ctx),
				write: async ({ file, text, seen }, ctx) => {
					lead();
					return pages.setWhole(file, text, seen, ctx);
				},
				issue: (issue, ctx) => localIssue(issue, ctx),
				start: async (asked, ctx) => {
					const { session, placed } = await begin(asked, false, ctx);
					// It doesn't wait, so it is open.
					return placed === undefined ? { session: session! } : { session: session!, placed };
				},
				startOrWait: (asked, ctx) => begin(asked, true, ctx),
				waiting: () => self.derive([pendings.value, standing.value], ([all, now]) => shownWaiting(all, now)),
				cancelWaiting: async ({ id }, ctx) => {
					lead();
					const open = openedAs(id);
					if (open !== undefined)
						throw invalid("args", `collies: too late: it is open already, as session ${open}`);
					if (!pendings.value.value.some((each) => each.id === id))
						throw invalid("args", "collies: that one waits no more: it opened already, or was taken out");
					const going = await asServer(async (root) => {
						if (queue.value === undefined || (await queue.value.cancel(id, root))) return false;
						return (await queue.value.waiting([id], root)).length > 0;
					}, ctx);
					if (going)
						throw invalid(
							"args",
							"collies: too late: it has its machine and is being opened; you get a message with its session",
						);
					return forgetPending(id, ctx);
				},
				waitingNews: async ({ id, news }, ctx) => {
					if (caller.kind !== "server") throw forbidden("collies: only the server tells what waits");
					if (news.kind === "granted") return openingOnce(id, () => openWaiting(id, ctx));
					if (news.kind === "moved") {
						const { place, why } = news;
						return pendings.value.value.some((each) => each.id === id)
							? standing.update((now) => withPlace(now, { id, place, why }), ctx)
							: null;
					}
					const one = pendings.value.value.find((each) => each.id === id);
					// An automation asks again: then it hears that it is over, and its run ends.
					if (one?.door === true)
						await standing.update((now) => withOver(now, { id, ...{ how: news.how, why: news.why } }), ctx);
					else if (one !== undefined) await tellCollie(id, news.how, endedText(one.name, news.how, news.why), ctx);
					return forgetPending(id, ctx);
				},
				owed: () => self.derive([owed.value.value, signs.value.value], ([all, kept]) => shownOwed(all, kept)),
				owedPast: async () => [...owed.value.value.value.past],
				attend: async ({ reports }, ctx) => {
					const { home, captain } = lead();
					return asServer(async (root) => {
						const crew = new Set((await crewOf(home, captain, root)).map((row) => sessionOf(row.workspace)));
						const said = [];
						for (const each of reports) said.push(await owed.attend(each, crew, root));
						return said;
					}, ctx);
				},
				markAttended: async ({ run }, ctx) => {
					await owed.mark(run, ctx);
					return null;
				},
				setOwed: async ({ silent, lift, ...times }, ctx) => {
					await signs.set({ silent, lift }, ctx);
					await owed.times(times, ctx);
					return null;
				},
				listCrew: (_args, ctx) => {
					const { home, captain } = lead();
					const { reports } = now();
					const at = desk(home);
					return asServer(async (root) => {
						const [crew, posts, machines] = await Promise.all([
							crewOf(home, captain, root),
							root.get(CrewPosts, {}).then((all) => all.all({}, root)),
							machinesHere(at, root),
						]);
						const listed = async (row: ChildRow) => {
							const session = sessionOf(row.workspace);
							const [machine, { lastEntryAt }] = await Promise.all([
								machineOf(session, root),
								conversationsOf(session, root),
							]);
							const report = reports.find((each) => each.session === session);
							const attention = row.presence.kind === "present" ? row.presence.attention : "none";
							return {
								session,
								name: row.name,
								state: attention === "none" ? ("idle" as const) : attention,
								report: report === undefined ? null : { outcome: report.outcome, text: report.text },
								role: posts.find((each) => each.session === session)?.role ?? null,
								machine: machines.find((each) => each.machine === machine)?.name ?? machine,
								lastEntryAt,
							};
						};
						return Promise.all(crew.map(listed));
					}, ctx);
				},
				tell: async ({ session, message, steer, call }, ctx) => {
					const { home, captain } = lead();
					await asServer(async (root) => {
						await crewMember(home, captain, session, root);
						// Before it is sent: only a report the collie had by then is answered by this.
						const run = await owed.received(session, root).catch((error: unknown) => {
							reportError("collies: it is not known whether a report was received", error, root);
							return undefined;
						});
						await send(captain, home, session, message, call, steer === "now" ? "steer" : "followUp", root);
						if (run !== undefined) await owed.told(run, root);
						await gave(session, root);
					}, ctx);
					return null;
				},
				readCrew: ({ session, entries }, ctx) => {
					const { home, captain } = lead();
					return asServer(async (root) => {
						await crewMember(home, captain, session, root);
						const read = await (await root.get(SessionControl, { session })).answer(
							{ entries: entries ?? 20 },
							root,
						);
						return { state: read.state, answers: read.answers.map(({ text }) => text) };
					}, ctx);
				},
				stopCrew: async ({ session }, ctx) => {
					const { home, captain } = lead();
					await asServer(async (root) => {
						await crewMember(home, captain, session, root);
						await (await root.get(SessionControl, { session })).stop({}, root);
					}, ctx);
					return null;
				},
				letGo: async ({ session }, ctx) => {
					const { home, captain } = lead();
					await asServer(async (root) => {
						await crewMember(home, captain, session, root);
						await archive(home, session, root);
						await owed.released(session, root);
					}, ctx);
					return null;
				},
				report: async ({ run, outcome, text }, ctx) => {
					const { home, captain } = now();
					if (caller.kind !== "agent" || home === null || captain === null || caller.session === captain)
						throw forbidden("collies: only a flock session reports to its collie");
					const session = caller.session;
					const { name } = await asServer((root) => crewMember(home, captain, session, root), ctx);
					// Kept first. Then told in a context of the server's own: the session's worker may stop as its run ends,
					// while the captain's is still starting, and a call cut off with it would lose the report.
					const whole = unlikeUs(reportText(outcome, text));
					const first = await owed.keep({ run, session, name, outcome, text, full: whole }, ctx);
					const kept: Report = { session, outcome, text: cut(text, KEPT_REPORT), at: first.at };
					await value.update((book) => {
						if (book.reports.some((each) => each.session === session && each.at > kept.at)) return book;
						book.reports = [...book.reports.filter((each) => each.session !== session), kept].slice(-200);
						return book;
					}, ctx);
					// Asked again, and a newer one took its place or it is seen to.
					if (first.closed) return null;
					await runtime.value.host.root(async (root) => {
						const compose = async () => {
							const heard = outcome === "answered" ? await told({ run, session, text }, root) : "";
							// It wakes the captain anyway: what waited for that goes with it. The report goes whatever becomes of that.
							const news =
								outcome !== "answered"
									? ""
									: await board
											.reported(session, text, root)
											.then(() => board.withReport(run, session, root))
											.catch((error: unknown) => {
												reportError("collies: the board's news did not go with a report", error, root);
												return "";
											});
							const added = first.added === "" ? "" : `\n\n---\n${FROM_US} ${first.added}`;
							const all = `${whole}${added}${heard}${news}`;
							await owed.ready(run, all, root);
							return all;
						};
						const all = first.ready ?? (await compose());
						// Stopped, the collie isn't set to work by its flock either.
						if (await isStopped(home, captain, root)) return owed.hold(run, root);
						// One before it never arrived: they go together, in order.
						const lost = first.behind && (await owed.lostBefore(captain, session, run, root).catch(() => false));
						if (lost) return owed.hold(run, root);
						await (await root.get(SessionControl, { session: captain })).send(
							{
								text: all,
								author: { kind: "agent", session, name },
								// The run's: one asked again after a lost answer is placed once.
								requestId: `report:${run}`,
								whenBusy: "followUp",
							},
							root,
						);
						await owed.sent(session, run, root);
					}, BACKGROUND_CONTEXT);
					return null;
				},
				launch: async (_args, ctx) => {
					if (caller.kind !== "server") throw forbidden("collies: the server launches the collie");
					const { home, owner, mission } = now();
					if (home === null || owner === null) return null;
					let { captain } = now();
					if (captain === null) {
						const made = await asServer(async (root) => {
							// A launch cut off after its make left the session here: taken, never a second one.
							const left = (await sessionsIn(home, root))[0];
							if (left !== undefined) return left.workspace;
							const { workspace } = await makeWorkspace(
								await root.get(Things, {}),
								SessionWorkspace,
								{
									workspace: home,
									name: await nameOf(home, root),
									input: {},
									by: { kind: "person", person: owner },
								},
								root,
							);
							return workspace;
						}, ctx);
						const session = sessionOf(made);
						captain = session;
						await value.update((book) => {
							book.captain = session;
							return book;
						}, ctx);
					}
					if (mission === "") return null;
					const to = captain;
					await asServer(
						async (root) =>
							(await root.get(SessionControl, { session: to })).send(
								{
									text:
										"You were just made a collie. Your owner wrote your mission, which is in your logbook " +
										"section. Write your plan into the notes, then start on it.",
									author: { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" },
									requestId: `launch:${thing}`,
								},
								root,
							),
						ctx,
					);
					return null;
				},
			};
		},
	});
}

async function archive(home: WorkspaceId, session: SessionId, root: Root): Promise<void> {
	const place = await root.get(Workspace, { workspace: home });
	await withTicks(place, "move")!.archiveWorkspace({ workspace: session, archived: true }, root);
}

/** Each repository once, as a captain is made with them. */
function linkedTo(repos: readonly string[]) {
	const once = repos.filter((repo, at) => repos.findIndex((each) => sameRepo(each, repo)) === at);
	return { repos: once, work: [], texts: [], moved: [], creations: [] };
}

/** The captain's session and place in `book`, when `caller` is that session's agents; else refused. */
function leading(caller: Caller, { home, captain }: Book): { home: WorkspaceId; captain: SessionId } {
	if (caller.kind !== "agent" || home === null || captain === null || caller.session !== captain)
		throw forbidden("collies: only the collie itself does this");
	return { home, captain };
}

/** Puts `text` in front of crew session `to`, by the captain. */
async function send(
	captain: SessionId,
	home: WorkspaceId,
	to: SessionId,
	text: string,
	call: string,
	whenBusy: "steer" | "followUp",
	root: Root,
): Promise<void> {
	await (await root.get(SessionControl, { session: to })).send(
		{
			text,
			author: { kind: "agent", session: captain, name: await nameOf(home, root) },
			requestId: `captain:${call}`,
			whenBusy,
		},
		root,
	);
}

/** The sessions living in `home` now (an archived one is in no list). */
export async function sessionsIn(home: WorkspaceId, root: Root): Promise<readonly ChildRow[]> {
	const place = await root.get(Workspace, { workspace: home });
	const watch = await place.children.watch(root);
	await watch.stop();
	return watch.value.rows.filter((row) => row.kind === SessionWorkspace.name);
}

/** Whether collie `captain` was stopped, and nobody wrote to it since. */
async function isStopped(home: WorkspaceId, captain: SessionId, root: Root): Promise<boolean> {
	const own = (await sessionsIn(home, root)).find(({ workspace }) => sessionOf(workspace) === captain);
	return own?.presence.kind === "present" && stoppedNow(own.presence);
}

export async function crewOf(home: WorkspaceId, captain: SessionId, root: Root): Promise<readonly ChildRow[]> {
	return (await sessionsIn(home, root)).filter((row) => row.workspace !== captain);
}

async function crewMember(home: WorkspaceId, captain: SessionId, session: SessionId, root: Root): Promise<ChildRow> {
	const found = (await crewOf(home, captain, root)).find((row) => row.workspace === session);
	if (found === undefined) throw forbidden(`collies: session ${session} is not in this flock now`);
	return found;
}

export async function nameOf(home: WorkspaceId, root: Root): Promise<string> {
	return (await until((await root.get(Workspace, { workspace: home })).info, () => true, root)).name;
}

function reportText(outcome: Report["outcome"], text: string): string {
	switch (outcome) {
		case "answered":
			return cut(text, SENT_REPORT);
		case "failed":
			return `My run failed and is not going on by itself: ${cut(text, SENT_REPORT)}`;
		case "stopped":
			return "My run was stopped before it ended.";
	}
}

function cut(text: string, max: number): string {
	return text.length <= max ? text : `${text.slice(0, max)}\n[cut: the rest is in the session]`;
}

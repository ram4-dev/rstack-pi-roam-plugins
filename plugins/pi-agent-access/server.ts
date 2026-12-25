// The access on the server: it hears who calls and hands on to the desk, gives the readers their models, and watches the
// clock for them.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	forbidden,
	idOf,
	int,
	invalid,
	method,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	callerKey,
	ServerRuntime,
	serveSelections,
	Things,
	thingAs,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { type AccessCaptains, Captains, Sources } from "./contract.server.ts";
import { AccessKind } from "./contract.ts";
import { zoneKnown } from "./daily.ts";
import { Desk } from "./desk.ts";
import { retire } from "./legacy.ts";
import { messages } from "./messages.ts";
import { type AsProvider, askModel, isOwn, NoAnswer } from "./model.ts";
import { accessPlugin } from "./plugin.ts";
import { passed } from "./reading.ts";
import { CaptainsBelow } from "./selections.ts";
import { type KeptAccess, Store, serveStore } from "./store.ts";
import { Refused } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
type AsServer = <T>(fn: (root: Root) => Promise<T>, as?: PiRoamPrincipal, within?: Context) => Promise<T>;

/** Goes up when there is something to look at again; it says nothing of what. */
const Pulse = accessPlugin.local("pulse", { version: 1, params: {}, members: { beat: int(), up: method(obj({})) } });
/** The longest a timer waits. */
const LONGEST_MS = 2 ** 31 - 1;

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [CaptainsBelow]);
	host.serve(Sources, { compose: (table) => new Map(table.map(({ value }) => [value.id, value])) });
	host.serve(Captains, { compose: ([first]) => first?.value });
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
	let running: { readonly desk: Desk; readonly asServer: AsServer } | undefined;
	let captains: () => AccessCaptains | undefined = () => undefined;
	const now = () => {
		if (running === undefined) throw invalid("args", "agent-access: still starting");
		return running;
	};

	contribute(host, accessPlugin.id("desk"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const sources = self.registry(Sources);
		const chiefs = self.registry(Captains);
		const asProvider: AsProvider = thingAs(self, ModelProvider);
		captains = () => chiefs.value;
		self.onLive(async (ctx) => {
			const asServer: AsServer = (fn, as, within = ctx) =>
				runtime.value.host.root(fn, within, as === undefined ? {} : { principal: as });
			// What is kept is kept, also as this stops.
			const store = <T>(fn: (kept: Awaited<ReturnType<typeof storeOf>>, root: Root) => Promise<T>) =>
				asServer(async (root) => fn(await storeOf(root), root), undefined, BACKGROUND_CONTEXT);
			let clock: NodeJS.Timeout | undefined;
			const wind = () => {
				clearTimeout(clock);
				const next = desk.nextDue();
				if (next === undefined || ctx.abortSignal?.aborted === true) return;
				clock = setTimeout(
					() => {
						desk
							.due()
							.catch((error: unknown) =>
								reportError("agent-access: a reader was not asked at its hour", error, ctx),
							)
							// One that ended by itself is seen to end.
							.finally(changed);
					},
					Math.min(Math.max(next - Date.now(), 0) + 50, LONGEST_MS),
				);
			};
			const changed = () => {
				wind();
				asServer(async (root) => (await root.get(Pulse, {})).up({}, root), undefined, BACKGROUND_CONTEXT).catch(
					(error: unknown) => {
						// As it stops there is nobody to tell.
						if (ctx.abortSignal?.aborted !== true)
							reportError("agent-access: the pages were not told", error, ctx);
					},
				);
			};
			const desk = new Desk({
				sources: () => sources.value ?? new Map(),
				changed,
				ask: (row, asked, signal) =>
					asServer(
						async (root) => {
							const model = modelOf(row);
							const place = row.place as WorkspaceId;
							// Its person may have lost the place since, and with it what is paid for there.
							if (model === null || !(await mayMake(row.owner, place, root))) throw new NoAnswer("noModel");
							return askModel(model, place, asProvider, asked, signal, root);
						},
						undefined,
						withAbortSignal(signal, ctx),
					),
				keep: {
					all: () => store((kept, root) => kept.all({}, root)),
					putAccess: (row) => store(async (kept, root) => void (await kept.putAccess(row, root))),
					cut: (id) => store(async (kept, root) => void (await kept.cut({ id }, root))),
					putDraft: (row) => store(async (kept, root) => void (await kept.putDraft(row, root))),
					dropDraft: (id) => store(async (kept, root) => void (await kept.dropDraft({ id }, root))),
					putTurn: (access, turn, gone) =>
						store(async (kept, root) => void (await kept.putTurn({ access, turn, gone: [...gone] }, root))),
					drop: (id) => store(async (kept, root) => void (await kept.drop({ id }, root))),
				},
			});
			try {
				await desk.start();
				running = { desk, asServer };
				changed();
				void retire(desk, (fn, as) => asServer(fn, as), ctx);
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				clearTimeout(clock);
				desk.close();
				if (running?.desk === desk) running = undefined;
			}
		});
	});

	thingServer(host, AccessKind, {
		// A page of before, not loaded again: nothing it knows changed.
		accepts: { 2: {} },
		implement: ({ caller, workspace, self }) => {
			const pulse = self.get(Pulse, {});
			const person = (): PersonId => {
				if (caller.kind !== "person")
					throw forbidden("agent-access: a person's only", { message: messages.message("peopleOnly") });
				return caller.person;
			};
			const agent = (): SessionId => {
				if (caller.kind !== "agent") throw forbidden("agent-access: an agent's only");
				return caller.session;
			};
			/** A model a reader can use, of the place its person stands in, where they may open sessions. */
			const usable = async (provider: string) => {
				const { asServer } = now();
				if (!(await asServer((root) => isOwn(provider, root))))
					throw invalid("args", "agent-access: a reader works with a model of Pi's own", {
						message: messages.message("needsOwnModel"),
					});
				if (!(await asServer((root) => mayMake(person(), workspace, root))))
					throw forbidden("agent-access: you may not use the models there", {
						message: messages.message("noPlace"),
					});
			};
			return {
				desk: () =>
					self.derive([pulse.beat], () => ({
						...(caller.kind === "person" && running !== undefined
							? running.desk.view(caller.person)
							: { readers: [], drafts: [] }),
					})),
				answers: () =>
					self.derive([pulse.beat], () =>
						caller.kind === "person" ? (running?.desk.answers(caller.person) ?? []) : [],
					),
				leads: () =>
					self.derive([pulse.beat], () =>
						caller.kind === "agent" && running !== undefined ? running.desk.leads(caller.session) : [],
					),
				usable: async ({ providers }) => {
					person();
					const own = await Promise.all(providers.map((each) => now().asServer((root) => isOwn(each, root))));
					return providers.filter((_each, at) => own[at]);
				},
				scopes: async () => now().desk.scopes(person()),
				start: async ({ captain: place, scopes: which, once, days, daily, ask, model }) => {
					const { desk } = now();
					const owner = person();
					await usable(model.provider);
					if (daily !== null && (once || !zoneKnown(daily.zone)))
						throw invalid("args", "agent-access: no such hour for this reader");
					const captain = place === "" ? null : await captainOf(place as WorkspaceId, owner);
					const reader = await inWords(async () =>
						desk.make(
							{
								...{ owner, place: workspace, scopes: await desk.described(owner, which), once, days, model },
								...{ captain: place, captainSession: captain?.captain ?? "", captainName: captain?.name ?? "" },
								daily,
							},
							ask,
						),
					);
					return { reader };
				},
				say: ({ reader, text }) => done(() => now().desk.say(person(), reader, text)),
				stop: ({ reader }) => done(() => now().desk.stop(person(), reader)),
				choose: async ({ reader, model }) => {
					await usable(model.provider);
					return done(() => now().desk.choose(person(), reader, model, workspace));
				},
				seen: ({ reader }) => done(() => now().desk.seen(person(), reader)),
				cut: ({ access }) =>
					done(async () => {
						if (!(await now().desk.cut(person(), access)))
							throw forbidden("agent-access: the cut was not kept", { message: messages.message("cutLost") });
					}),
				remove: ({ reader }) =>
					done(async () => {
						if (!(await now().desk.remove(person(), reader)))
							throw forbidden("agent-access: it was not deleted", { message: messages.message("cutLost") });
					}),
				discard: ({ draft }) => done(() => now().desk.discard(person(), draft)),
				send: (seen) => {
					const { desk, asServer } = now();
					const owner = person();
					return inWords(() =>
						desk.send(owner, seen, async (access, text, once, reading) => {
							// The captain there is now: the one the person saw, and only if they may still write to it.
							const { captain } = await captainOf(access.captain as WorkspaceId, owner);
							if (captain !== access.captainSession)
								throw forbidden("agent-access: another collie is there now", {
									message: messages.message("noCaptain"),
								});
							await asServer(async (root) =>
								(await root.get(SessionControl, { session: captain })).send(
									{
										text: passed(text, reading),
										author: { kind: "plugin", plugin: accessPlugin.name, name: "Reader" },
										...{ requestId: once, whenBusy: "followUp" },
									},
									root,
								),
							);
						}),
					);
				},
				ask: ({ reader, question }) => done(() => now().desk.asked(agent(), reader, question)),
			};
		},
	});

	/** The captain at `place`, if `owner` may write to it as their own composer would. */
	async function captainOf(place: WorkspaceId, owner: PersonId) {
		const found = await now().asServer(async (root) => {
			const there = await captains()?.captainAt(place, root);
			return there !== undefined && there !== null && (await maySend(owner, there.captain, root))
				? there
				: undefined;
		});
		if (found === undefined)
			throw forbidden("agent-access: no collie there to write to", { message: messages.message("noCaptain") });
		return found;
	}
});

const storeOf = (root: Root) => root.get(Store, {});
const asPerson = (person: PersonId): PiRoamPrincipal => ({ kind: "person", person, name: "" });

const modelOf = ({ provider, model, thinking }: KeptAccess) =>
	provider === "" ? null : ({ provider, model, thinking } as unknown as ModelChoice);

/** What the desk refuses goes to whoever asked, in its words. */
async function inWords<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (error) {
		if (error instanceof Refused) throw forbidden(`agent-access: ${error.message}`);
		throw error;
	}
}
async function done(fn: () => Promise<unknown> | unknown): Promise<null> {
	await inWords(async () => fn());
	return null;
}

/** Whether `person` may open sessions in `place`, which is what it takes to use its models. */
async function mayMake(person: PersonId, place: WorkspaceId, root: Root): Promise<boolean> {
	const asked = { workspace: place, thing: place, callerKey: callerKey(asPerson(person)) };
	return (await (await root.get(Things, {})).answerOf(asked, root))?.ticks.includes("make") === true;
}
async function maySend(person: PersonId, session: SessionId, root: Root): Promise<boolean> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const row = (await until(list, () => true, root)).rows[0];
	if (row === undefined) return false;
	const answer = await (await root.get(Things, {})).answerOf(
		{ workspace: session, thing: idOf(AgentKind, row)!, callerKey: callerKey(asPerson(person)) },
		root,
	);
	return answer?.ticks.includes("send") === true;
}

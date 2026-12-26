import {
	type Admission,
	allow,
	type Caller,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	callerKey,
	makeThing,
	ServerRuntime,
	serveMarks,
	serveRequestTypes,
	serveSelections,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { check, NotAllowed } from "./access.ts";
import { Clock, placesOf, settingsOf } from "./clock.ts";
import { AutomationHosts, AutomationPlacers, AutomationQueues, Waiters } from "./contract.server.ts";
import {
	type Act,
	type AutomationId,
	AutomationKind,
	Automations,
	AutomationsHere,
	Captaincy,
	type Card,
	DeskKind,
	LEAST_MINUTES,
	type Listed,
	type Owner,
	type Plan,
	SeenAt,
	Targets,
	Told,
	Troubled,
} from "./contract.ts";
import { identityOf } from "./identity.ts";
import { automationsPlugin } from "./plugin.ts";
import { roomHere } from "./room.ts";
import { nextRuns, parseCron, shortestGap, stamp, type When, zoneKnown } from "./schedule.ts";
import { type Job, type KeptRun, Store, serveStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** How many runs a captain's tool shows of each. */
const LISTED_RUNS = 5;

function checkWhen(when: When, minMinutes: number, now: number): void {
	if (!zoneKnown(when.zone)) throw invalid("args", `automations: no time zone "${when.zone}"`);
	if (when.kind === "cron" && parseCron(when.expression) === undefined)
		throw invalid("args", "automations: a cron has five fields: minute, hour, day of the month, month, weekday");
	if (shortestGap(when) < minMinutes)
		throw invalid("args", `automations: at least ${minMinutes} minutes between two runs`);
	if (nextRuns(when, now, 1).length === 0) throw invalid("args", "automations: that time is gone or doesn't exist");
}

/** The longest a new automation waits for that: a machine slow to say who it is stops nobody. */
const NOTED_MS = 10_000;

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [Automations, AutomationsHere, Troubled, Targets]);
	serveMarks(host, [SeenAt]);
	let clock: Clock | undefined;
	const ticking = (): Clock => {
		if (clock === undefined) throw invalid("args", "automations: still starting");
		return clock;
	};
	let captains: () => ReturnType<ConstructorParameters<typeof Clock>[0]["captains"]> = () => undefined;
	host.serve(AutomationHosts, { compose: ([first]) => first?.value });
	host.serve(AutomationPlacers, { compose: ([first]) => first?.value });
	host.serve(AutomationQueues, { compose: ([first]) => first?.value });

	/** Once it is noted which Pi this is: an automation made before that would make it look like a copy, and none run. */
	const noted = Promise.withResolvers<void>();
	const whenNoted = () =>
		Promise.race([noted.promise, new Promise<void>((resolve) => setTimeout(resolve, NOTED_MS).unref())]);

	/** Refuses a plan its owner may not run, or one that runs too often. */
	const checkPlan = async (plan: Plan, owner: Owner, place: WorkspaceId, root: Root) => {
		checkWhen(plan.when, (await settingsOf(root)).minMinutes, ticking().now());
		try {
			await check({ owner, place, act: plan.act, host: captains() }, root);
		} catch (error) {
			throw error instanceof NotAllowed ? forbidden(`automations: ${error.message}`) : error;
		}
	};

	contribute(host, automationsPlugin.id("clock"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const hosts = self.registry(AutomationHosts);
		const placers = self.registry(AutomationPlacers);
		const queues = self.registry(AutomationQueues);
		serveRequestTypes(self, [Told]);
		captains = () => hosts.value;
		const ours = new Clock({
			host: () => runtime.value.host,
			captains: () => hosts.value,
			placer: () => placers.value,
			queue: () => queues.value,
			room: roomHere,
		});
		clock = ours;
		self.onLive(async (ctx) => {
			await runtime.value.host.root(async (root) => {
				const store = await root.get(Store, {});
				// Before anything runs: whether this is the Pi these automations were made in.
				const identity = await identityOf(runtime.value.dataDir);
				const { held } = await store.here({ identity, confirmed: false }, root);
				noted.resolve();
				if (held)
					reportError(
						"automations: this Pi is a copy or was restored: none runs until a person confirms it",
						new Error("held"),
						root,
					);
				await ours.run(root);
			}, ctx);
		});
	});

	// Apart from the clock: that registry is another plugin's, and the clock starts whether it is there or not.
	contribute(host, automationsPlugin.id("queue-waiter"), (self) => {
		self.contribute(Waiters, {
			origin: automationsPlugin.name,
			granted: (ticket, root) => ticking().granted(ticket, root),
			ended: async (ticket, how, why, root) => {
				const [state, note] =
					how === "cancelled" ? (["stopped", "stopped"] as const) : (["failed", "room"] as const);
				await ticking().ended(ticket, state, why, root, note);
			},
		});
	});

	thingServer(host, AutomationKind, {
		making: async ({ thing, workspace, input, by }, ctx) => {
			const { captain, ...plan } = input;
			if (by.kind === "person" && captain !== undefined)
				throw forbidden("automations: a captain makes its own, with its tools");
			const there = captain === undefined ? null : await captains()?.captainAt(workspace, ctx);
			const owner: Owner | undefined =
				by.kind === "person"
					? { kind: "person", person: by.person }
					: captain !== undefined && there?.captain === captain
						? { kind: "captain", session: captain, name: there.name }
						: undefined;
			if (owner === undefined) throw forbidden("automations: a person or a captain makes one");
			await checkPlan(plan, owner, workspace, ctx);
			await whenNoted();
			await (await ctx.get(Store, {})).add({ automation: thing, plan, owner, now: ticking().now() }, ctx);
		},
		made: async ({ thing }, ctx) => {
			await ticking().publish(thing, ctx);
			ticking().poke();
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).drop({ automation: thing }, ctx);
		},
		implement: ({ thing, workspace, caller, self }) => {
			const store = self.get(Store, {});
			const jobs = self.liveQuery(store.job.of, { automation: thing }, { first: 1 });
			const runs = self.liveQuery(store.runs.of, { automation: thing }, { first: 50 });
			const runtime = self.registry(ServerRuntime);
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const now = async (ctx: Root): Promise<Job> => {
				const job = await store.get({ automation: thing }, ctx);
				if (job === null) throw invalid("args", "automations: it is gone");
				return job;
			};
			const changed = async (ctx: Root) => {
				await asServer((root) => ticking().publish(thing, root), ctx);
				ticking().poke();
				return null;
			};
			return {
				card: () => self.derive([jobs, runs], ([job, all]) => cardOf(job.rows[0], all.rows)),
				change: async (plan, ctx) => {
					const { owner } = await now(ctx);
					await asServer(async (root) => {
						// It lives where it was made or moved to, wherever it is looked at from.
						const place = (await placesOf(root)).get(thing)?.place ?? workspace;
						await checkPlan(plan, owner, place, root);
						// Whoever changes it may do what it does too: nobody writes through another's rights.
						if (owner.kind === "person") await checkPlan(plan, personOf(caller), place, root);
					}, ctx);
					await store.change({ automation: thing, plan, now: ticking().now() }, ctx);
					return changed(ctx);
				},
				setOn: async ({ on }, ctx) => {
					await store.change({ automation: thing, on, now: ticking().now() }, ctx);
					return changed(ctx);
				},
				tryNow: async (_args, ctx) => {
					const { held, allPaused } = await store.now({}, ctx);
					if (held || allPaused) throw forbidden("automations: nothing runs in this Pi now");
					const at = ticking().now();
					if ((await store.tryIt({ automation: thing, id: `${thing}:try:${at}`, now: at }, ctx)) === null)
						throw forbidden("automations: a run of it hasn't ended");
					return changed(ctx);
				},
			};
		},
	});

	thingServer(host, DeskKind, {
		implement: ({ self }) => {
			const store = self.get(Store, {});
			const settings = self.liveQuery(store.settings.all, {}, { first: 1 });
			const runtime = self.registry(ServerRuntime);
			/** Runs again from now, what came due meanwhile noted and not made up for. */
			const goOn = (dropOpen: boolean, ctx: Root) =>
				runtime.value.host.root(async (root) => {
					for (const automation of await store.goOn({ now: ticking().now(), dropOpen }, root))
						await ticking().publish(automation, root);
				}, ctx);
			return {
				desk: () =>
					self.derive([settings], ([{ rows }]) => {
						const {
							allPaused = false,
							held = false,
							minMinutes = LEAST_MINUTES,
							maxFailures = 3,
						} = rows[0] ?? {};
						return { allPaused, held, minMinutes, maxFailures };
					}),
				pauseAll: async ({ on }, ctx) => {
					if (!on) await goOn(false, ctx);
					await store.set({ allPaused: on }, ctx);
					ticking().poke();
					return null;
				},
				confirmHere: async (_args, ctx) => {
					const identity = await identityOf(runtime.value.dataDir);
					await goOn(true, ctx);
					await store.here({ identity, confirmed: true }, ctx);
					ticking().poke();
					return null;
				},
				setLimits: async (limits, ctx) => {
					await store.set(limits, ctx);
					ticking().poke();
					return null;
				},
			};
		},
	});

	host.serve(
		Captaincy,
		(_params, _principal, { session }, self) => {
			const runtime = self.registry(ServerRuntime);
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const lead = async (root: Root): Promise<WorkspaceId> => {
				const place = (await captains()?.placeOf(session, root)) ?? null;
				if (place === null) throw forbidden("automations: only a captain has automations of its own");
				return place;
			};
			const mine = ({ owner }: Job) => owner.kind === "captain" && owner.session === session;
			/** The captain's own `automation`, refused for any other. */
			const own = async (automation: string, place: WorkspaceId, root: Root): Promise<Job> => {
				const job = await (await root.get(Store, {})).get({ automation: automation as AutomationId }, root);
				if (job === null || (await placesOf(root)).get(job.automation)?.place !== place)
					throw invalid("args", `automations: no automation ${automation} here`);
				if (!mine(job)) throw forbidden("automations: a person made that one: ask them to change it");
				return job;
			};
			return {
				list: (_args, ctx) =>
					asServer(async (root) => {
						const place = await lead(root);
						const store = await root.get(Store, {});
						const found = [];
						for (const [automation, at] of await placesOf(root)) {
							if (at.place !== place) continue;
							const job = await store.get({ automation }, root);
							if (job !== null) found.push(await listedOf(job, at.name, mine(job), root));
						}
						return found;
					}, ctx),
				save: ({ automation, name, act: asked, on, ...times }, ctx) =>
					asServer(async (root) => {
						const place = await lead(root);
						const store = await root.get(Store, {});
						const things = await root.get(Things, {});
						const act: Act | undefined =
							asked?.kind === "message"
								? { kind: "message", to: asked.to ?? place, toName: "", text: asked.text }
								: asked;
						if (act?.kind === "message")
							act.toName =
								act.to === place || act.to === session
									? ((await captains()?.captainAt(place, root))?.name ?? "")
									: ((
											await things
												.answerOf(
													{
														workspace: act.to,
														thing: act.to,
														callerKey: callerKey({ kind: "worker", session }),
													},
													root,
												)
												.catch(() => null)
										)?.name ?? "");
						let id: AutomationId;
						if (automation === undefined) {
							const { when, missed = "once", overlap = "skip" } = times;
							if (name === undefined || when === undefined || act === undefined)
								throw invalid("args", "automations: a new one needs `name`, `when` and `act`");
							const made = await makeThing(
								things,
								AutomationKind,
								{
									workspace: place,
									name,
									input: { when, act, missed, overlap, tell: false, captain: session },
									by: { kind: "plugin", plugin: automationsPlugin.name },
								},
								root,
							);
							id = made.thing;
							if (on === false) await store.change({ automation: id, on, now: ticking().now() }, root);
						} else {
							const job = await own(automation, place, root);
							id = job.automation;
							const plan = { ...job.plan, ...times, ...(act === undefined ? {} : { act }) };
							const isNew = act !== undefined || Object.keys(times).length > 0;
							if (isNew) await checkPlan(plan, job.owner, place, root);
							if (name !== undefined) await things.rename({ thing: id, name }, root);
							await store.change(
								{
									automation: id,
									now: ticking().now(),
									...(isNew ? { plan } : {}),
									...(on === undefined ? {} : { on }),
								},
								root,
							);
						}
						await ticking().publish(id, root);
						ticking().poke();
						const job = (await store.get({ automation: id }, root))!;
						return listedOf(job, (await things.nameOf({ thing: id }, root)) ?? "", true, root);
					}, ctx),
				remove: ({ automation }, ctx) =>
					asServer(async (root) => {
						const job = await own(automation, await lead(root), root);
						await (await root.get(Things, {})).remove({ thing: job.automation }, root);
						return null;
					}, ctx),
				ended: ({ run: id, outcome, text }, ctx) =>
					asServer(async (root) => {
						const run = await (await root.get(Store, {})).run({ id }, root);
						// Only the session that got it says how it ended.
						if (run?.session === session) await ticking().ended(id, outcome, text, root);
						return null;
					}, ctx),
			};
		},
		{ admit: (_params, principal) => constant(admitted(principal)) },
	);
});

function admitted(principal: PiRoamPrincipal): Admission<{ session: SessionId }> {
	return principal.kind === "worker"
		? allow({ session: principal.session })
		: deny("automations: this takes a session's worker only");
}

function personOf(caller: Caller): Owner {
	if (caller.kind !== "person") throw forbidden("automations: a person changes it here");
	return { kind: "person", person: caller.person };
}

const runOf = ({ automation: _automation, made: _made, told: _told, ...run }: KeptRun) => run;

function cardOf(job: Job | undefined, runs: readonly KeptRun[]): Card {
	if (job === undefined)
		return {
			when: { kind: "once", at: "2000-01-01T00:00", zone: "UTC" },
			act: { kind: "session", name: "-", brief: "-" },
			missed: "once",
			overlap: "skip",
			tell: false,
			owner: { kind: "captain", session: "" as SessionId, name: "" },
			state: "paused",
			note: "gone",
			next: [],
			runs: [],
		};
	const { plan, owner, state, note, next } = job;
	return {
		...plan,
		owner,
		state,
		note,
		next: next === 0 ? [] : [next, ...nextRuns(plan.when, next, 2)],
		runs: runs.map(runOf),
	};
}

async function listedOf(job: Job, name: string, mine: boolean, root: Root): Promise<Listed> {
	const { automation, plan, owner, state, note } = job;
	const { when, act, missed, overlap } = plan;
	const runs = await (await root.get(Store, {})).last({ automation, count: LISTED_RUNS }, root);
	const at = (time: number | null) => (time === null ? null : stamp(time, when.zone));
	return {
		automation,
		name,
		mine: mine && owner.kind === "captain",
		...{ when, act, missed, overlap, state, note },
		next: cardOf(job, []).next.map((time) => stamp(time, when.zone)),
		runs: runs.map(({ due, at: began, state, note, text }) => ({ due: at(due), at: at(began), state, note, text })),
	};
}

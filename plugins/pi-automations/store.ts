// What must outlive a restart: each automation, when it runs next, and its runs. A run is written before anything is
// done for it, in the same commit that moves the next time on: cut off in between, it is taken up again, never twice.

import {
	arr,
	bool,
	eq,
	type FacetHost,
	int,
	json,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	type Tx,
	union,
} from "@earendil-works/pi-roam/v1";
import { type AutomationId, LEAST_MINUTES, Note, OPEN_STATES, Owner, Plan, type Run, State } from "./contract.ts";
import { automationsPlugin } from "./plugin.ts";
import { nextRuns } from "./schedule.ts";

const Id = str<AutomationId>();
/** An automation as it is kept. `next`: 0 for none. */
export const Job = obj({
	automation: Id,
	plan: Plan,
	owner: Owner,
	state: State,
	note: Note,
	next: int(),
	failures: int(),
});
export type Job = Static<typeof Job>;
export const KeptRun = obj({
	...{ automation: Id, made: int(), told: bool() },
	...{ id: str(), due: union([int(), nul()]), at: union([int(), nul()]), ended: union([int(), nul()]) },
	...{ state: str<Run["state"]>(), note: str<Note>(), text: str(), session: union([SessionId, nul()]) },
});
export type KeptRun = Static<typeof KeptRun>;

const JobTable = automationsPlugin.table("jobs", {
	version: 1,
	columns: {
		automation: Id,
		plan: json(Plan, { version: 1 }),
		owner: json(Owner, { version: 1 }),
		state: str<State>(),
		note: str<Note>(),
		next: int(),
		failures: int(),
	},
	key: ["automation"],
});
const RunTable = automationsPlugin.table("runs", {
	version: 1,
	columns: {
		id: str(),
		automation: Id,
		made: int(),
		/** 0 and "" for none. */
		due: int(),
		at: int(),
		ended: int(),
		state: str<Run["state"]>(),
		note: str<Note>(),
		text: str(),
		session: str(),
		/** Its owner was told it waits too long. */
		told: bool(),
	},
	key: ["id"],
	indexes: { by_automation: ["automation", "made"], by_state: ["state"] },
});
/** One row: what is set for all, and which Pi this is (`identity.ts`; `""`: none noted yet). */
const PiTable = automationsPlugin.table("pi", {
	version: 1,
	columns: { id: str(), allPaused: bool(), held: bool(), identity: str(), minMinutes: int(), maxFailures: int() },
	key: ["id"],
});
const PI = { id: "pi" } as const;
export const Settings = obj({
	allPaused: bool(),
	held: bool(),
	identity: str(),
	minMinutes: int(),
	maxFailures: int(),
});
export type Settings = Static<typeof Settings>;
const DEFAULTS: Settings = {
	allPaused: false,
	held: false,
	identity: "",
	minMinutes: LEAST_MINUTES,
	maxFailures: 3,
};

/** How many runs of one are kept. */
const KEPT_RUNS = 50;
/** Later than this, it wasn't there at its time. */
const LATE_MS = 90_000;

export const Store = automationsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		job: queries(Job, { of: obj({ automation: Id }) }),
		runs: queries(KeptRun, { of: obj({ automation: Id }) }),
		settings: queries(Settings, { all: obj({}) }),
		now: method(obj({}), Settings),
		get: method(obj({ automation: Id }), union([Job, nul()])),
		/** Its newest runs. */
		last: method(obj({ automation: Id, count: int() }), arr(KeptRun)),
		jobs: method(obj({}), arr(Job)),
		/** The runs that haven't ended, oldest first. */
		open: method(obj({}), arr(KeptRun)),
		run: method(obj({ id: str() }), union([KeptRun, nul()])),
		add: method(obj({ automation: Id, plan: Plan, owner: Owner, now: int() })),
		change: method(obj({ automation: Id, plan: opt(Plan), on: opt(bool()), now: int() })),
		/** It paused by itself. */
		stop: method(obj({ automation: Id, note: Note, now: int() })),
		drop: method(obj({ automation: Id })),
		/** Writes the run each automation due by `now` is owed, and moves its next time on. Answers those it touched. */
		fall: method(obj({ now: int() }), arr(Id)),
		/** A run by hand; `null`: one hasn't ended. */
		tryIt: method(obj({ automation: Id, id: str(), now: int() }), union([str(), nul()])),
		/** Changes an open run; `null`: it had ended. */
		put: method(
			obj({
				id: str(),
				now: int(),
				state: opt(oneOf("waiting", "starting", "running")),
				note: opt(Note),
				text: opt(str()),
				session: opt(SessionId),
				told: opt(lit(true)),
			}),
			union([KeptRun, nul()]),
		),
		/** Ends a run; the failures in a row after it. `null`: it had ended. */
		end: method(
			obj({ id: str(), now: int(), state: oneOf("done", "failed", "stopped", "missed"), note: Note, text: str() }),
			union([obj({ run: KeptRun, failures: int() }), nul()]),
		),
		/** For tests: a run as a cut left it, its session taken or `forget` not even noted. */
		reopen: method(obj({ id: str(), forget: opt(bool()) })),
		set: method(obj({ allPaused: opt(bool()), minMinutes: opt(int()), maxFailures: opt(int()) }), nul()),
		/** What this Pi is now. `held` when it was another; the first time, or `confirmed`, it is taken as it is. */
		here: method(obj({ identity: str(), confirmed: bool() }), obj({ held: bool() })),
		/** Goes on from `now`: what came due meanwhile is not made up for, and what was open doesn't go on. */
		goOn: method(obj({ now: int(), dropOpen: bool() }), arr(Id)),
	},
});

const nextOf = (plan: Plan, now: number) => nextRuns(plan.when, now, 1)[0] ?? 0;

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const jobs = self.table(JobTable);
		const runs = self.table(RunTable);
		const pi = self.table(PiTable);
		type Row = Parameters<typeof kept>[0];
		const settingsIn = async (tx: Tx): Promise<Settings> => {
			const row = await tx.get(pi, PI);
			if (row === undefined) return DEFAULTS;
			const { id: _id, ...settings } = row;
			return settings;
		};
		const writeSettings = async (tx: Tx, change: Partial<Settings>) =>
			tx.put(pi, { ...PI, ...(await settingsIn(tx)), ...change });
		const openOf = async (tx: Tx, automation?: AutomationId): Promise<Row[]> => {
			const found: Row[] = [];
			for (const state of OPEN_STATES)
				for await (const row of tx.rows(
					runs,
					query(RunTable).where((c) => eq(c.state, state)),
				))
					if (automation === undefined || row.automation === automation) found.push(row);
			return found.sort((a, b) => a.made - b.made || (a.id < b.id ? -1 : 1));
		};
		const allJobs = async (tx: Tx): Promise<Job[]> => {
			const all: Job[] = [];
			for await (const row of tx.rows(jobs, query(JobTable))) all.push(row);
			return all;
		};
		const addRun = async (tx: Tx, row: Pick<Row, "id" | "automation" | "made" | "due" | "state" | "note">) => {
			tx.put(runs, { at: 0, ended: 0, text: "", session: "", told: false, ...row });
			let count = 0;
			for await (const old of tx.rows(
				runs,
				query(RunTable)
					.where((c) => eq(c.automation, row.automation))
					.orderBy((c) => c.made, "desc"),
			))
				if (++count > KEPT_RUNS && !OPEN_STATES.includes(old.state)) tx.delete(runs, { id: old.id });
		};
		/** What still waited to begin when its automation was paused doesn't. */
		const letGo = async (tx: Tx, automation: AutomationId, now: number) => {
			for (const row of await openOf(tx, automation))
				if (row.state === "waiting") tx.put(runs, { ...row, state: "skipped", note: "stopped", ended: now });
		};
		return {
			job: self.queries(
				jobs,
				{
					map: (row) => row,
					reads: ["automation", "plan", "owner", "state", "note", "next", "failures"],
				},
				{ of: ({ automation }) => query(JobTable).where((c) => eq(c.automation, automation)) },
			),
			runs: self.queries(
				runs,
				{
					map: kept,
					reads: ["id", "automation", "made", "due", "at", "ended", "state", "note", "text", "session", "told"],
				},
				{
					of: ({ automation }) =>
						query(RunTable)
							.where((c) => eq(c.automation, automation))
							.orderBy((c) => c.made, "desc"),
				},
			),
			settings: self.queries(
				pi,
				{
					map: ({ id: _id, ...settings }) => settings,
					reads: ["id", "allPaused", "held", "identity", "minMinutes", "maxFailures"],
				},
				{ all: (_args: Record<never, never>) => query(PiTable) },
			),
			now: (_args, ctx) => self.tx(settingsIn, ctx),
			last: ({ automation, count }, ctx) =>
				self.tx(async (tx) => {
					const found: KeptRun[] = [];
					for await (const row of tx.rows(
						runs,
						query(RunTable)
							.where((c) => eq(c.automation, automation))
							.orderBy((c) => c.made, "desc"),
					)) {
						found.push(kept(row));
						if (found.length === count) break;
					}
					return found;
				}, ctx),
			get: ({ automation }, ctx) => self.tx(async (tx) => (await tx.get(jobs, { automation })) ?? null, ctx),
			jobs: (_args, ctx) => self.tx(allJobs, ctx),
			open: (_args, ctx) => self.tx(async (tx) => (await openOf(tx)).map(kept), ctx),
			run: ({ id }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(runs, { id });
					return row === undefined ? null : kept(row);
				}, ctx),
			add: ({ automation, plan, owner, now }, ctx) =>
				self.tx(async (tx) => {
					tx.put(jobs, { automation, plan, owner, state: "on", note: "", next: nextOf(plan, now), failures: 0 });
					return null;
				}, ctx),
			change: ({ automation, plan, on, now }, ctx) =>
				self.tx(async (tx) => {
					const job = await tx.get(jobs, { automation });
					if (job === undefined) return null;
					const changed = { ...job, ...(plan === undefined ? {} : { plan }) };
					if (on !== undefined) Object.assign(changed, { state: on ? "on" : "paused", note: "", failures: 0 });
					if (on === false) await letGo(tx, automation, now);
					changed.next = changed.state === "on" ? nextOf(changed.plan, now) : 0;
					tx.put(jobs, changed);
					return null;
				}, ctx),
			stop: ({ automation, note, now }, ctx) =>
				self.tx(async (tx) => {
					await letGo(tx, automation, now);
					const job = await tx.get(jobs, { automation });
					if (job !== undefined) tx.put(jobs, { ...job, state: "stopped", note, next: 0 });
					return null;
				}, ctx),
			drop: ({ automation }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(jobs, { automation });
					for await (const { id } of tx.rows(
						runs,
						query(RunTable).where((c) => eq(c.automation, automation)),
					))
						tx.delete(runs, { id });
					return null;
				}, ctx),
			fall: ({ now }, ctx) =>
				self.tx(async (tx) => {
					const touched: AutomationId[] = [];
					for (const job of await allJobs(tx)) {
						const { automation, plan, next: due } = job;
						if (job.state !== "on" || due === 0 || due > now) continue;
						touched.push(automation);
						tx.put(jobs, { ...job, next: nextOf(plan, now) });
						const open = await openOf(tx, automation);
						// Its id is its time: the same one can't be written twice.
						const run = { id: `${automation}:${due}`, automation, made: now, due };
						if (now - due > LATE_MS && plan.missed === "skip")
							await addRun(tx, { ...run, state: "missed", note: "off" });
						else if (
							open.length > 0 &&
							(plan.overlap === "skip" || open.some(({ state }) => state === "waiting"))
						)
							await addRun(tx, { ...run, state: "skipped", note: "previous" });
						else await addRun(tx, { ...run, state: "waiting", note: open.length > 0 ? "previous" : "" });
					}
					return touched;
				}, ctx),
			tryIt: ({ automation, id, now }, ctx) =>
				self.tx(async (tx) => {
					if ((await openOf(tx, automation)).length > 0) return null;
					await addRun(tx, { id, automation, made: now, due: 0, state: "waiting", note: "" });
					return id;
				}, ctx),
			put: ({ id, now, ...change }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(runs, { id });
					if (row === undefined || !OPEN_STATES.includes(row.state)) return null;
					const next = { ...row, ...change, at: row.at === 0 && change.state === "starting" ? now : row.at };
					if (change.state === "waiting") next.at = 0;
					tx.put(runs, next);
					return kept(next);
				}, ctx),
			end: ({ id, now, state, note, text }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(runs, { id });
					if (row === undefined || !OPEN_STATES.includes(row.state)) return null;
					const next = { ...row, state, note, text, ended: now };
					tx.put(runs, next);
					const job = await tx.get(jobs, { automation: row.automation });
					if (job === undefined) return null;
					const failures = state === "failed" ? job.failures + 1 : state === "done" ? 0 : job.failures;
					if (failures !== job.failures) tx.put(jobs, { ...job, failures });
					return { run: kept(next), failures };
				}, ctx),
			reopen: ({ id, forget }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(runs, { id });
					if (row !== undefined)
						tx.put(runs, {
							...row,
							state: "starting",
							ended: 0,
							text: "",
							...(forget === true ? { session: "" } : {}),
						});
					return null;
				}, ctx),
			set: (change, ctx) =>
				self.tx(async (tx) => {
					await writeSettings(tx, change);
					return null;
				}, ctx),
			here: ({ identity, confirmed }, ctx) =>
				self.tx(async (tx) => {
					const now = await settingsIn(tx);
					const known = now.identity !== "" || (await allJobs(tx)).length > 0;
					const held = !confirmed && known && now.identity !== identity;
					// While held the identity it was made with stays: a restart asks again.
					if (held !== now.held || (!held && now.identity !== identity))
						await writeSettings(tx, { held, ...(held ? {} : { identity }) });
					return { held };
				}, ctx),
			goOn: ({ now, dropOpen }, ctx) =>
				self.tx(async (tx) => {
					const touched: AutomationId[] = [];
					for (const row of dropOpen ? await openOf(tx) : [])
						tx.put(runs, { ...row, state: row.at === 0 ? "missed" : "stopped", note: "held", ended: now });
					for (const job of await allJobs(tx)) {
						if (job.state !== "on" || job.next === 0 || job.next > now) continue;
						touched.push(job.automation);
						await addRun(tx, {
							id: `${job.automation}:${job.next}`,
							automation: job.automation,
							made: now,
							due: job.next,
							state: "missed",
							note: "held",
						});
						tx.put(jobs, { ...job, next: nextOf(job.plan, now) });
					}
					return touched;
				}, ctx),
		};
	});
}

function kept(row: {
	readonly id: string;
	readonly automation: AutomationId;
	readonly made: number;
	readonly due: number;
	readonly at: number;
	readonly ended: number;
	readonly state: Run["state"];
	readonly note: Note;
	readonly text: string;
	readonly session: string;
	readonly told: boolean;
}): KeptRun {
	const { due, at, ended, session, ...rest } = row;
	const time = (value: number) => (value === 0 ? null : value);
	return {
		...rest,
		due: time(due),
		at: time(at),
		ended: time(ended),
		session: session === "" ? null : (session as SessionId),
	};
}

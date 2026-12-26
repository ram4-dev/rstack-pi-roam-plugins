// The clock: one for the whole server. It sleeps until something is due, writes the runs owed (`Store.fall`) and begins
// each: a message goes into its session once, by the run's id; a session is opened once, found again by its name after
// a cut. What has no room waits here and is tried again. How a run ended comes from its session (`worker.ts`), or is
// asked for when nobody said.

import {
	type Context,
	type Ctx,
	type EpochMs,
	epochNow,
	type Host,
	type PersonId,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type SessionId,
	sessionOf,
	type ThingId,
	until,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { type LocationChoiceInput, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson, check, NotAllowed, receiver } from "./access.ts";
import type { AutomationHost, AutomationPlacer, AutomationQueue } from "./contract.server.ts";
import {
	type AutomationId,
	AutomationKind,
	AutomationRun,
	Automations,
	type Note,
	type Owner,
	Told,
} from "./contract.ts";
import { plain } from "./plain.ts";
import { automationsPlugin } from "./plugin.ts";
import { wallOf } from "./schedule.ts";
import { type Job, type KeptRun, Store } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

export type ClockParts = {
	readonly host: () => Pick<Host<PiRoamPrincipal>, "root">;
	readonly captains: () => AutomationHost | undefined;
	readonly placer: () => AutomationPlacer | undefined;
	/** Where a session there is no room for keeps its place; with none, it is tried again now and then. */
	readonly queue?: () => AutomationQueue | undefined;
	/** Why the machine Pi runs on can't wake an agent now; `null`: it can. */
	readonly room: () => Promise<string | null>;
	readonly now?: () => number;
	readonly pace?: Partial<typeof PACE>;
};

const PACE = {
	/** The longest sleep: a clock set by hand, or a computer that slept, is noticed by then. */
	sleepMs: 5 * 60_000,
	/** How often what waits is tried again. */
	againMs: 30_000,
	/** How long one may wait for room before its owner is told. */
	tellAfterMs: 30 * 60_000,
	/** How long one waits for room at all. */
	giveUpMs: 24 * 60 * 60_000,
	/** How long a run goes on before its session is asked, when it seems to do nothing. */
	askAfterMs: 2 * 60_000,
	/** The longest a session may take to start and take the message. */
	sendMs: 3 * 60_000,
};
/** How many begin at once. */
const AT_ONCE = 3;
const TEXT_KEPT = 1_000;

/** An automation where it lives now. */
export type Found = { readonly place: WorkspaceId; readonly name: string };

export class Clock {
	readonly #parts: ClockParts;
	readonly #pace: typeof PACE;
	readonly #busy = new Set<string>();
	/** When a run that found no room is tried again. */
	readonly #again = new Map<string, number>();
	#poked = Promise.withResolvers<void>();

	constructor(parts: ClockParts) {
		this.#parts = parts;
		this.#pace = { ...PACE, ...parts.pace };
	}

	now(): number {
		return this.#parts.now?.() ?? epochNow();
	}

	/** Looks again now: something changed. */
	poke(): void {
		this.#poked.resolve();
		this.#poked = Promise.withResolvers<void>();
	}

	/** The balancer has a machine for the session of run `id`: it is tried now. */
	async granted(id: string, root: Root): Promise<void> {
		const run = await (await root.get(Store, {})).run({ id }, root);
		const { held, allPaused } = await settingsOf(root);
		// It ended, a cut left its session made, or nothing runs now: its machine is another's.
		if (run === null || run.session !== null || run.ended !== null || held || allPaused)
			return this.#leaveQueue(id, root);
		this.#again.delete(id);
		this.poke();
	}

	async #leaveQueue(id: string, root: Root): Promise<void> {
		await this.#parts
			.queue?.()
			?.leave(id, root)
			.catch((error: unknown) => reportError("automations: a run was left in the queue", error, root));
	}

	async run(ctx: Root): Promise<void> {
		// What lists show may be of an older version of this plugin, or of before a cut.
		for (const { automation } of await (await ctx.get(Store, {})).jobs({}, ctx)) await this.publish(automation, ctx);
		// What was being sent as the server stopped is sent again: its session takes it once.
		for (;;) {
			const poked = this.#poked.promise;
			const wait = await this.pass(ctx);
			await Promise.race([poked, pause(wait, ctx)]);
			ctx.abortSignal?.throwIfAborted();
		}
	}

	/** Does what is due, and answers how long until there may be more. */
	async pass(ctx: Root): Promise<number> {
		const store = await ctx.get(Store, {});
		const settings = await settingsOf(ctx);
		if (settings.held || settings.allPaused) {
			// Those that wait give up their place: each takes a new one when they go on.
			for (const { id, state, session } of await store.open({}, ctx))
				if (state !== "running" && session === null && !this.#busy.has(id)) await this.#leaveQueue(id, ctx);
			this.#again.clear();
			return this.#pace.sleepMs;
		}
		const now = this.now();
		for (const automation of await store.fall({ now }, ctx)) await this.publish(automation, ctx);
		const open = await store.open({}, ctx);
		const waiting = open.filter(({ state }) => state !== "running");
		for (const run of open)
			if (run.state === "running" && !this.#busy.has(run.id)) await this.#ask(run, ctx).catch(this.#report(ctx));
		if (waiting.length > 0) {
			const places = await placesOf(ctx);
			for (const run of waiting) {
				if (this.#busy.size >= AT_ONCE) break;
				if (this.#busy.has(run.id)) continue;
				// Found no room a moment ago: a change elsewhere is no reason to measure again.
				if (now < (this.#again.get(run.id) ?? 0)) continue;
				// Behind the one before it, which hasn't ended.
				if (
					open.some((other) => other.automation === run.automation && other.id !== run.id && other.made < run.made)
				)
					continue;
				this.#busy.add(run.id);
				// Beside the others: a slow session holds up no other automation. It ends with this clock: what an update
				// or a stop cuts off is taken up by the next one.
				void this.#parts
					.host()
					.root((root) => this.#begin(run, places.get(run.automation), root), ctx)
					.catch((error: unknown) => {
						if (ctx.abortSignal?.aborted !== true) this.#report(ctx)(error);
					})
					.finally(() => {
						this.#busy.delete(run.id);
						this.poke();
					});
			}
		}
		const next = (await store.jobs({}, ctx)).flatMap((job) => (job.next === 0 ? [] : [job.next - this.now()]));
		const again = (await store.open({}, ctx)).length > 0 ? this.#pace.againMs : this.#pace.sleepMs;
		return Math.max(0, Math.min(again, this.#pace.sleepMs, ...next));
	}

	#report(context: Context) {
		return (error: unknown) => reportError("automations: a run went wrong", error, context);
	}

	async #begin(run: KeptRun, at: Found | undefined, root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const job = await store.get({ automation: run.automation }, root);
		if (job === null) return;
		const { plan, owner } = job;
		const host = this.#parts.captains();
		try {
			if (at === undefined) throw new NotAllowed("archived", "its place is archived");
			await check({ owner, place: at.place, act: plan.act, host }, root);
			const { act } = plan;
			if (run.state === "waiting") {
				const short = await this.#parts.room();
				if (short !== null) return await this.#wait(run, job, at, short, root);
			}
			let session = run.session;
			if (act.kind === "message") {
				session = await receiver({ owner, place: at.place, to: act.to, host }, root);
				if (
					(await store.put({ id: run.id, now: this.now(), state: "starting", note: "", text: "" }, root)) === null
				)
					return;
			} else if (session === null) {
				const opened = await this.#open(run, job, at, act.name, root);
				if ("over" in opened) {
					const stopped = opened.over === "cancelled";
					return await this.ended(
						run.id,
						stopped ? "stopped" : "failed",
						opened.why,
						root,
						stopped ? "stopped" : "room",
					);
				}
				if ("full" in opened) return await this.#wait(run, job, at, opened.full, root);
				session = opened.session;
			}
			const kept = await store.put({ id: run.id, now: this.now(), session, state: "starting", note: "" }, root);
			if (kept === null) return;
			await this.publish(run.automation, root);
			await this.#send(run, at.name, session, act.kind === "message" ? act.text : act.brief, root);
			// It may have ended already: then this changes nothing.
			await store.put({ id: run.id, now: this.now(), state: "running" }, root);
			await this.publish(run.automation, root);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			const why = error instanceof Error ? error.message : String(error);
			if (error instanceof NotAllowed) {
				await this.ended(run.id, "failed", why, root, error.note);
				await this.#stop(job, at, error.note, root);
				return;
			}
			await this.ended(run.id, "failed", why, root);
		}
	}

	/** Opens the run's session, or finds the one a cut left open; `full`: there is no room, and nothing was made. */
	async #open(
		run: KeptRun,
		job: Job,
		at: Found,
		name: string,
		root: Root,
	): Promise<
		| { readonly session: SessionId }
		| { readonly full: string }
		| { readonly over: "expired" | "cancelled" | "refused"; readonly why: string }
	> {
		const store = await root.get(Store, {});
		const { owner, plan } = job;
		const due = wallOf(run.due ?? run.made, plan.when.zone);
		const two = (n: number) => String(n).padStart(2, "0");
		// Its own name for each run: how one opened just before a cut is known again.
		const full = `${name.slice(0, 170)} · ${two(due.d)}/${two(due.mo)} ${two(due.h)}:${two(due.mi)}`;
		if (run.state === "starting") {
			const place = await root.get(Workspace, { workspace: at.place });
			const { rows } = await until(place.children, () => true, root);
			const left = rows.find((row) => row.kind === SessionWorkspace.name && row.name === full);
			if (left !== undefined) {
				await this.#leaveQueue(run.id, root);
				return { session: sessionOf(left.workspace) };
			}
		} else if ((await store.put({ id: run.id, now: this.now(), state: "starting", note: "" }, root)) === null)
			throw new Error("it had ended");
		if (owner.kind === "captain") {
			const host = this.#parts.captains();
			if (host === undefined) throw new NotAllowed("access", "Collies is not here");
			const opened = await host.open({ place: at.place, name: full, call: run.id }, root);
			if (opened.opened) return { session: opened.session };
			return opened.over === undefined ? { full: opened.why } : { over: opened.over, why: opened.why };
		}
		const make = (location: LocationChoiceInput | undefined) =>
			this.#parts.host().root(
				async (own) => {
					const make = withTicks(await own.get(Workspace, { workspace: at.place }), "make");
					if (make === undefined) throw new NotAllowed("access", "its owner may not open sessions there");
					const input = location === undefined ? {} : { location };
					const made = await make.makeWorkspace({ kind: SessionWorkspace.name, name: full, input }, own);
					return sessionOf(made.workspace);
				},
				root,
				{ principal: asPerson(owner.person) },
			);
		const { location: usual } = await nearestDefaults(at.place, root);
		const asked = { home: at.place, owner: owner.person, usual };
		const queue = this.#parts.queue?.();
		if (queue !== undefined) {
			let making = false;
			const ticket = { id: run.id, name: full, by: at.name };
			const placed = await queue
				.place(
					{ ...asked, ticket },
					(location) => {
						making = true;
						return make(location);
					},
					root,
				)
				.catch((error: unknown) => {
					root.abortSignal?.throwIfAborted();
					// No machine may take it by the rules there are now: it waits for a person to change them.
					if (!making) return { refused: error instanceof Error ? error.message : String(error) };
					throw error;
				});
			if (placed !== null && "refused" in placed) return { full: placed.refused };
			if (placed !== null && "queued" in placed)
				return { full: `number ${placed.queued.place} in the queue: ${placed.queued.why}` };
			return { session: placed?.session ?? (await make(undefined)) };
		}
		const placed = await this.#parts.placer()?.place(asked, make, root);
		if (typeof placed === "string") return { full: placed };
		return { session: placed?.session ?? (await make(undefined)) };
	}

	async #send(run: KeptRun, name: string, session: SessionId, text: string, root: Root): Promise<void> {
		const context = withAbortSignal(AbortSignal.timeout(this.#pace.sendMs), root);
		await this.#parts.host().root(
			async (own) =>
				(await own.get(SessionControl, { session })).send(
					{
						text,
						author: { kind: "plugin", plugin: automationsPlugin.name, name },
						entry: { kind: AutomationRun.kind, data: { automation: run.automation, name, run: run.id, text } },
						requestId: run.id,
						whenBusy: "followUp",
					},
					own,
				),
			context,
		);
	}

	/** No room now: it is tried again, and its owner told once it has waited long. */
	async #wait(run: KeptRun, job: Job, at: Found, why: string, root: Root): Promise<void> {
		if (this.now() - run.made >= this.#pace.giveUpMs) {
			await this.ended(run.id, "failed", why, root, "room");
			return;
		}
		const store = await root.get(Store, {});
		this.#again.set(run.id, this.now() + this.#pace.againMs - 1_000);
		const long = !run.told && this.now() - run.made >= this.#pace.tellAfterMs;
		await store.put(
			{
				id: run.id,
				now: this.now(),
				state: "waiting",
				note: "room",
				text: why.slice(0, TEXT_KEPT),
				...(long ? { told: true as const } : {}),
			},
			root,
		);
		await this.publish(run.automation, root);
		if (long) await this.#tell(job, at, "waiting", { note: "room", text: why, key: `${run.id}:waiting` }, root);
	}

	/** A run ended: kept, its owner told if they asked, and the automation paused after too many failures. */
	async ended(
		id: string,
		state: "done" | "failed" | "stopped",
		text: string,
		root: Root,
		note: Note = state === "stopped" ? "stopped" : "",
	): Promise<void> {
		const store = await root.get(Store, {});
		const ended = await store.end({ id, now: this.now(), state, note, text: text.slice(0, TEXT_KEPT) }, root);
		this.#again.delete(id);
		if (ended === null) return;
		if (ended.run.session === null) await this.#leaveQueue(id, root);
		const { automation, session } = ended.run;
		const job = await store.get({ automation }, root);
		const at = (await placesOf(root)).get(automation);
		if (job !== null) {
			const { maxFailures } = await settingsOf(root);
			if (state === "failed" && note === "" && ended.failures >= maxFailures && job.state === "on")
				await this.#stop(job, at, "failures", root, text);
			else if (job.plan.tell && note !== "access" && note !== "archived" && note !== "gone")
				await this.#tell(job, at, state, { note, text, session, key: `${id}:ended` }, root);
		}
		await this.publish(automation, root);
		this.poke();
	}

	async #stop(job: Job, at: Found | undefined, note: Note, root: Root, text = ""): Promise<void> {
		const { automation } = job;
		await (await root.get(Store, {})).stop({ automation, note, now: this.now() }, root);
		await this.publish(automation, root);
		await this.#tell(job, at, "paused", { note, text, key: `${automation}:paused:${this.now()}` }, root);
	}

	/** Puts a note in the Inbox of the person it is for: whoever made it, or its captain's owner. */
	async #tell(
		{ automation, owner }: Job,
		at: Found | undefined,
		what: "done" | "failed" | "stopped" | "paused" | "waiting",
		{ note, text, session, key }: { note: Note; text: string; session?: SessionId | null; key: string },
		root: Root,
	): Promise<void> {
		try {
			const things = await root.get(Things, {});
			const pi = await things.pi({}, root);
			const person = await this.#personOf(owner, at, root);
			const name = (await things.nameOf({ thing: automation }, root)) ?? "";
			const input = {
				...{ automation, place: at?.place ?? pi, name, what, note },
				...{ text: text.slice(0, 500), session: session ?? null },
			};
			// An archived place takes no requests: then it is told in Root.
			await raiseAsServer(
				things,
				Told,
				{
					workspace: at?.place ?? pi,
					input,
					why: plain(text).slice(0, 200) || name,
					by: { kind: "plugin", plugin: automationsPlugin.name },
					key,
					to: [person],
				},
				root,
			);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			reportError("automations: its owner was not told", error, root);
		}
	}

	async #personOf(owner: Owner, at: Found | undefined, root: Root): Promise<PersonId> {
		if (owner.kind === "person") return owner.person;
		const there = at === undefined ? null : await this.#parts.captains()?.captainAt(at.place, root);
		return there?.owner ?? (await (await root.get(Things, {})).owner({}, root));
	}

	/** A run nobody said the end of: its session was stopped with the message still queued, or a hook was cut off. */
	async #ask(run: KeptRun, root: Root): Promise<void> {
		const { session } = run;
		if (session === null || this.now() - (run.at ?? run.made) < this.#pace.askAfterMs) return;
		const [facts] = await (await root.get(Things, {})).factsOf({ rows: [session] }, root);
		if (facts?.attention === "working" || facts?.attention === "needs-you") return;
		if (facts === undefined || !(await isLive(session, root)))
			return this.ended(run.id, "stopped", "", root, "archived");
		const read = await (await root.get(SessionControl, { session })).answer({ entries: 50 }, root);
		if (read.state === "working") return;
		// The newest answer to this plugin since it began; what a person asked meanwhile is not its own.
		const answer = read.answers.findLast(
			({ author, at }) =>
				at >= (run.at ?? 0) && author?.kind === "plugin" && author.plugin === automationsPlugin.name,
		);
		if (answer !== undefined) await this.ended(run.id, "done", answer.text, root);
		else await this.ended(run.id, facts.attention === "failed" ? "failed" : "stopped", "", root, "unknown");
	}

	/** Shows an automation's state in every list. */
	async publish(automation: AutomationId, root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const job = await store.get({ automation }, root);
		if (job === null) return;
		const newest = (await store.last({ automation, count: 1 }, root))[0];
		const last = newest?.state;
		const summary = {
			when: job.plan.when,
			owner: job.owner,
			state: job.state,
			...(job.next === 0 ? {} : { next: job.next }),
			...(last === undefined ? {} : { last }),
		};
		try {
			const facts = {
				row: automation as ThingId,
				summary,
				attention: attentionOf(job, newest),
				// When it failed, so that a person who has seen it since isn't asked again.
				...(last === "failed" && newest?.ended != null ? { touchedAt: newest.ended as EpochMs } : {}),
			};
			await setRowFacts(await root.get(Things, {}), AutomationKind, facts, root);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			// Archived: no list shows it.
			if ((error as { code?: string }).code === undefined) throw error;
		}
	}
}

/** What an automation asks of whoever sees it: a look when it paused by itself or failed, or waits long for room. */
function attentionOf({ state }: Job, newest: KeptRun | undefined): "failed" | "needs-you" | "none" {
	if (state === "stopped" || newest?.state === "failed") return "failed";
	return newest?.state === "waiting" && newest.told ? "needs-you" : "none";
}

async function isLive(workspace: WorkspaceId, root: Root): Promise<boolean> {
	const [row] = await (await root.get(Things, {})).archivedOf({ workspaces: [workspace] }, root);
	return row !== undefined && !row.archived;
}

export async function settingsOf(root: Root) {
	return (await root.get(Store, {})).now({}, root);
}

/** Where every automation lives now; one whose place is archived is in no list. */
export async function placesOf(root: Root): Promise<ReadonlyMap<AutomationId, Found>> {
	const pi = await (await root.get(Things, {})).pi({}, root);
	const held = await root.get(SelectionList, {
		screen: automationsPlugin.id("clock"),
		selection: Automations.name,
		workspace: pi,
	});
	const watch = await held.list.watch(root);
	watch.start(async () => {});
	try {
		while (held.list.value.moreAfter) await held.more(root);
		return new Map(
			held.list.value.rows.map((row) => [row.row as AutomationId, { place: row.parent, name: row.name }]),
		);
	} finally {
		await watch.stop();
	}
}

async function pause(ms: number, context: Context): Promise<void> {
	const signal = context.abortSignal;
	await new Promise<void>((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		if (signal?.aborted === true) done();
		else signal?.addEventListener("abort", done);
	});
}

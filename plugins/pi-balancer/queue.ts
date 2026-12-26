// The queue: a session there was no room for waits here (`store.ts`) and is given a machine as soon as one can take it.
// One at a time, with a pause after each, so that none fills up before what was opened there shows. In order: the
// urgent ones, then as they came. One the machines have no room for yet lets later ones by, but not for ever: past half
// an hour the machine it needs is kept for it. Whoever asked makes the session (`Waiters`), and is told.

import { BACKGROUND_CONTEXT, type Ctx, epochNow, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { WaitEnd, Waiter } from "./contract.server.ts";
import { why } from "./gauge.ts";
import { QUEUE } from "./limits.ts";
import { type Asker, type Machine, noFolder, type PlaceAsked, type Placer, placeOf, settingsNow } from "./placer.ts";
import { BalancerStore, type Kept } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;

/** How often it looks for room; the tests can't wait that long. */
export const LOOK_MS = Number(process.env.RAM4_BALANCER_LOOK_MS ?? 10_000);
/**
 * How long one waits before a machine may be kept for it. And how long, of each hour, a machine is kept in all, for
 * whichever they are: big ones that never find room would leave it idle by turns.
 */
const PATIENCE_MS = 30 * 60_000;
const KEPT_MS = 10 * 60_000;
const AGAIN_MS = 60 * 60_000;
/** The machines kept, each since when it first was in its hour. */
export class Keeping {
	readonly #since = new Map<string, number>();
	/** Whether the machine of those `ids` may be kept `now`; it counts from the first time that it is. */
	take(ids: readonly string[], now: number): boolean {
		const since = ids.map((id) => this.#since.get(id)).find((each) => each !== undefined);
		if (since === undefined || Math.abs(now - since) >= AGAIN_MS) {
			for (const id of ids) this.#since.set(id, now);
			return true;
		}
		return Math.abs(now - since) < KEPT_MS;
	}
}
/** How long a machine without the folder asked for is out for that one; then it is looked at again. */
const WITHOUT_MS = 2 * 60_000;
/** How long a machine is kept for whoever makes the session. */
const GIVEN_MS = 2 * 60_000;
/** A rule that keeps it out everywhere may be one being changed, or a machine Pi lost sight of: only past this. */
const REFUSED_MS = 10 * 60_000;
const MOST_TRIES = 5;
/** How often what one waits for is told again when only that changed. */
const HEARD_MS = 60_000;

export class Queue {
	readonly #placer: Placer;
	readonly #waiters: () => readonly Waiter[];
	/** Those told they have a machine, by this server, and the ones of them being opened. */
	readonly #told = new Set<string>();
	readonly #opening = new Set<string>();
	readonly #keeping = new Keeping();
	/** Since when no machine may take one. */
	readonly #refused = new Map<string, number>();
	/** How often telling the end of one failed. */
	readonly #unheard = new Map<string, number>();
	/** What each waiter last heard, and when. */
	readonly #heard = new Map<string, { readonly place: number; readonly why: string; readonly at: number }>();
	/** The machines without the folder one asked for, by its id: until when, and why. */
	readonly #without = new Map<string, Map<string, { readonly until: number; readonly why: string }>>();
	/** When the newest was given its machine; a server just started waits its pause too. */
	#last = epochNow();

	constructor(placer: Placer, waiters: () => readonly Waiter[]) {
		this.#placer = placer;
		this.#waiters = waiters;
	}

	/** One look: ends those waiting too long, and gives the first that fits its machine. */
	async pass(root: Root): Promise<void> {
		const store = await root.get(BalancerStore, {});
		if ((await store.waiting({}, root)).length === 0) return;
		const { hours, pauseSeconds } = (await settingsNow(root)).file?.dispatch?.queue ?? QUEUE;
		for (const row of await store.waiting({}, root)) if (row.machine !== "") await this.#follow(row, root);
		// After what `#follow` took back, and before any is given: one that is over isn't given a machine again.
		for (const row of await store.waiting({}, root)) {
			if (row.machine !== "") continue;
			if (epochNow() - row.at > hours * 3_600_000)
				await this.#ends(row, "expired", `no machine had room for it in ${hours} h. The last: ${row.why}`, root);
			else if (row.tries >= MOST_TRIES)
				await this.#ends(
					row,
					"refused",
					`it could not be opened in ${row.tries} tries. The last: ${row.why}`,
					root,
				);
		}
		if (Math.abs(epochNow() - this.#last) >= pauseSeconds * 1_000) await this.#giveNext(hours, root);
		await this.#tellPlaces(root);
	}

	/** Tells who asked for one a person took out; it doesn't come back if they can't be told. */
	async tellEnd(row: Kept, how: WaitEnd, reason: string, root: Root): Promise<void> {
		this.#forget(row.id);
		await this.#waiterOf(row)
			?.ended(row.id, how, reason, root)
			.catch((error: unknown) => reportError("balancer: nobody was told that one was cancelled", error, root));
	}

	/** Takes one out; whoever asked is told first, so that a cut in between tells it again rather than never. */
	async end(row: Kept, how: WaitEnd, reason: string, root: Root): Promise<void> {
		try {
			await this.#waiterOf(row)?.ended(row.id, how, reason, root);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			// Whoever asked may be gone for good: it doesn't stay for ever for that.
			const times = (this.#unheard.get(row.id) ?? 0) + 1;
			this.#unheard.set(row.id, times);
			if (times < MOST_TRIES) throw error;
			reportError("balancer: nobody was told that one waits no more", error, root);
		}
		await (await root.get(BalancerStore, {})).unqueue({ id: row.id, held: false }, root);
		this.#forget(row.id);
	}

	/** The same in a look: one that can't be told now holds up no other. */
	#ends(row: Kept, how: WaitEnd, reason: string, root: Root): Promise<void> {
		return this.end(row, how, reason, root).catch((error: unknown) => {
			root.abortSignal?.throwIfAborted();
			reportError("balancer: the end of one that waited was not told yet", error, root);
		});
	}

	#waiterOf = (row: Kept) => this.#waiters().find(({ origin }) => origin === row.origin);
	#forget(id: string): void {
		this.#told.delete(id);
		this.#unheard.delete(id);
		this.#without.delete(id);
		this.#refused.delete(id);
		this.#heard.delete(id);
	}

	async #giveNext(hours: number, root: Root): Promise<void> {
		const store = await root.get(BalancerStore, {});
		/** The machines kept for those that waited long, by id. */
		const held = new Map<string, string>();
		for (const row of await store.waiting({}, root)) {
			// Whose plugin is off or still starting: it waits, in nobody's way.
			if (row.machine !== "" || this.#waiterOf(row) === undefined) continue;
			// Over, and who asked could not be told yet.
			if (row.tries >= MOST_TRIES || epochNow() - row.at > hours * 3_600_000) continue;
			const asker = JSON.parse(row.asker) as Asker;
			const asked = JSON.parse(row.asked) as PlaceAsked;
			let given = false;
			const none = this.#withoutFolder(row.id);
			const picked = await this.#placer
				.pick(asker, asked, root, {
					held,
					lacks: new Map([...none].map(([id, { why }]) => [id, why])),
					without: (ids, why) => {
						for (const id of ids) none.set(id, { until: epochNow() + WITHOUT_MS, why });
					},
					keep: async (best, reason) => {
						// The one before had no such folder: that is no try.
						if (given) await store.takeBack({ id: row.id, why: row.why, counts: false, last: false }, root);
						given = await store.give(
							{ id: row.id, machine: best.ids[0]!, reason, ramGb: asked.ramGb ?? 0 },
							root,
						);
						return row.id;
					},
				})
				.catch((error: unknown) => {
					root.abortSignal?.throwIfAborted();
					return { best: undefined, later: [] as readonly MachineId[], why: why(error) };
				});
			if (picked.best !== undefined) {
				// Cancelled while it was chosen.
				if (!given) continue;
				this.#last = epochNow();
				await this.#follow({ ...row, machine: picked.best.ids[0]!, given: epochNow() }, root);
				return;
			}
			// Given one without the folder: that machine is out for it, and it waits for one that has it.
			if (given) await store.takeBack({ id: row.id, why: picked.why, counts: false, last: false }, root);
			const { later } = picked;
			await store.seen({ id: row.id, why: picked.why, fits: [...later] }, root);
			if (later.length === 0) {
				const since = this.#refused.get(row.id) ?? epochNow();
				this.#refused.set(row.id, since);
				if (epochNow() - since >= REFUSED_MS) await this.#ends(row, "refused", picked.why, root);
				continue;
			}
			this.#refused.delete(row.id);
			if (epochNow() - row.at < PATIENCE_MS) continue;
			const best = await this.#roomiest(later, held, root);
			if (best.length === 0 || !this.#keeping.take(best, epochNow())) continue;
			for (const id of best) held.set(id, "kept for one that has waited long");
		}
	}

	/** The machines known now not to have the folder that one asked for. */
	#withoutFolder(id: string) {
		const all = this.#without.get(id) ?? new Map<string, { readonly until: number; readonly why: string }>();
		for (const [machine, { until }] of all) if (until < epochNow()) all.delete(machine);
		this.#without.set(id, all);
		return all;
	}

	/** Of `fits`, every id of the machine nearest to having room: the one with the most memory available. */
	async #roomiest(fits: readonly MachineId[], held: ReadonlyMap<string, string>, root: Root) {
		const { all } = await this.#placer.everywhere(root);
		const ram = ({ measured, promised }: Machine) => (measured === null ? -1 : measured.ramGb - promised);
		const [best] = all
			.filter(({ ids }) => ids.some((id) => fits.includes(id)) && !ids.some((id) => held.has(id)))
			.sort((a, b) => ram(b) - ram(a));
		return best?.ids ?? [];
	}

	/** One that has its machine: whoever asked is told once by this server, and has two minutes. */
	async #follow(row: Kept, root: Root): Promise<void> {
		const store = await root.get(BalancerStore, {});
		const waiter = this.#waiterOf(row);
		// One being opened now is let end, however slow: given to another too, there would be two.
		if (this.#opening.has(row.id)) return;
		if (Math.abs(epochNow() - row.given) > GIVEN_MS) {
			// Whoever asked didn't come for it: the machine did nothing wrong, and the others go first now.
			this.#told.delete(row.id);
			const why = "nobody opened it on the machine it was given";
			await store.takeBack({ id: row.id, why, counts: true, last: true }, root);
			return;
		}
		if (waiter === undefined || this.#told.has(row.id)) return;
		this.#told.add(row.id);
		this.#opening.add(row.id);
		// Beside the queue: one slow to open holds up nobody.
		void this.#placer
			.asServer((own) => waiter.granted(row.id, own), BACKGROUND_CONTEXT)
			.catch(async (error: unknown) => {
				reportError("balancer: a session that waited could not be opened", error, BACKGROUND_CONTEXT);
				await this.#placer.asServer(async (own) => {
					const now = await (await own.get(BalancerStore, {})).waiting({}, own);
					if (!now.some((each) => each.id === row.id && each.machine !== "")) return;
					this.#told.delete(row.id);
					// Told through the plugin that opens it, only its words are left.
					const { folder } = JSON.parse(row.asked) as PlaceAsked;
					const lost = folder !== undefined && why(error).includes(noFolder(folder));
					if (lost)
						this.#withoutFolder(row.id).set(row.machine, { until: epochNow() + WITHOUT_MS, why: why(error) });
					else this.#placer.rest(row.machine as MachineId);
					const back = { id: row.id, why: why(error), counts: !lost, last: false };
					await (await own.get(BalancerStore, {})).takeBack(back, own);
				}, BACKGROUND_CONTEXT);
			})
			.catch((error: unknown) => reportError("balancer: a machine was not given back", error, BACKGROUND_CONTEXT))
			.finally(() => this.#opening.delete(row.id));
	}

	/** Tells each waiter its place, when it or what it waits for changed. */
	async #tellPlaces(root: Root): Promise<void> {
		const waiting = await (await root.get(BalancerStore, {})).waiting({}, root);
		for (const [index, row] of waiting.entries()) {
			const now = placeOf(waiting, index);
			const heard = this.#heard.get(row.id);
			if (row.machine !== "" || (heard?.place === now.place && heard.why === now.why)) continue;
			// Its place at once; how much memory a machine has now, once a minute: each is a write of who keeps it.
			if (heard?.place === now.place && Math.abs(epochNow() - heard.at) < HEARD_MS) continue;
			this.#heard.set(row.id, { ...now, at: epochNow() });
			await this.#waiterOf(row)
				?.moved?.(row.id, now, root)
				.catch((error: unknown) => reportError("balancer: a place in the queue was not told", error, root));
		}
		const there = new Set(waiting.map(({ id }) => id));
		for (const id of [...this.#told, ...this.#heard.keys(), ...this.#without.keys()])
			if (!there.has(id)) this.#forget(id);
	}
}

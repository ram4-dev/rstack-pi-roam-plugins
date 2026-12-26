// The arena: who is here, who looks for a battle, who asks whom, and the battles going on. It decides everything; a
// page only asks and is told. It knows people by a name and a level that whoever makes it gives, so another meeting
// point could use it as it is.
import type { Event, Match, Pick, Rival, Shown, View, Who } from "./contract.ts";
import type { Team } from "./dex.ts";
import {
	activeOf,
	anyAttack,
	type Battle,
	begin,
	type Choice,
	canChange,
	effectOn,
	endFor,
	healthOf,
	lengthOf,
	machine,
	movesOf,
	other,
	play,
	type Seat,
	type Side,
} from "./engine.ts";
import { HIGHEST, LOWEST } from "./level.ts";
import type { Kind, Past, Person, Playing, Seated } from "./store.ts";
import type { Used } from "./tokens.ts";

export const TURN_MS = 30_000;
/** Who goes for longer loses. */
export const GONE_MS = 60_000;
export const ASK_MS = 20_000;
/** A reload takes less: until then, who looks for a battle still does. */
const BLINK_MS = 4_000;
const PAST = 8;
/** An ended battle nobody closed. */
const KEPT_MS = 10 * 60_000;

export type Outside = {
	readonly now: () => number;
	readonly random: () => number;
	/** Two creatures: PokéAPI's, or the plugin's with `api` off or when they can't be had. */
	readonly draw: (api: boolean) => Promise<{ readonly team: Team; readonly api: boolean }>;
	readonly put: (rows: readonly { kind: Kind; id: string; body: string }[]) => void;
	readonly drop: (kind: Kind, id: string) => void;
	/**
	 * Gets two people's creatures ready for a battle of their own, where neither brings theirs. It may take a while;
	 * `off`: there is none after all, because of whom it names.
	 */
	readonly pair?: (first: string, second: string) => Promise<Paired>;
	readonly today: () => string;
	readonly changed: () => void;
};
export type Paired =
	| { readonly kind: "ready"; readonly teams: readonly [Team, Team]; readonly drawn: NonNullable<Playing["drawn"]> }
	| { readonly kind: "off"; readonly by: readonly string[] };
type Level = { level: number; used: Used; counts: boolean };
type Asked = { from: string; to: string; until: number };

const NOBODY: Omit<Person, "person"> = { own: null, api: null, drawnOn: "", won: 0, lost: 0, past: [] };
const NO_LEVEL: Level = { level: LOWEST, used: { tokens: 0, sessions: 0 }, counts: false };
const NO_WORDS = { es: "", en: "" };

export class Arena {
	readonly #out: Outside;
	readonly #people = new Map<string, Person>();
	readonly #names = new Map<string, string>();
	readonly #levels = new Map<string, Level>();
	readonly #here = new Set<string>();
	/** Since when each one looks for a battle, whom they said no to, and when they left the page (0: they are there). */
	readonly #seeking = new Map<string, { since: number; no: Set<string>; goneAt: number }>();
	#asks: Asked[] = [];
	readonly #refused = new Map<string, string>();
	readonly #playing = new Map<string, Playing>();
	readonly #drawing = new Set<string>();
	/** Whose draw couldn't reach PokéAPI: they play with the plugin's until it can. */
	readonly #offline = new Set<string>();
	/** The machine's next team, asked for before it is needed. */
	#spare: Promise<{ team: Team; api: boolean }> | undefined;
	/** Those whose battle is being got ready. */
	readonly #pairing = new Set<string>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#api = false;
	#closed = false;

	constructor(out: Outside) {
		this.#out = out;
	}

	/** What was kept, when Pi starts. Nobody is there yet, so each one's minute to come back begins. */
	restore(people: readonly Person[], battles: readonly Playing[], api: boolean): void {
		this.#api = api;
		for (const each of people) this.#people.set(each.person, each);
		for (const each of battles) {
			const now = this.#out.now();
			for (const seated of each.seats)
				if (seated.person !== "" && !this.#here.has(seated.person)) seated.goneAt = now;
			each.endsAt = Math.max(each.endsAt, now + TURN_MS);
			this.#playing.set(each.id, each);
		}
		this.#told();
	}
	close(): void {
		this.#closed = true;
		clearTimeout(this.#timer);
	}
	get api(): boolean {
		return this.#api;
	}

	/** Who has the game open now, by the pages that hold it. */
	here(now: ReadonlyMap<string, string>): void {
		const at = this.#out.now();
		for (const [person, name] of now) {
			this.#names.set(person, name);
			if (this.#here.has(person)) continue;
			this.#here.add(person);
			const seek = this.#seeking.get(person);
			if (seek !== undefined) seek.goneAt = 0;
			this.#seatOf(person, (seated) => {
				seated.goneAt = 0;
			});
		}
		for (const person of [...this.#here]) {
			if (now.has(person)) continue;
			this.#here.delete(person);
			this.#dropAsks(person);
			const seek = this.#seeking.get(person);
			if (seek !== undefined) seek.goneAt = at;
			this.#seatOf(person, (seated, playing) => {
				if (playing.battle.end === null) seated.goneAt = at;
			});
		}
		this.#told();
	}
	/** Somebody opened the game: their team, if they have none. */
	enter(person: string, name: string): Promise<unknown> {
		this.#names.set(person, name);
		if (!this.#people.has(person)) this.#people.set(person, { person, ...structuredClone(NOBODY) });
		const set = this.#api ? "api" : "own";
		// Where people are paired nobody plays against the machine.
		if (this.#out.pair === undefined) this.#spare ??= this.#out.draw(this.#api);
		return this.#people.get(person)![set] === null ? this.#draw(person) : Promise.resolve();
	}
	/** Nothing more is known of somebody who left, unless a battle still needs them. */
	forget(person: string): boolean {
		const needed = this.#here.has(person) || this.#pairing.has(person) || this.#seeking.has(person);
		if (needed || this.#playingOf(person) !== undefined) return false;
		this.#dropAsks(person);
		for (const all of [this.#people, this.#names, this.#levels, this.#refused]) all.delete(person);
		return true;
	}
	/** Their battle and where they sit in it, as it is. */
	playingOf(person: string): readonly [Playing, Seat] | undefined {
		const playing = this.#playingOf(person);
		return playing === undefined ? undefined : this.#at(person, playing.id);
	}
	isPlaying(person: string): boolean {
		return !this.#isFree(person);
	}
	present(): Iterable<string> {
		return this.#here;
	}
	farOf(person: string): Person["far"] {
		return this.#people.get(person)?.far;
	}
	keepFar(person: string, far: NonNullable<Person["far"]>): void {
		const row = this.#people.get(person);
		if (row === undefined) return;
		row.far = far;
		this.#putPerson(row);
	}
	/** One played somewhere else, told here as any other. */
	record(person: string, { rival, won, why }: { rival: string; won: boolean; why: Past["why"] }): void {
		const row = this.#people.get(person);
		if (row === undefined) return;
		row[won ? "won" : "lost"] += 1;
		row.past = [{ at: this.#out.now(), rival, machine: false, won, why }, ...row.past].slice(0, PAST);
		this.#putPerson(row);
		this.#told();
	}
	levels(used: ReadonlyMap<string, Used> | undefined, levelFor: (tokens: number) => number): void {
		for (const person of this.#people.keys()) {
			const mine = used?.get(person) ?? { tokens: 0, sessions: 0 };
			this.#levels.set(person, { level: levelFor(mine.tokens), used: mine, counts: used !== undefined });
		}
		this.#told();
	}

	async #draw(person: string): Promise<boolean> {
		if (this.#drawing.has(person)) return false;
		this.#drawing.add(person);
		this.#told();
		try {
			const { team, api } = await this.#out.draw(this.#api);
			const row = this.#people.get(person)!;
			if (this.#api && !api) this.#offline.add(person);
			else this.#offline.delete(person);
			// Without internet, the plugin's own are played with, and the next time it is tried again.
			if (api || row.own === null || !this.#api) row[api ? "api" : "own"] = team;
			this.#putPerson(row);
			return api === this.#api;
		} finally {
			this.#drawing.delete(person);
			this.#told();
		}
	}
	/** Another draw, once a day. One that could not reach PokéAPI isn't counted. */
	async redraw(person: string): Promise<void> {
		const row = this.#people.get(person);
		if (row === undefined || row.drawnOn === this.#out.today() || this.#playingOf(person)?.battle.end === null)
			return;
		if (await this.#draw(person)) {
			row.drawnOn = this.#out.today();
			this.#putPerson(row);
			this.#told();
		}
	}
	setApi(on: boolean): void {
		if (on === this.#api) return;
		this.#api = on;
		this.#out.put([{ kind: "setting", id: "api", body: JSON.stringify({ api: on }) }]);
		this.#spare = undefined;
		this.#offline.clear();
		for (const person of this.#here) void this.enter(person, this.#names.get(person) ?? "");
		this.#told();
	}

	seek(person: string, on: boolean): void {
		this.#refused.delete(person);
		if (!on) this.#seeking.delete(person);
		else if (this.#isFree(person) && this.#teamOf(person) !== undefined && !this.#seeking.has(person)) {
			this.#dropAsks(person);
			// Both asked for a battle: there it is. Not with who just said no to them.
			const [rival] = [...this.#seeking].filter(([, { no, goneAt }]) => goneAt === 0 && !no.has(person));
			if (rival !== undefined) {
				this.#begin(person, rival[0]);
				return;
			}
			this.#seeking.set(person, { since: this.#out.now(), no: new Set(), goneAt: 0 });
		}
		this.#told();
	}
	ask(person: string, to: string): void {
		const theirs = this.#seeking.get(to);
		if (person === to || !this.#isFree(person) || this.#teamOf(person) === undefined) return;
		if (theirs === undefined || theirs.goneAt !== 0) {
			this.#refused.set(person, "gone");
			this.#told();
			return;
		}
		// A no stands while they look: asking again would only bother them.
		if (theirs.no.has(person)) {
			this.#refused.set(person, "no");
			this.#told();
			return;
		}
		this.#refused.delete(person);
		this.#asks = this.#asks.filter(({ from }) => from !== person);
		this.#asks.push({ from: person, to, until: this.#out.now() + ASK_MS });
		this.#told();
	}
	answer(person: string, from: string, yes: boolean): void {
		if (!this.#asks.some((each) => each.from === from && each.to === person)) return;
		if (yes && this.#isFree(from) && this.#isFree(person)) {
			this.#begin(from, person);
			return;
		}
		this.#asks = this.#asks.filter((each) => each.from !== from || each.to !== person);
		this.#seeking.get(person)?.no.add(from);
		this.#refused.set(from, "no");
		this.#told();
	}
	async machine(person: string): Promise<void> {
		if (!this.#isFree(person) || this.#teamOf(person) === undefined) return;
		this.#spare ??= this.#out.draw(this.#api);
		const { team } = await this.#spare;
		this.#spare = undefined;
		// It took a moment: they may have found somebody.
		if (this.#closed || !this.#isFree(person)) return;
		const near = this.#levelOf(person) + Math.floor(this.#out.random() * 5) - 2;
		const level = Math.min(HIGHEST, Math.max(LOWEST, near));
		this.#start([this.#seat(person), { person: "", name: "", level, goneAt: 0, again: true, left: false }], team);
		this.#spare = this.#out.draw(this.#api);
	}

	choose(person: string, id: string, turn: number, pick: Pick): void {
		const [playing, seat] = this.#at(person, id) ?? [];
		if (playing === undefined || seat === undefined) return;
		const { battle } = playing;
		// One pressed late is of a turn already played.
		if (battle.end !== null || battle.turn !== turn || playing.choices[seat] !== null) return;
		const side = battle.sides[seat];
		if (pick === "change" ? !canChange(side) : Number(pick) >= movesOf(activeOf(side).creature).length) return;
		playing.choices[seat] = pick === "change" ? { kind: "change" } : { kind: "attack", move: Number(pick) };
		if (playing.seats[other(seat)].person === "")
			playing.choices[other(seat)] = machine(battle, other(seat), this.#out.random);
		if (playing.choices.every((each) => each !== null)) this.#play(playing);
		this.#told();
	}
	giveUp(person: string, id: string): void {
		const [playing, seat] = this.#at(person, id) ?? [];
		if (playing === undefined || seat === undefined || playing.battle.end !== null) return;
		playing.battle = endFor(playing.battle, seat, "gaveUp");
		this.#finish(playing);
		this.#told();
	}
	/** Another with the same rival, once both want it. */
	again(person: string, id: string): void {
		const [playing, seat] = this.#at(person, id) ?? [];
		if (playing === undefined || seat === undefined || playing.battle.end === null) return;
		const rival = playing.seats[other(seat)];
		if (rival.left || (rival.person !== "" && !this.#here.has(rival.person))) return;
		playing.seats[seat].again = true;
		if (rival.person === "") {
			this.#drop(playing);
			void this.machine(person);
		} else if (rival.again) this.#begin(rival.person, person);
		this.#told();
	}
	/** The result was seen. */
	leave(person: string, id: string): void {
		const [playing, seat] = this.#at(person, id) ?? [];
		if (playing === undefined || seat === undefined || playing.battle.end === null) return;
		playing.seats[seat].left = true;
		if (playing.seats.every(({ person, left }) => left || person === "")) this.#drop(playing);
		this.#told();
	}

	#teamOf(person: string): Team | undefined {
		const row = this.#people.get(person);
		return (
			(this.#api ? row?.api : undefined) ??
			(this.#api && !this.#offline.has(person) ? undefined : row?.own) ??
			undefined
		);
	}
	#levelOf = (person: string): number => this.#levels.get(person)?.level ?? LOWEST;
	#playingOf(person: string): Playing | undefined {
		const all = [...this.#playing.values()].filter(({ seats }) =>
			seats.some((each) => each.person === person && !each.left),
		);
		return all.find(({ battle }) => battle.end === null) ?? all.at(-1);
	}
	#isFree(person: string): boolean {
		const playing = this.#playingOf(person);
		return !this.#pairing.has(person) && (playing === undefined || playing.battle.end !== null);
	}
	#at(person: string, id: string): [Playing, Seat] | undefined {
		const playing = this.#playing.get(id);
		const seat = playing?.seats.findIndex((each) => each.person === person && !each.left) ?? -1;
		return playing === undefined || seat < 0 ? undefined : [playing, seat as Seat];
	}
	/** Who is there isn't kept: after a stop, everybody's minute begins again. */
	#seatOf(person: string, change: (seated: Seated, playing: Playing) => void): void {
		for (const playing of this.#playing.values())
			for (const seated of playing.seats) if (seated.person === person) change(seated, playing);
	}
	#seat = (person: string): Seated => ({
		...{ person, name: this.#names.get(person) ?? "", level: this.#levelOf(person) },
		...{ goneAt: this.#here.has(person) ? 0 : this.#out.now(), again: false, left: false },
	});
	#dropAsks(person: string): void {
		this.#asks = this.#asks.filter(({ from }) => from !== person);
	}

	#begin(first: string, second: string): void {
		if (this.#out.pair !== undefined) void this.#pair(first, second, this.#out.pair);
		else this.#start([this.#seat(first), this.#seat(second)]);
	}
	async #pair(first: string, second: string, pair: NonNullable<Outside["pair"]>): Promise<void> {
		const both = [first, second];
		const sought = both.map((person) => this.#seeking.get(person));
		for (const person of both) {
			this.#pairing.add(person);
			this.#seeking.delete(person);
			this.#refused.delete(person);
			for (const { from, to } of this.#asks)
				if (to === person && !both.includes(from)) this.#refused.set(from, "gone");
			this.#asks = this.#asks.filter(({ from, to }) => from !== person && to !== person);
		}
		this.#told();
		const paired = await pair(first, second);
		for (const person of both) this.#pairing.delete(person);
		if (this.#closed) return;
		if (paired.kind === "ready") {
			this.#start([this.#seat(first), this.#seat(second)], undefined, paired);
			return;
		}
		// Who was looking still is, but for who called it off.
		for (const [at, person] of both.entries()) {
			const seek = sought[at];
			if (seek !== undefined && this.#here.has(person) && !paired.by.includes(person))
				this.#seeking.set(person, seek);
			if (paired.by.some((each) => each !== person)) this.#refused.set(person, "gone");
		}
		this.#told();
	}
	#start(seats: [Seated, Seated], theMachines?: Team, paired?: Paired & { kind: "ready" }): void {
		const teams = paired?.teams ?? seats.map(({ person }) => (person === "" ? theMachines : this.#teamOf(person)));
		const [one, two] = teams;
		if (one === undefined || two === undefined) return;
		for (const { person } of seats) {
			if (person === "") continue;
			this.#seeking.delete(person);
			this.#refused.delete(person);
			// Whoever else asked either of them is told that they are playing.
			for (const { from, to } of this.#asks)
				if (to === person && !seats.some((each) => each.person === from)) this.#refused.set(from, "gone");
			this.#asks = this.#asks.filter(({ from, to }) => from !== person && to !== person);
			// The one before, still on the page of this one.
			for (const before of [...this.#playing.values()])
				if (before.battle.end !== null) {
					for (const each of before.seats) if (each.person === person) each.left = true;
					if (before.seats.every((each) => each.left || each.person === "")) this.#drop(before);
				}
		}
		const now = this.#out.now();
		const dice = Math.floor(this.#out.random() * 2 ** 31);
		const entry = (seat: Seat) => ({ level: seats[seat].level, team: teams[seat]!.creatures });
		const playing: Playing = {
			...{ id: `${now.toString(36)}-${dice.toString(36)}`, seats, types: { ...one.types, ...two.types } },
			battle: begin([entry(0), entry(1)], { ...one.chart, ...two.chart }, dice),
			...{ choices: [null, null], at: now, endsAt: now + TURN_MS },
			...(paired === undefined ? {} : { drawn: paired.drawn }),
		};
		this.#playing.set(playing.id, playing);
		this.#putPlaying(playing);
		this.#told();
	}

	#play(playing: Playing): void {
		const late: Seat[] = [];
		const choice = (seat: Seat): Choice => {
			const chosen = playing.choices[seat];
			if (chosen !== null) return chosen;
			if (playing.seats[seat].person === "") return machine(playing.battle, seat, this.#out.random);
			late.push(seat);
			return anyAttack(playing.battle, seat, this.#out.random);
		};
		// Other dice each turn: what came before says nothing of what comes.
		const dice = Math.floor(this.#out.random() * 2 ** 31);
		playing.battle = play({ ...playing.battle, dice }, [choice(0), choice(1)], late);
		playing.choices = [null, null];
		playing.at = this.#out.now();
		// What happened is seen first; the time to choose is counted after.
		playing.endsAt = playing.at + lengthOf(playing.battle.happened) + TURN_MS;
		if (playing.battle.end !== null) this.#finish(playing);
		else this.#putPlaying(playing);
	}
	#finish(playing: Playing): void {
		const { battle, seats } = playing;
		if (battle.end === null) return;
		playing.at = this.#out.now();
		playing.endsAt = playing.at + KEPT_MS;
		const rows: Person[] = [];
		for (const seat of [0, 1] as const) {
			const row = this.#people.get(seats[seat].person);
			if (row === undefined) continue;
			const rival = seats[other(seat)];
			const won = battle.end.winner === seat;
			row[won ? "won" : "lost"] += 1;
			const line = { at: playing.at, rival: rival.name, machine: rival.person === "", won, why: battle.end.why };
			row.past = [line, ...row.past].slice(0, PAST);
			rows.push(row);
		}
		// Together: a battle isn't counted twice, nor lost, if Pi stops now.
		this.#out.put([
			...rows.map((row) => ({ kind: "person" as const, id: row.person, body: JSON.stringify(row) })),
			{ kind: "battle", id: playing.id, body: JSON.stringify(playing) },
		]);
	}
	#drop(playing: Playing): void {
		this.#playing.delete(playing.id);
		this.#out.drop("battle", playing.id);
	}
	#putPerson = (row: Person) => this.#out.put([{ kind: "person", id: row.person, body: JSON.stringify(row) }]);
	#putPlaying = (playing: Playing) =>
		this.#out.put([{ kind: "battle", id: playing.id, body: JSON.stringify(playing) }]);

	/** What time alone changes, and when it next will: with nobody playing there is no timer. */
	#told(): void {
		if (this.#closed) return;
		const now = this.#out.now();
		for (const { from, until } of this.#asks) if (until <= now) this.#refused.set(from, "silent");
		this.#asks = this.#asks.filter(({ until }) => until > now);
		for (const [person, { goneAt }] of [...this.#seeking])
			if (goneAt !== 0 && goneAt + BLINK_MS <= now) this.#seeking.delete(person);
		for (const playing of [...this.#playing.values()]) {
			if (playing.battle.end !== null) {
				if (playing.endsAt <= now) this.#drop(playing);
				continue;
			}
			// Both gone: whoever went first.
			const gone = ([0, 1] as const)
				.filter((seat) => playing.seats[seat].goneAt !== 0 && playing.seats[seat].goneAt + GONE_MS <= now)
				.sort((a, b) => playing.seats[a].goneAt - playing.seats[b].goneAt)[0];
			if (gone !== undefined) {
				playing.battle = endFor(playing.battle, gone, "left");
				this.#finish(playing);
			} else if (playing.endsAt <= now) this.#play(playing);
		}
		const next = [
			...this.#asks.map(({ until }) => until),
			...[...this.#seeking.values()].flatMap(({ goneAt }) => (goneAt === 0 ? [] : [goneAt + BLINK_MS])),
			...[...this.#playing.values()].flatMap(({ battle, seats, endsAt }) => [
				endsAt,
				...(battle.end === null ? seats.flatMap(({ goneAt }) => (goneAt === 0 ? [] : [goneAt + GONE_MS])) : []),
			]),
		];
		clearTimeout(this.#timer);
		this.#timer =
			next.length === 0 ? undefined : setTimeout(() => this.#told(), Math.max(20, Math.min(...next) - now));
		// Node's; elsewhere it is a number.
		if (typeof this.#timer === "object") this.#timer.unref();
		this.#out.changed();
	}

	viewOf(person: string): View {
		const row = this.#people.get(person);
		const team = this.#teamOf(person);
		const { level, used, counts } = this.#levels.get(person) ?? NO_LEVEL;
		const playing = this.#playingOf(person);
		const rivalOf = (id: string): Rival => ({
			...{ person: id, name: this.#names.get(id) ?? "", level: this.#levelOf(id) },
		});
		const asking = this.#asks.find(({ from }) => from === person);
		return {
			ready: row !== undefined && team !== undefined && this.#levels.has(person),
			...{ level, tokens: used.tokens, sessions: used.sessions, counts },
			team: (team?.creatures ?? []).map((creature) => ({ creature, health: healthOf(creature.stats, level) })),
			from: !this.#api ? "own" : this.#offline.has(person) && row?.api == null ? "offline" : "api",
			types: Object.entries({ ...team?.types, ...playing?.types }).map(([type, name]) => ({ type, name })),
			canDraw: row !== undefined && row.drawnOn !== this.#out.today(),
			drawing: this.#drawing.has(person),
			...{ won: row?.won ?? 0, lost: row?.lost ?? 0, past: row?.past ?? [] },
			seeking: this.#seeking.get(person)?.since ?? 0,
			seekers: [...this.#seeking].flatMap(([id, { goneAt }]) =>
				id === person || goneAt !== 0 ? [] : [rivalOf(id)],
			),
			asked: this.#asks.flatMap(({ from, to, until }) => (to === person ? [{ ...rivalOf(from), until }] : [])),
			asking: asking === undefined ? null : { name: rivalOf(asking.to).name, until: asking.until },
			refused: this.#refused.get(person) ?? "",
			match: playing === undefined ? null : this.#matchOf(playing, person),
			api: this.#api,
		};
	}

	/** A battle as one of the two sees it: of the rival, only what came out. */
	#matchOf({ id, seats, battle, choices, at, endsAt }: Playing, person: string): Match {
		const mine: Seat = seats[0].person === person ? 0 : 1;
		const theirs = other(mine);
		const whoOf = (seat: Seat): Who => (seat === mine ? "you" : "rival");
		const shown = (side: Side, slot: number, own: boolean): Shown | null => {
			const fighter = side.team[slot]!;
			if (!own && !side.seen[slot]) return null;
			const { name, types, art } = fighter.creature;
			const front = activeOf(battle.sides[theirs]).creature.types;
			return {
				...{ name, types, art, hp: fighter.hp, most: fighter.most, active: side.active === slot },
				moves: !own
					? []
					: movesOf(fighter.creature).map(({ name, type, power, accuracy }) => ({
							...{ name, type, power, accuracy, effect: effectOn(battle.chart, type, front) },
						})),
			};
		};
		const player = (seat: Seat) => ({
			...{ name: seats[seat].name, machine: seats[seat].person === "", level: seats[seat].level },
			team: battle.sides[seat].team.map((_each, slot) => shown(battle.sides[seat], slot, seat === mine)),
		});
		const rival = seats[theirs];
		return {
			...{ id, turn: battle.turn, you: player(mine), rival: player(theirs), at, endsAt },
			happened: this.#eventsOf(battle, mine, whoOf),
			chose: choices[mine] !== null,
			goneAt: battle.end === null && rival.goneAt !== 0 ? rival.goneAt + GONE_MS : 0,
			end: battle.end === null ? null : { won: battle.end.winner === mine, why: battle.end.why },
			again: {
				...{ you: seats[mine].again, rival: rival.again },
				there: rival.person === "" || (!rival.left && this.#here.has(rival.person)),
			},
		};
	}
	#eventsOf(battle: Battle, mine: Seat, whoOf: (seat: Seat) => Who): Event[] {
		return battle.happened.map((each): Event => {
			const none = { name: NO_WORDS, slot: 0, move: NO_WORDS, type: "", hit: true, effect: 1, critical: false };
			const event = { ...none, kind: each.kind, who: whoOf(each.seat), you: 0, rival: 0 };
			if (each.kind === "in" || each.kind === "faint")
				return { ...event, name: battle.sides[each.seat].team[each.slot]!.creature.name, slot: each.slot };
			if (each.kind !== "attack") return event;
			const { move, type, hit, effect, critical, hp } = each;
			return { ...event, move, type, hit, effect, critical, you: hp[mine], rival: hp[other(mine)] };
		});
	}
}

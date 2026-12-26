// Who is where in the Lobby's field, and how they get there. It draws nothing and asks nothing: it is told what each one
// does (`lobby-moves.ts`) and moves them. Every sheep has a state of its own; what a flock shares is its home, and where
// its collie takes the ones at work.
//
// Whoever has a place to go to walks a way made before it starts, round what is solid, and nobody on it can hold it
// back, only make it lean aside: so each one gets there, however many there are. Only the ones being herded are moved
// by what is around them, and they never leave their home.

import type { CollieName } from "./avatar.ts";
import {
	type Box,
	clamp,
	distance,
	type Field,
	fieldFor,
	hasRoom,
	inside,
	type Needs,
	roomy,
	type Spot,
	type View,
	wayTo,
} from "./lobby-field.ts";
import type { CollieMove, SheepMove } from "./lobby-moves.ts";
import type { Sheep } from "./sheep.ts";

export type FieldSheep = {
	readonly id: string;
	readonly look: Sheep;
	readonly move: SheepMove;
	/** Left out of a crowded field. */
	readonly out: boolean;
};
export type FieldFlock = {
	readonly id: string;
	readonly look: CollieName;
	readonly move: CollieMove;
	/** Made while the field is looked at: it comes in walking, and its sheep with it. */
	readonly arrives: boolean;
	/** Whether it has more sheep than these: what the list gets behind its last one was there before. */
	readonly more: boolean;
	/** The one active last first, as the list has them. */
	readonly sheep: readonly FieldSheep[];
};

export type Animal = {
	readonly kind: "collie" | "sheep";
	readonly id: string;
	/** Its collie's id. */
	readonly flock: string;
	readonly look: CollieName | Sheep;
	readonly x: number;
	readonly y: number;
	/** Where it looks, in radians: 0 to the front, a quarter turn to the right. */
	readonly facing: number;
	readonly does: "walks" | "stands" | "sits" | "grazes" | "lies";
	/** How far into its steps it is, and for how long it lives: they give the frame. */
	readonly stride: number;
	readonly clock: number;
	/** Waits for whoever looks. */
	readonly waits: boolean;
	/** On its way out, for good. */
	readonly leaves: boolean;
	/** Left out of a crowded field: it is gone at once, and as soon back. */
	readonly out: boolean;
};

type Goal =
	/** At its place. */
	| { readonly kind: "there" }
	/** On its way there, turn by turn, or to the ones at work, or out of the field. */
	| { readonly kind: "goes"; readonly way: Spot[]; readonly pace: number; readonly then: "there" | "herd" | "gone" }
	/** Herded, or herding. */
	| { readonly kind: "herd" };

/** Which places are for whom; none for the ones at work: they move. One keeps its own as long as this stays. */
const ZONES = {
	front: "front",
	pen: "pen",
	sleeps: "beds",
	alert: "own",
	sits: "own",
	apart: "apart",
	grazes: "yard",
	lies: "yard",
	stands: "yard",
	herded: undefined,
	herds: undefined,
} as const satisfies Record<SheepMove | CollieMove, string | undefined>;
type Zone = (typeof ZONES)[keyof typeof ZONES];

type Writable<T> = { -readonly [K in keyof T]: T[K] };
type Body = Writable<Animal> & {
	move: SheepMove | CollieMove;
	goal: Goal;
	spot: Spot | undefined;
	zone: Zone;
	vx: number;
	vy: number;
	/** Its own chance, so no two do the same at once. */
	readonly seed: number;
	/** Not in the field yet: it comes in by a side, or it is just there. */
	yet: "comes" | "appears" | undefined;
};

type Flock = {
	readonly id: string;
	/** The number of its home. */
	readonly home: number;
	readonly collie: Body;
	sheep: readonly Body[];
	/** Its list as last told: its ids, drawn or not, and whether there are more. */
	ids: readonly string[];
	more: boolean;
	/** The ground the ones at work have, and where they are being taken. */
	range: Box;
	aim: Spot | undefined;
	patience: number;
};

/** How a flock at work stands: for its sheep and its collie to go by. */
type Herd = {
	readonly sheep: readonly Body[];
	readonly middle: Spot;
	readonly wide: number;
	readonly stray: Body | undefined;
};

const TURN = Math.PI * 2;
/** A walk takes about so long, however far it is, between a stroll and a run. */
const PACES = {
	sheep: { seconds: 12, least: 46, most: 120 },
	collie: { seconds: 8, least: 92, most: 170 },
} as const;
/** How far one sees whom it has to walk around. */
const SIGHT = 30;
/** How far the others stay from one that is apart. */
const APART = 80;
/** How far from its ground one at work may be. */
const OVER = 10;
/** How far out of the field one comes from, and goes to. */
const OUTSIDE = 45;

export class World {
	/** Nobody walks: each one is at its place at once. */
	still: boolean;
	/** In seconds. */
	time = 0;
	field: Field;
	#view: View;
	readonly #random: () => number;
	/** What the field has room for. */
	#had: Needs = { flocks: [], penned: 0, front: 0 };
	readonly #flocks = new Map<string, Flock>();
	/** Those of no flock any more. */
	#leaving: readonly Body[] = [];
	#all: readonly Body[] = [];
	/** Which places are someone's, and what for. */
	readonly #taken = new Map<Spot, NonNullable<Zone>>();

	constructor(view: View, { still = false, random = Math.random }: { still?: boolean; random?: () => number } = {}) {
		this.#view = view;
		this.still = still;
		this.#random = random;
		this.field = fieldFor(view, this.#had);
	}

	get animals(): readonly Animal[] {
		return this.#all;
	}

	/** Whether anyone is on its way, or at work: else nothing moves but a tail or a bite. */
	get moves(): boolean {
		return this.#all.some(({ goal }) => goal.kind !== "there");
	}

	/** The view has another size. Nothing happened to anybody: each one is at its place in the new field, and none walks. */
	resize(view: View): void {
		this.#view = view;
		this.#plan(this.needs);
		this.settle();
	}

	/** Puts each one at its place at once. */
	settle(): void {
		this.#leaving = [];
		for (const flock of this.#flocks.values()) for (const [body, to] of posts(flock)) this.#put(body, to);
		this.#list();
	}

	/** What each one does now. Who does something else walks to it, and nobody else moves. */
	set(told: readonly FieldFlock[]): void {
		const before = new Map(this.#all.map((body) => [body.id, body]));
		const here = new Set(told.map(({ id }) => id));
		for (const id of [...this.#flocks.keys()]) if (!here.has(id)) this.#flocks.delete(id);
		for (const each of told) this.#tell(each, before);
		for (const body of before.values()) this.#release(body);
		this.#leaving = this.still ? [] : [...before.values()].filter(({ yet, out }) => yet === undefined && !out);
		const needs = this.needs;
		if (!hasRoom(this.#had, needs)) this.#plan(needs);
		// All that are left first: one may take the place another flock's leaves.
		for (const { collie, sheep } of this.#flocks.values())
			for (const body of [collie, ...sheep]) if (body.zone !== ZONES[body.move]) this.#release(body);
		for (const flock of this.#flocks.values()) this.#direct(flock);
		for (const body of this.#leaving) this.#dismiss(body);
		this.#list();
	}

	step(seconds: number): void {
		this.time += seconds;
		for (const flock of this.#flocks.values()) {
			const herd = herdOf(flock);
			this.#lead(flock, herd, seconds);
			for (const body of [flock.collie, ...flock.sheep]) this.#live(body, flock, herd, seconds);
		}
		if (this.#leaving.length === 0) return;
		for (const body of this.#leaving) this.#live(body, undefined, undefined, seconds);
		const left = this.#leaving.filter(({ goal }) => goal.kind !== "there");
		if (left.length === this.#leaving.length) return;
		this.#leaving = left;
		this.#list();
	}

	/** Takes note of what `told` says of its flock. Whoever it finds in `before` it takes out of there. */
	#tell(told: FieldFlock, before: Map<string, Body>): void {
		const take = (id: string) => {
			const body = before.get(id);
			before.delete(id);
			return body;
		};
		const known = this.#flocks.get(told.id);
		const flock = known ?? this.#newFlock(told, take(told.id));
		this.#flocks.set(told.id, flock);
		Object.assign(flock.collie, { look: told.look, move: told.move, waits: told.move === "front", leaves: false });
		const made = madeSince(
			flock,
			told.sheep.map(({ id }) => id),
		);
		const sheep: Body[] = [];
		if (known !== undefined) before.delete(told.id);
		for (const { id, look, move, out } of told.sheep) {
			const body = before.get(id);
			if (out) {
				if (body !== undefined) body.out = true;
				continue;
			}
			before.delete(id);
			const one = body ?? this.#body("sheep", id, look, known === undefined ? told.arrives : made.has(id));
			// From another flock it walks over.
			if (one.flock !== told.id) this.#release(one);
			Object.assign(one, { flock: told.id, look, move, waits: move === "front", leaves: false });
			sheep.push(one);
		}
		flock.sheep = sheep;
		flock.ids = told.sheep.map(({ id }) => id);
		flock.more = told.more;
	}

	#newFlock({ id, look, arrives }: FieldFlock, back: Body | undefined): Flock {
		const used = new Set([...this.#flocks.values()].map(({ home }) => home));
		let home = 0;
		while (used.has(home)) home++;
		return {
			id,
			home,
			collie: back ?? this.#body("collie", id, look, arrives),
			sheep: [],
			ids: [],
			more: false,
			range: { x0: 0, x1: 0, y0: 0, y1: 0 },
			aim: undefined,
			patience: 0,
		};
	}

	#body(kind: Body["kind"], id: string, look: Body["look"], comes: boolean): Body {
		const seed = this.#random();
		return {
			kind,
			id,
			flock: id,
			look,
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
			facing: 0,
			does: "stands",
			stride: seed * TURN,
			clock: this.#random() * 9,
			waits: false,
			leaves: false,
			out: false,
			move: "stands",
			goal: { kind: "there" },
			spot: undefined,
			zone: undefined,
			seed,
			yet: comes ? "comes" : "appears",
		};
	}

	#release(body: Body): void {
		if (body.spot !== undefined) this.#taken.delete(body.spot);
		body.spot = undefined;
		body.zone = undefined;
	}

	/** It is archived: it walks out by the nearest side. */
	#dismiss(body: Body): void {
		if (body.leaves) return;
		const { width, pen } = this.field;
		body.leaves = true;
		body.waits = false;
		const to = { x: body.x < width / 2 ? -OUTSIDE : width + OUTSIDE, y: Math.max(body.y, pen.y1 + 60) };
		this.#send(body, to, "gone");
	}

	/** Gives each of a flock its place by what it does, and sends there whoever isn't. */
	#direct(flock: Flock): void {
		this.#house(flock);
		for (const [body, to] of posts(flock)) {
			if (body.yet === "comes" && !this.still) {
				// By the side its home is nearest to, as high as its home is.
				const { box } = this.field.homes[flock.home]!;
				body.x = box.x0 + box.x1 < this.field.width ? -OUTSIDE : this.field.width + OUTSIDE;
				body.y = box.y0 + this.#random() * (box.y1 - box.y0);
				body.yet = undefined;
				this.#send(body, to, body.spot === undefined ? "herd" : "there");
			} else if (body.yet !== undefined) this.#put(body, to);
			else if (!isAt(body, to, flock.range)) {
				if (this.still) this.#put(body, to);
				else this.#send(body, to, body.spot === undefined ? "herd" : "there");
			}
		}
	}

	/** Finds a place for each of a flock that has none and needs one. */
	#house(flock: Flock): void {
		const place = (body: Body, zone: Zone) => {
			if (zone === undefined || body.spot !== undefined) return;
			body.spot = this.#free(zone, flock.home);
			body.zone = zone;
			this.#taken.set(body.spot, zone);
		};
		// Who goes apart after the others: from them.
		const bodies = [flock.collie, ...flock.sheep];
		for (const body of bodies) if (ZONES[body.move] !== "apart") place(body, ZONES[body.move]);
		for (const body of bodies) place(body, ZONES[body.move]);
		flock.range = this.#range(flock.home);
	}

	#free(zone: NonNullable<Zone>, home: number): Spot {
		const { front, penned, beds, homes } = this.field;
		const { collie, spots } = homes[home]!;
		/** The free one of `all` that `far` says the least of. */
		const best = (all: readonly Spot[], far: (spot: Spot) => number) => {
			const free = all.filter((spot) => !this.#taken.has(spot)).map((spot) => ({ spot, far: far(spot) }));
			return free.length === 0 ? undefined : free.reduce((a, b) => (b.far < a.far ? b : a)).spot;
		};
		const others = (of: Zone) => spots.filter((spot) => this.#taken.get(spot) === of);
		switch (zone) {
			case "own":
				return collie;
			case "front":
				// In the nearest row, and there as near as can be to its own flock.
				return best(front, ({ x, y }) => (front[0]!.y - y) * 100 + Math.abs(x - collie.x)) ?? collie;
			case "pen":
				return best(penned, () => 0) ?? collie;
			case "beds":
				return best(beds, () => 0) ?? collie;
			case "apart": {
				// Well away from the others, and else as far back as can be: the ones at work move in front.
				const quiet = [collie, ...others("yard")];
				const near = (spot: Spot) => Math.min(...quiet.map((each) => distance(each, spot)), APART * 1.3);
				return best(spots, (spot) => (spot.y - collie.y) * 0.1 - near(spot)) ?? collie;
			}
			case "yard": {
				// Near its collie, and not beside one that is apart.
				const black = others("apart");
				const beside = (spot: Spot) => black.some((each) => distance(each, spot) < APART);
				return best(spots, (spot) => distance(spot, collie) + (beside(spot) ? 1000 : 0)) ?? collie;
			}
		}
	}

	/** The ground the quiet ones leave of a home: what is in front of them. */
	#range(home: number): Box {
		const { box, spots } = this.field.homes[home]!;
		const yard = spots.filter((spot) => this.#taken.get(spot) === "yard");
		const last = Math.max(box.y0 - 12, ...yard.map(({ y }) => y));
		return { x0: box.x0 + 14, x1: box.x1 - 14, y0: Math.min(last + 36, box.y1 - 70), y1: box.y1 - 12 };
	}

	/** What there has to be room for now. */
	get needs(): Needs {
		const flocks: number[] = [];
		let [penned, front] = [0, 0];
		for (const { home, collie, sheep } of this.#flocks.values()) {
			while (flocks.length <= home) flocks.push(0);
			flocks[home] = sheep.length;
			penned += sheep.filter(({ move }) => move === "pen").length;
			front += [collie, ...sheep].filter(({ waits }) => waits).length;
		}
		return { flocks, penned, front };
	}

	#plan(needs: Needs): void {
		const had = roomy(needs);
		this.field = fieldFor(this.#view, had);
		this.#had = { ...had, penned: this.field.penned.length, front: this.field.front.length };
		// The ways they were on are the old field's.
		for (const body of this.#all)
			if (body.goal.kind === "goes") Object.assign(body, { goal: { kind: "there" }, leaves: false });
		this.#taken.clear();
		for (const flock of this.#flocks.values()) {
			flock.aim = undefined;
			for (const body of [flock.collie, ...flock.sheep]) body.spot = undefined;
		}
		for (const flock of this.#flocks.values()) this.#house(flock);
	}

	#list(): void {
		this.#all = [...[...this.#flocks.values()].flatMap(({ collie, sheep }) => [collie, ...sheep]), ...this.#leaving];
	}

	#put(body: Body, { x, y }: Spot): void {
		Object.assign(body, { x, y, vx: 0, vy: 0, yet: undefined });
		body.goal = { kind: body.spot === undefined ? "herd" : "there" };
		body.facing = this.#faces(body);
		body.does = this.#rests(body);
	}

	#send(body: Body, to: Spot, then: "there" | "herd" | "gone"): void {
		const way = wayTo(this.field, body, to);
		const long = way.reduce((sum, spot, at) => sum + distance(spot, way[at - 1] ?? body), 0);
		const { seconds, least, most } = PACES[body.kind];
		body.goal = { kind: "goes", way, pace: clamp(long / seconds, least, most), then };
	}

	/** Where the ones at work are being taken: on, once they are there or it takes too long. */
	#lead(flock: Flock, { sheep, middle, wide }: Herd, seconds: number): void {
		if (sheep.length === 0) return;
		flock.patience -= seconds;
		if (flock.aim !== undefined && flock.patience > 0 && distance(middle, flock.aim) > 26) return;
		const { x0, x1, y0, y1 } = flock.range;
		// Where the whole of it fits.
		const [across, deep] = [Math.min(wide + 14, (x1 - x0) / 2), Math.min(wide + 14, (y1 - y0) / 2)];
		const any = () => ({
			x: x0 + across + this.#random() * (x1 - x0 - across * 2),
			y: y0 + deep + this.#random() * (y1 - y0 - deep * 2),
		});
		// The farthest of a few: they go somewhere.
		flock.aim = [any(), any(), any()].reduce((a, b) => (distance(b, middle) > distance(a, middle) ? b : a));
		flock.patience = 14;
	}

	#live(body: Body, flock: Flock | undefined, herd: Herd | undefined, seconds: number): void {
		body.clock += seconds;
		const { goal } = body;
		if (goal.kind === "goes") this.#go(body, goal, seconds);
		else if (goal.kind === "herd" && flock !== undefined && herd !== undefined) {
			if (body.kind === "sheep") this.#herded(body, flock, herd, seconds);
			else this.#herds(body, flock, herd, seconds);
		} else {
			body.vx = 0;
			body.vy = 0;
		}
		const speed = Math.hypot(body.vx, body.vy);
		const walks = speed > 6;
		const turn = walks ? Math.atan2(body.vx, body.vy) : body.goal.kind === "there" ? this.#faces(body) : body.facing;
		let by = (turn - body.facing) % TURN;
		if (by > Math.PI) by -= TURN;
		if (by < -Math.PI) by += TURN;
		body.facing += by * Math.min(1, seconds * (walks ? 9 : 4));
		if (walks) body.stride += speed * seconds * (body.kind === "collie" ? 0.15 : 0.19);
		body.does = walks ? "walks" : this.#rests(body);
	}

	/** Where it looks while it is still: who waits, at whoever looks; the black one, away from its flock. */
	#faces({ move, seed, kind, x, flock }: Body): number {
		if (move === "front") return 0;
		if (move === "apart") {
			const home = this.#flocks.get(flock)?.home;
			const middle = home === undefined ? 0 : this.field.homes[home]!.collie.x;
			return x < middle ? -1.8 : 1.8;
		}
		return (seed - 0.5) * (kind === "collie" ? 1.4 : 5.2);
	}

	/** What it does while it is still. */
	#rests({ move, clock, seed }: Body): Animal["does"] {
		if (move === "sleeps" || move === "lies") return "lies";
		if (move === "sits") return "sits";
		if (move === "front") return "stands";
		if (move === "grazes" || move === "pen" || move === "herded")
			return Math.sin(clock * 0.45 + seed * 7) > -0.35 ? "grazes" : "stands";
		return "stands";
	}

	/** A step on its way. It leans aside for who is ahead, and always gets nearer. */
	#go(body: Body, goal: Extract<Goal, { kind: "goes" }>, seconds: number): void {
		const [to] = goal.way;
		const last = goal.way.length === 1;
		const [dx, dy] = [to!.x - body.x, to!.y - body.y];
		const away = Math.hypot(dx, dy);
		if (away < (last ? 2 : 10)) {
			goal.way.shift();
			if (!last) return;
			if (goal.then !== "herd") Object.assign(body, { x: to!.x, y: to!.y, vx: 0, vy: 0 });
			body.goal = { kind: goal.then === "herd" ? "herd" : "there" };
			return;
		}
		const [ux, uy] = [dx / away, dy / away];
		let lean = 0;
		if (!last || away > SIGHT + 10)
			for (const other of this.#all) {
				if (other === body) continue;
				const [ox, oy] = [other.x - body.x, other.y - body.y];
				// Most are far: said before anything is worked out.
				if (Math.abs(ox) >= SIGHT || Math.abs(oy) >= SIGHT) continue;
				const near = Math.hypot(ox, oy);
				if (near >= SIGHT || ox * ux + oy * uy < -6) continue;
				lean -= (Math.sign(oy * ux - ox * uy) || (body.seed > 0.5 ? 1 : -1)) * (1 - near / SIGHT);
			}
		lean = clamp(lean, -0.9, 0.9);
		const pace = (last ? Math.min(goal.pace, 14 + away * 2.2) : goal.pace) / Math.hypot(1, lean);
		const soon = Math.min(1, seconds * 7);
		body.vx += ((ux - uy * lean) * pace - body.vx) * soon;
		body.vy += ((uy + ux * lean) * pace - body.vy) * soon;
		this.#advance(body, seconds);
	}

	/** A sheep at work: on with the others, away from its collie, and in its home. */
	#herded(body: Body, { collie, sheep, range, aim }: Flock, { middle }: Herd, seconds: number): void {
		let [ax, ay, most] = [0, 0, 34];
		const pull = (to: Spot, force: number) => {
			const away = distance(body, to) || 1;
			ax += ((to.x - body.x) / away) * force;
			ay += ((to.y - body.y) / away) * force;
		};
		if (aim !== undefined) pull(aim, 34);
		if (distance(body, middle) > 24) pull(middle, 42);
		const near = distance(body, collie);
		const herded = collie.goal.kind === "herd";
		if (herded && near < 84) {
			pull(collie, -190 * (1 - near / 84));
			most += 34 * (1 - near / 84);
		}
		for (const other of sheep) {
			const apart = distance(body, other);
			if (other !== body && apart < 34) pull(other, -230 * (1 - apart / 34));
		}
		if (!inside(range, body))
			pull({ x: clamp(body.x, range.x0, range.x1), y: clamp(body.y, range.y0, range.y1) }, 140);
		// A bite now and then, with its collie far.
		if (Math.sin(this.time * 0.5 + body.seed * 20) > 0.72 && (!herded || near > 74)) this.#brake(body, seconds);
		else this.#push(body, ax * 1.6, ay * 1.6, 2.4, most, seconds);
		this.#advance(body, seconds);
		keepIn(body, range);
	}

	/** The collie behind the ones at work, from side to side, or after the one that strays. */
	#herds(body: Body, { range, aim }: Flock, { sheep, middle, wide, stray }: Herd, seconds: number): void {
		let [ax, ay] = [0, 0];
		const pull = (to: Spot, force: number) => {
			const away = distance(body, to) || 1;
			ax += ((to.x - body.x) / away) * force;
			ay += ((to.y - body.y) / away) * force;
		};
		const goal = aim ?? middle;
		const far = distance(goal, middle) || 1;
		const [dx, dy] = [(goal.x - middle.x) / far, (goal.y - middle.y) / far];
		let post: Spot;
		if (stray !== undefined && wide > 40 + 9 * sheep.length) {
			const out = distance(stray, middle) || 1;
			post = { x: stray.x + ((stray.x - middle.x) / out) * 40, y: stray.y + ((stray.y - middle.y) / out) * 40 };
		} else {
			const round = Math.max(26, wide);
			const swing = Math.sin(this.time * 1.25 + body.seed * 9) * (round + 26);
			post = { x: middle.x - dx * (round + 40) - dy * swing, y: middle.y - dy * (round + 40) + dx * swing };
		}
		post = { x: clamp(post.x, range.x0 - 6, range.x1 + 6), y: clamp(post.y, range.y0 - 4, range.y1 + 4) };
		const there = distance(body, post) < 9 || sheep.length === 0;
		pull(post, 300);
		for (const other of sheep) {
			const near = distance(body, other);
			if (near < 38) pull(other, -340 * (1 - near / 38));
		}
		if (there) this.#brake(body, seconds);
		else this.#push(body, ax * 2.2, ay * 2.2, 2.2, 92, seconds);
		this.#advance(body, seconds);
		keepIn(body, range);
	}

	#push(body: Body, ax: number, ay: number, drag: number, most: number, seconds: number): void {
		const slows = Math.exp(-seconds * drag);
		body.vx = (body.vx + ax * seconds) * slows;
		body.vy = (body.vy + ay * seconds) * slows;
		const speed = Math.hypot(body.vx, body.vy);
		if (speed <= most) return;
		body.vx *= most / speed;
		body.vy *= most / speed;
	}

	#brake(body: Body, seconds: number): void {
		const slows = Math.exp(-seconds * 9);
		body.vx *= slows;
		body.vy *= slows;
	}

	/** Moves it, never onto what is solid nor through the fence. */
	#advance(body: Body, seconds: number): void {
		const { pen, solid } = this.field;
		const from = { x: body.x, y: body.y };
		body.x += body.vx * seconds;
		body.y += body.vy * seconds;
		for (const each of solid) {
			const near = distance(each, body);
			if (near >= each.r) continue;
			body.x = each.x + ((body.x - each.x) / (near || 1)) * each.r;
			body.y = each.y + ((body.y - each.y) / (near || 1)) * each.r;
		}
		const was = inside(pen, from);
		if (was === inside(pen, body) || (was ? body.y : from.y) >= pen.y1) return;
		if (was === inside(pen, { x: from.x, y: body.y })) body.x = from.x;
		else body.y = from.y;
	}

	/** The one that is under `spot` or nearest to it, within `reach`; not who is leaving. */
	near({ x, y }: Spot, reach: number): Animal | undefined {
		let found: Animal | undefined;
		let least = reach;
		for (const each of this.#all) {
			// As it is seen: its middle some way up from its feet, and depth at half its length.
			const away = Math.hypot(each.x - x, (each.y - y) / 2 - 18);
			if (each.leaves || away >= least) continue;
			least = away;
			found = each;
		}
		return found;
	}
}

/**
 * Which of `ids` were made since the list was as `before`: not those behind its last one where it had more than it
 * showed. Those were there, and now it shows them.
 */
export function madeSince(
	before: { readonly ids: readonly string[]; readonly more: boolean },
	ids: readonly string[],
): ReadonlySet<string> {
	const had = new Set(before.ids);
	const last = ids.findLastIndex((id) => had.has(id));
	return new Set(ids.filter((id, at) => !had.has(id) && !(before.more && at > last)));
}

const grown = ({ x0, x1, y0, y1 }: Box, by: number): Box => ({ x0: x0 - by, x1: x1 + by, y0: y0 - by, y1: y1 + by });

function keepIn(body: Body, range: Box): void {
	const { x0, x1, y0, y1 } = grown(range, OVER);
	body.x = clamp(body.x, x0, x1);
	body.y = clamp(body.y, y0, y1);
}

/** Whether `body` is where it should, `to` or among the ones at work, or already on its way there. */
function isAt({ goal, spot, x, y }: Body, to: Spot, range: Box): boolean {
	const working = spot === undefined;
	if (goal.kind === "herd") return working && inside(grown(range, OVER + 1), { x, y });
	if (goal.kind === "goes")
		return working ? goal.then === "herd" && inside(range, goal.way.at(-1)!) : goal.way.at(-1) === to;
	return !working && x === to.x && y === to.y;
}

/** Where each of a flock belongs: its own place, or one among the ones at work. */
function posts({ collie, sheep, range }: Flock): readonly (readonly [Body, Spot])[] {
	const herd = gathered(range, sheep.filter(({ spot }) => spot === undefined).length);
	let next = 0;
	return [
		[collie, collie.spot ?? besides(range, herd)],
		...sheep.map((body) => [body, body.spot ?? herd[next++]!] as const),
	];
}

function herdOf({ sheep }: Flock): Herd {
	const herd = sheep.filter(({ goal }) => goal.kind === "herd");
	const middle = { x: 0, y: 0 };
	for (const { x, y } of herd) {
		middle.x += x / herd.length;
		middle.y += y / herd.length;
	}
	let [wide, stray]: [number, Body | undefined] = [0, undefined];
	for (const each of herd) {
		const out = distance(each, middle);
		if (out > wide) [wide, stray] = [out, each];
	}
	return { sheep: herd, middle, wide, stray };
}

/** Places for `count` sheep at work, close together in the middle of their ground. */
function gathered({ x0, x1, y0, y1 }: Box, count: number): readonly Spot[] {
	return Array.from({ length: count }, (_, at) => {
		const out = 21 * Math.sqrt(at);
		return {
			x: clamp((x0 + x1) / 2 + Math.cos(at * 2.4 + 0.6) * out * 1.15, x0, x1),
			y: clamp((y0 + y1) / 2 + Math.sin(at * 2.4 + 0.6) * out, y0, y1),
		};
	});
}

/** A place for the collie beside them. */
function besides({ x0, y0, y1 }: Box, herd: readonly Spot[]): Spot {
	const left = Math.min(...herd.map(({ x }) => x), Number.POSITIVE_INFINITY);
	return { x: Math.max(x0 - 6, Number.isFinite(left) ? left - 38 : x0), y: (y0 + y1) / 2 + 8 };
}

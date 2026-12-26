// The Lobby's animals, with seeded chance, on a phone, a laptop and a large screen: each gets to its place whatever the
// others do, the finished ones into the pen, and nobody is stuck, in the pond or through the fence.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COLLIES } from "../avatar.ts";
import { distance, inside, type View } from "../lobby-field.ts";
import { type CollieMove, sheepMove } from "../lobby-moves.ts";
import { type Animal, type FieldFlock, World } from "../lobby-world.ts";
import { SHEEP, type Sheep } from "../sheep.ts";
import { seeded } from "./lobby-seed.ts";

const VIEWS: Record<string, View> = {
	phone: { width: 390, height: 740, top: 0, bottom: 74 },
	laptop: { width: 584, height: 430, top: 0, bottom: 37 },
	desktop: { width: 1136, height: 860, top: 0, bottom: 74 },
};
const STEP = 1 / 30;
const AT_WORK: readonly Sheep[] = ["casco", "lentes", "soporte", "minera", "clasica"];

/** A flock by its sheep's drawings, its collie doing what they make it do unless it is said. */
function flock(at: number, looks: readonly Sheep[], rest: Partial<FieldFlock> = {}): FieldFlock {
	const sheep = looks.map((look, n) => ({ id: `s${at}-${n}`, look, move: sheepMove(look), out: false }));
	const move: CollieMove = sheep.some(({ move }) => move === "herded") ? "herds" : "sits";
	return { id: `c${at}`, look: COLLIES[at % 14]!, move, arrives: false, more: false, sheep, ...rest };
}
const run = (world: World, seconds: number, each?: () => void) => {
	for (let step = 0; step < seconds / STEP; step++) {
		world.step(STEP);
		each?.();
	}
};
/** Nobody is on what is solid, and the fence is crossed by its open side alone. */
function watch(world: World, name: string): () => void {
	const was = new Map(world.animals.map(({ id, x, y }) => [id, { x, y }]));
	return () => {
		const { pen, solid, pond, walk, width } = world.field;
		for (const { id, x, y, leaves } of world.animals) {
			const at = `${name}, ${id} at ${x}, ${y}`;
			assert.ok(Number.isFinite(x) && Number.isFinite(y), at);
			assert.ok(distance(pond, { x, y }) > pond.r, `in the pond: ${at}`);
			for (const each of solid) assert.ok(distance(each, { x, y }) >= each.r - 0.01, `on something: ${at}`);
			assert.ok(y <= walk.y1 + 1 && (leaves || (x > -60 && x < width + 60)), `out of the field: ${at}`);
			const before = was.get(id);
			if (before !== undefined && inside(pen, before) !== inside(pen, { x, y }))
				assert.ok(Math.max(before.y, y) >= pen.y1 - 0.01, `through the fence: ${at}`);
			was.set(id, { x, y });
		}
	};
}
const spots = (world: World) => new Map(world.animals.map(({ id, x, y }) => [id, `${x},${y}`]));
const find = (world: World, id: string): Animal => world.animals.find((each) => each.id === id)!;

for (const [name, view] of Object.entries(VIEWS))
	describe(`the Lobby's animals, ${name}`, () => {
		it("get to their places, all of them, whatever each one starts to do", () => {
			for (let seed = 1; seed <= 8; seed++) {
				const random = seeded(seed);
				const world = new World(view, { random });
				const all = (looks: () => Sheep) =>
					Array.from({ length: 14 }, (_, at) => flock(at, Array.from({ length: 10 }, looks)));
				world.set(all(() => AT_WORK[Math.floor(random() * AT_WORK.length)]!));
				run(world, 15, watch(world, name));
				// Twice, so the second time some leave the pen and the front.
				for (const turn of [1, 2]) {
					world.set(all(() => SHEEP[Math.floor(random() * SHEEP.length)]!));
					run(world, 32, watch(world, `${name}, seed ${seed}, turn ${turn}`));
					const places = new Set<string>();
					for (const { id, kind, look, x, y, does } of world.animals) {
						const at = `${name}, seed ${seed}, turn ${turn}: ${id} (${look}) at ${x}, ${y}`;
						if (kind === "collie") continue;
						const move = sheepMove(look as Sheep);
						if (move === "herded") {
							const home = world.field.homes[Number(id.slice(1).split("-")[0])]!;
							assert.ok(inside(home.box, { x, y }), `out of its home: ${at}`);
							continue;
						}
						assert.notEqual(does, "walks", `still on its way: ${at}`);
						assert.ok(!places.has(`${x},${y}`), `on another one: ${at}`);
						places.add(`${x},${y}`);
						assert.equal(inside(world.field.pen, { x, y }), move === "pen", at);
						if (move === "front")
							assert.ok(
								world.field.front.some((each) => each.x === x && each.y === y),
								at,
							);
						if (move === "lies") assert.equal(does, "lies", at);
					}
				}
			}
		});

		it("are never stuck at work: each goes on through its home", () => {
			for (let seed = 1; seed <= 4; seed++) {
				const world = new World(view, { random: seeded(seed) });
				world.set(
					Array.from({ length: 14 }, (_, at) =>
						flock(
							at,
							Array.from({ length: 10 }, () => "casco"),
						),
					),
				);
				const check = watch(world, name);
				for (let turn = 0; turn < 4; turn++) {
					const least = new Map(world.animals.map(({ id, x, y }) => [id, { x0: x, x1: x, y0: y, y1: y }]));
					run(world, 40, () => {
						check();
						for (const { id, x, y } of world.animals) {
							const box = least.get(id)!;
							Object.assign(box, {
								x0: Math.min(box.x0, x),
								x1: Math.max(box.x1, x),
								y0: Math.min(box.y0, y),
								y1: Math.max(box.y1, y),
							});
						}
					});
					for (const [id, { x0, x1, y0, y1 }] of least)
						assert.ok(
							Math.hypot(x1 - x0, y1 - y0) > 25,
							`${name}, seed ${seed}: ${id} went ${x1 - x0}, ${y1 - y0}`,
						);
				}
			}
		});
	});

describe("the Lobby's animals", () => {
	const view = VIEWS.laptop!;
	const mixed = (): FieldFlock[] => [
		flock(0, ["casco", "lentes", "pastando", "dormida", "campana"]),
		flock(1, ["esquilada", "esquilada", "negra", "clasica"]),
		flock(2, ["pastando", "pastando"], { move: "sleeps" }),
		flock(3, [], { move: "front" }),
	];

	it("are at their places when the field opens, and those with nothing to do stay there", () => {
		const world = new World(view, { random: seeded(3) });
		world.set(mixed());
		const before = spots(world);
		assert.equal(world.animals.length, 15);
		for (const { id, does } of world.animals) assert.notEqual(does, "walks", id);
		run(world, 20);
		for (const [id, at] of spots(world)) {
			const { look, kind } = find(world, id);
			const works = kind === "sheep" ? sheepMove(look as Sheep) === "herded" : ["c0", "c1"].includes(id);
			assert.equal(at !== before.get(id), works, id);
		}
		const [, , sleeper, waits] = ["c0", "c1", "c2", "c3"].map((id) => find(world, id));
		assert.equal(sleeper!.does, "lies");
		assert.ok(distance(sleeper!, world.field.props.find(({ id }) => id === "doghouse")!) < 70);
		assert.ok(waits!.waits && world.field.front.some(({ x, y }) => x === waits!.x && y === waits!.y));
	});

	it("stand apart once they failed: neither the quiet ones nor the ones at work come near", () => {
		for (const [name, size] of Object.entries(VIEWS))
			for (let seed = 1; seed <= 4; seed++) {
				const world = new World(size, { random: seeded(seed) });
				const flocks = (more: readonly Sheep[]) => [
					flock(0, ["negra", "pastando", "pastando", "dormida", "casco", "lentes", "casco"]),
					flock(1, ["pastando", "negra", ...more]),
					flock(2, ["casco", "casco", "negra", "negra"]),
					flock(3, ["campana"]),
				];
				const check = () => {
					for (const black of world.animals.filter(({ look }) => look === "negra"))
						for (const other of world.animals)
							if (
								other.flock === black.flock &&
								other.look !== "negra" &&
								!["esquilada", "campana"].includes(other.look)
							)
								assert.ok(
									distance(black, other) > 45,
									`${name}: ${other.id} at ${distance(black, other)} of ${black.id}`,
								);
				};
				world.set(flocks([]));
				run(world, 40, check);
				// They are there already when another two come to rest.
				world.set(flocks(["dormida", "pastando"]));
				run(world, 25);
				run(world, 20, check);
			}
	});

	it("walk to what they start to do, alone: nobody else moves for it", () => {
		const world = new World(view, { random: seeded(5) });
		world.set(mixed());
		run(world, 5);
		const before = spots(world);
		const from = find(world, "s2-0");
		const start = { x: from.x, y: from.y };
		// One that grazed waits now.
		const next = mixed();
		next[2] = flock(2, ["campana", "pastando"], { move: "sleeps" });
		world.set(next);
		assert.deepEqual({ x: find(world, "s2-0").x, y: find(world, "s2-0").y }, start, "it doesn't jump");
		let [last, walked] = [start, 0];
		run(world, 25, () => {
			const { x, y } = find(world, "s2-0");
			assert.ok(distance(last, { x, y }) < 6, "it walks");
			walked += distance(last, { x, y });
			last = { x, y };
		});
		assert.ok(walked > 40);
		assert.ok(find(world, "s2-0").waits && world.field.front.some(({ x, y }) => x === last.x && y === last.y));
		for (const id of ["s2-1", "s0-2", "s0-3", "s0-4", "s1-0", "s1-1", "s1-2", "c2", "c3"])
			assert.equal(spots(world).get(id), before.get(id), id);
	});

	it("get there though the field is made anew on their way, larger, with its pond elsewhere", () => {
		for (const [name, size] of Object.entries(VIEWS))
			for (let seed = 1; seed <= 10; seed++) {
				const random = seeded(seed);
				const world = new World(size, { random });
				const some = (count: number, looks: () => Sheep) =>
					Array.from({ length: count }, (_, at) =>
						flock(at, Array.from({ length: 6 }, looks), { arrives: at > 3 }),
					);
				world.set(some(4, () => "casco"));
				run(world, 3);
				world.set(some(4, () => SHEEP[Math.floor(random() * SHEEP.length)]!));
				run(world, 1 + random() * 3);
				const was = world.field;
				const all = some(11, () => SHEEP[Math.floor(random() * SHEEP.length)]!);
				world.set(all);
				assert.notEqual(world.field, was);
				run(world, 34);
				for (const { id, look, kind, does, x, y } of world.animals) {
					const move = kind === "sheep" ? sheepMove(look as Sheep) : "herded";
					const at = `${name}, seed ${seed}: ${id} (${look}) at ${x}, ${y}`;
					if (move !== "herded") assert.notEqual(does, "walks", at);
					else assert.ok(inside(world.field.homes[Number(id.slice(1).split("-")[0])]!.box, { x, y }), at);
				}
			}
	});

	it("go on moving without their collie while it waits for whoever looks", () => {
		const world = new World(view, { random: seeded(2) });
		world.set([flock(0, ["casco", "casco", "casco"], { move: "front" })]);
		const before = spots(world);
		run(world, 20, watch(world, "alone"));
		for (const id of ["s0-0", "s0-1", "s0-2"]) assert.notEqual(spots(world).get(id), before.get(id), id);
		assert.equal(spots(world).get("c0"), before.get("c0"));
	});

	it("come in from a side when they are new, and leave by one when they are archived", () => {
		const world = new World(view, { random: seeded(4) });
		world.set(mixed());
		run(world, 2);
		const next = mixed();
		// One new, at the top of the list; one gone; and a collie made just now with its first sheep.
		next[0] = {
			...next[0]!,
			sheep: [{ id: "new", look: "pastando", move: "grazes", out: false }, ...next[0]!.sheep],
		};
		next[1] = { ...next[1]!, sheep: next[1]!.sheep.slice(1) };
		next.push(flock(4, ["casco"], { arrives: true }));
		const leaving = spots(world).get("s1-0");
		world.set(next);
		for (const id of ["new", "c4", "s4-0"]) {
			const { x } = find(world, id);
			assert.ok(x < 0 || x > view.width, `${id} comes from ${x}`);
		}
		assert.equal(spots(world).get("s1-0"), leaving);
		assert.ok(find(world, "s1-0").leaves);
		assert.equal(world.near(find(world, "s1-0"), 60)?.id === "s1-0", false, "who leaves can't be chosen");
		run(world, 30, watch(world, "coming and going"));
		assert.equal(
			world.animals.some(({ id }) => id === "s1-0"),
			false,
		);
		for (const id of ["new", "c4", "s4-0"]) assert.ok(inside(world.field.walk, find(world, id)), id);
		// A whole flock.
		world.set(next.slice(0, 1));
		run(world, 30);
		assert.deepEqual(
			world.animals.map(({ flock }) => flock).filter((id) => id !== "c0"),
			[],
		);
	});

	it("were there already when the list only gets more of them, or a crowd lets them be seen", () => {
		const world = new World(view, { random: seeded(6) });
		const some = flock(0, ["pastando", "dormida"], { more: true });
		world.set([some]);
		const older = { id: "older", look: "pastando", move: "grazes", out: false } as const;
		world.set([{ ...some, more: false, sheep: [...some.sheep, older] }]);
		assert.equal(find(world, "older").does === "walks", false);
		assert.ok(inside(world.field.walk, find(world, "older")));
		// Nor are those that come once a slow list is in.
		world.set([some, flock(1, [], { more: true })]);
		world.set([some, flock(1, ["pastando", "dormida"])]);
		for (const id of ["s1-0", "s1-1"]) assert.ok(inside(world.field.homes[1]!.box, find(world, id)), id);
		// Left out at once, and back at once.
		world.set([{ ...some, more: false, sheep: [...some.sheep, { ...older, out: true }] }]);
		assert.equal(find(world, "older"), undefined);
		world.set([{ ...some, more: false, sheep: [...some.sheep, older] }]);
		assert.ok(inside(world.field.walk, find(world, "older")));
	});

	it("walk over to another collie, and turn back when they are restored", () => {
		const world = new World(view, { random: seeded(8) });
		world.set([flock(0, ["pastando"]), flock(1, ["pastando"])]);
		const moved = world.animals.find(({ id }) => id === "s0-0")!;
		const from = { x: moved.x, y: moved.y };
		const over = flock(1, ["pastando"]);
		world.set([flock(0, []), { ...over, sheep: [{ ...over.sheep[0]!, id: "s0-0" }, ...over.sheep] }]);
		assert.deepEqual({ x: find(world, "s0-0").x, y: find(world, "s0-0").y }, from);
		run(world, 25);
		assert.ok(inside(world.field.homes[1]!.box, find(world, "s0-0")));
		world.set([flock(0, []), over]);
		run(world, 1);
		assert.ok(find(world, "s0-0").leaves);
		world.set([flock(0, ["pastando"]), over]);
		run(world, 25);
		assert.ok(inside(world.field.homes[0]!.box, find(world, "s0-0")) && !find(world, "s0-0").leaves);
	});

	it("never walk under reduced motion: each appears at its place, and who leaves is gone", () => {
		const world = new World(view, { still: true, random: seeded(9) });
		world.set(mixed());
		assert.equal(world.animals.length, 15);
		const next = mixed();
		next[2] = flock(2, ["esquilada"], { move: "sits" });
		next.push(flock(4, ["casco", "campana"], { arrives: true }));
		const before = spots(world);
		world.set(next);
		for (const { id, does } of world.animals) assert.notEqual(does, "walks", id);
		assert.ok(inside(world.field.pen, find(world, "s2-0")));
		assert.equal(find(world, "s2-1"), undefined);
		assert.ok(find(world, "s4-1").waits);
		for (const id of ["s0-2", "s0-3", "s0-4", "s1-0", "s1-2", "c3"])
			assert.equal(spots(world).get(id), before.get(id), id);
		// Told the same, the same.
		const again = spots(world);
		world.set(next);
		assert.deepEqual(spots(world), again);
	});

	it("are at their places in a window of another size, at once", () => {
		const world = new World(view, { random: seeded(1) });
		world.set(mixed());
		run(world, 10);
		for (const size of [VIEWS.phone!, VIEWS.desktop!, view]) {
			world.resize(size);
			for (const { id, does, x, y } of world.animals) {
				assert.notEqual(does, "walks", id);
				assert.ok(inside(world.field.pen, { x, y }) || inside(world.field.walk, { x, y }), id);
			}
			run(world, 3, watch(world, "resized"));
		}
	});

	it("is found under the finger, the nearest one", () => {
		const world = new World(view, { random: seeded(1) });
		world.set(mixed());
		const one = find(world, "s1-2");
		// Where its middle is seen: over its feet, and depth at half its length.
		assert.equal(world.near({ x: one.x + 3, y: one.y - 36 }, 30)?.id, "s1-2");
		assert.equal(world.near({ x: world.field.pond.x, y: world.field.pond.y }, 20), undefined);
	});
});

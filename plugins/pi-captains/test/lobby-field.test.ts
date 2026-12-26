// The Lobby's field, for views from a small phone to a large screen and flocks from none to many: everything fits, and
// every way goes round what nobody steps on.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	distance,
	type Field,
	fieldFor,
	hasRoom,
	inside,
	NARROWEST,
	type Needs,
	type Spot,
	scaleFor,
	type View,
	viewAt,
	wayTo,
} from "../lobby-field.ts";
import { seeded } from "./lobby-seed.ts";

const VIEWS: Record<string, View> = {
	"small phone": { width: 320, height: 470, top: 0, bottom: 74 },
	"phone, larger drawing": { width: 293, height: 560, top: 0, bottom: 56 },
	phone: { width: 390, height: 740, top: 0, bottom: 74 },
	tablet: { width: 410, height: 580, top: 0, bottom: 37 },
	laptop: { width: 584, height: 430, top: 0, bottom: 37 },
	desktop: { width: 1136, height: 860, top: 0, bottom: 74 },
	wide: { width: 1300, height: 500, top: 0, bottom: 37 },
	narrowest: { width: NARROWEST, height: 300, top: 0, bottom: 74 },
};
const NEEDS: Record<string, Needs> = {
	none: { flocks: [], penned: 0, front: 0 },
	one: { flocks: [1], penned: 0, front: 1 },
	usual: { flocks: [5, 3, 8, 0, 4, 6], penned: 6, front: 3 },
	many: { flocks: Array.from({ length: 14 }, () => 10), penned: 30, front: 12 },
	uneven: { flocks: [40, 0, 1], penned: 80, front: 25 },
};
const each = (check: (field: Field, needs: Needs, view: View, name: string) => void) => {
	for (const [size, view] of Object.entries(VIEWS))
		for (const [flocks, needs] of Object.entries(NEEDS))
			check(fieldFor(view, needs), needs, view, `${size}, ${flocks}`);
};
function closest(spots: readonly Spot[]): number {
	let least = Number.POSITIVE_INFINITY;
	for (const [at, one] of spots.entries())
		for (let other = at + 1; other < spots.length; other++) least = Math.min(least, distance(one, spots[other]!));
	return least;
}

describe("the Lobby's field", () => {
	it("fills the view, and is deeper only where they don't fit", () => {
		each((field, _needs, view, name) => {
			assert.equal(field.width, view.width, name);
			assert.ok(field.depth >= view.height * 2 - 0.01, `${name}: ${field.depth}`);
		});
		const usual = fieldFor(VIEWS.phone!, { flocks: [5, 5, 5, 5, 5, 5], penned: 0, front: 0 });
		assert.ok(usual.depth <= VIEWS.phone!.height * 2 + 0.01, `6 flocks of 5 fit a phone: ${usual.depth}`);
	});

	it("has a place for each, where they walk, on nothing solid and on nobody else's", () => {
		each((field, needs, _view, name) => {
			assert.equal(field.homes.length, needs.flocks.length, name);
			assert.ok(field.penned.length >= needs.penned && field.front.length >= needs.front, name);
			assert.ok(field.beds.length >= needs.flocks.length, `${name}: ${field.beds.length} beds`);
			for (const [at, home] of field.homes.entries())
				assert.ok(home.spots.length > needs.flocks[at]!, `${name}: ${home.spots.length} for ${needs.flocks[at]}`);
			const out = [...field.beds, ...field.front, ...field.homes.flatMap(({ collie, spots }) => [collie, ...spots])];
			for (const spot of out) {
				const { x0, x1, y0, y1 } = field.walk;
				const at = `${name}: ${spot.x}, ${spot.y}`;
				assert.ok(spot.x >= x0 && spot.x <= x1 && spot.y >= y0 && spot.y <= y1, at);
				assert.ok(
					field.solid.every((solid) => distance(solid, spot) > solid.r),
					at,
				);
				assert.ok(!inside(field.pen, spot), at);
			}
			assert.ok(closest(out) > 27, `${name}: ${closest(out)}`);
			for (const spot of field.penned) assert.ok(inside(field.pen, spot), `${name}: ${spot.x}, ${spot.y}`);
			if (field.penned.length > 1) assert.ok(closest(field.penned) > 27, name);
		});
	});

	it("goes round the pond, the trees, the doghouse and the fence, from anywhere to anywhere", () => {
		each((field, _needs, _view, name) => {
			const random = seeded(7);
			const { walk, pen, solid } = field;
			const any = (): Spot => {
				for (;;) {
					const spot = {
						x: walk.x0 + random() * (walk.x1 - walk.x0),
						y: walk.y0 + random() * (walk.y1 - walk.y0),
					};
					// In the pen where a sheep may be; out of it, on no solid thing and off the fence.
					const penned = inside(pen, spot);
					if (penned || (solid.every((s) => distance(s, spot) > s.r) && !inside(grown(pen, 6), spot)))
						return penned ? field.penned[Math.floor(random() * field.penned.length)]! : spot;
				}
			};
			for (let turn = 0; turn < 300; turn++) {
				const [from, to] = [any(), any()];
				const way = [from, ...wayTo(field, from, to)];
				assert.deepEqual(way.at(-1), to);
				for (let at = 1; at < way.length; at++) {
					const [a, b] = [way[at - 1]!, way[at]!];
					for (let part = 0; part <= 1; part += 0.02) {
						const here = { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
						const where = `${name}: ${JSON.stringify({ from, to, here, way })}`;
						for (const s of solid) assert.ok(distance(s, here) > s.r - 0.6, where);
						// The fence is crossed by its open side alone.
						const next = { x: a.x + (b.x - a.x) * (part + 0.02), y: a.y + (b.y - a.y) * (part + 0.02) };
						if (part < 0.98 && inside(pen, here) !== inside(pen, next))
							assert.ok(Math.max(here.y, next.y) >= pen.y1, where);
					}
				}
			}
		});
	});

	it("is drawn in whole pixels of the screen, as large as they fit and never too small to tell them apart", () => {
		const few: Needs = { flocks: [4, 3], penned: 1, front: 1 };
		const page = (width: number, height: number): View => ({ width, height, top: 0, bottom: 70 });
		for (const [width, height] of [
			[320, 520],
			[390, 792],
			[820, 1100],
			[1136, 860],
			[2256, 1300],
		] as const)
			for (const ratio of [1, 1.25, 1.5, 2, 2.625, 3])
				for (const needs of Object.values(NEEDS)) {
					const scale = scaleFor(page(width, height), ratio, needs);
					const name = `${width} by ${height}, ${ratio} to one, ${needs.flocks.length} flocks: ${scale}`;
					assert.ok(Math.abs(scale * ratio - Math.round(scale * ratio)) < 1e-9, name);
					assert.ok(scale >= 0.8 && scale <= 4, name);
					assert.ok(viewAt(page(width, height), scale).width >= NARROWEST, name);
				}
		assert.equal(scaleFor(page(1136, 860), 2, few), 2);
		assert.equal(scaleFor(page(390, 792), 3, few), 4 / 3);
		// 14 collies of 10 sheep, whole in a window: smaller. On a phone they don't fit: it is scrolled.
		const many = scaleFor(page(1136, 860), 2, NEEDS.many!);
		assert.equal(many, 1);
		assert.equal(fieldFor(viewAt(page(1136, 860), many), NEEDS.many!).depth, 1720);
		assert.ok(fieldFor(viewAt(page(390, 792), 1), NEEDS.many!).depth > 1584);
	});

	it("stays as it is while there is room, so nobody moves for a newcomer", () => {
		const had = { flocks: [4, 8], penned: 6, front: 6 };
		assert.ok(hasRoom(had, { flocks: [4, 7], penned: 0, front: 6 }));
		assert.ok(hasRoom(had, { flocks: [2], penned: 6, front: 1 }));
		assert.ok(!hasRoom(had, { flocks: [5, 1], penned: 0, front: 0 }));
		assert.ok(!hasRoom(had, { flocks: [1, 1, 1], penned: 0, front: 0 }));
		assert.ok(!hasRoom(had, { flocks: [], penned: 7, front: 0 }));
		assert.ok(!hasRoom(had, { flocks: [], penned: 0, front: 7 }));
	});
});

const grown = (box: { x0: number; x1: number; y0: number; y1: number }, by: number) => ({
	x0: box.x0 - by,
	x1: box.x1 + by,
	y0: box.y0 - by,
	y1: box.y1 + by,
});

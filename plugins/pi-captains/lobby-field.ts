// The Lobby's field: where the pen, the doghouse, the pond and each flock's home are, for a view of a size and so many
// sheep, and the ways between them. Plain geometry. `x` is in the drawing's pixels; `y`, the depth, in twice as many:
// the ground is seen from 30° up, so what is deep looks half as long.

export type Spot = { readonly x: number; readonly y: number };
export type Box = { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number };
export type Round = Spot & { readonly r: number };
export type PropName = "tree" | "pine" | "doghouse" | "fence" | "fenceSide" | "stone" | "hay" | "flowers";
export type Prop = Spot & { readonly id: PropName };

/** The view, in the drawing's pixels; `top` and `bottom`: how much of it the page's own parts cover. */
export type View = {
	readonly width: number;
	readonly height: number;
	readonly top: number;
	readonly bottom: number;
};

/** The least width there is a field for: the doghouse, the pen and a way between them. */
export const NARROWEST = 290;

/** What the field must have room for. */
export type Needs = {
	/** How many sheep each flock has, by its home's number. */
	readonly flocks: readonly number[];
	readonly penned: number;
	readonly front: number;
};

/** Where a flock lives: its collie's place, and those of its quiet sheep, the nearest to it first. */
export type Home = { readonly box: Box; readonly collie: Spot; readonly spots: readonly Spot[] };

export type Field = {
	readonly width: number;
	readonly depth: number;
	/** Where they walk. */
	readonly walk: Box;
	/** Open at the bottom. */
	readonly pen: Box;
	readonly penned: readonly Spot[];
	/** Where collies sleep, the nearest to the doghouse first. */
	readonly beds: readonly Spot[];
	/** Where those that wait stand, the nearest row first. */
	readonly front: readonly Spot[];
	readonly homes: readonly Home[];
	readonly pond: Round;
	/** What nobody steps on, the pond too. */
	readonly solid: readonly Round[];
	readonly props: readonly Prop[];
	/** The turns of the path of earth, from the doghouse to the pen. */
	readonly path: readonly Spot[];
};

export const distance = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));
export const inside = ({ x0, x1, y0, y1 }: Box, { x, y }: Spot): boolean => x > x0 && x < x1 && y > y0 && y < y1;

/** From the view's sides to where they walk: trees stand there. */
const EDGE = 24;
/** Between two that stand side by side, and one behind the other. */
const COLUMN = 46;
export const ROW = 38;
/** A panel of the fence. */
const PANEL = 64;
/** The least a home is wide, and deep. */
const HOME_WIDE = 150;
const HOME_DEEP = 130;
/** How much more ground than its sheep fill a home has: the ones at work move there. */
const ROOM = 2.3;
/** Between two that wait: each with its mark. */
const FRONT = 52;
/** The trees between the doghouse and the pen: how far along, and how deep they stand. */
const ONE_TREE = [["pine", 0.5, 138]] as const;
const TREES = [
	["tree", 0.42, 156],
	["pine", 0.72, 140],
] as const;
/** Where flowers grow, as parts of the middle of the field. */
const FLOWERS = [
	[0.16, 0.08],
	[0.6, 0.02],
	[0.86, 0.34],
	[0.04, 0.62],
	[0.5, 0.55],
	[0.74, 0.86],
	[0.3, 0.97],
] as const;

const range = (count: number): readonly number[] => Array.from({ length: Math.max(0, count) }, (_, at) => at);

/** The rows and columns a pen of so many panels has room for. */
const pennedIn = (across: number, deep: number) => ({
	columns: Math.floor((across * PANEL - 56) / 40) + 1,
	rows: Math.floor((deep * PANEL - 54) / 34) + 1,
});

/** The pen for `count`, in the far corner: as wide as looks right, or as it may be, and then as deep as it takes. */
function penFor(width: number, sky: number, count: number) {
	const most = clamp(Math.floor((width * 0.55) / PANEL), 2, 4);
	let across = clamp(Math.round((width * 0.34) / PANEL), 2, most);
	let deep = 2;
	for (;;) {
		const { columns, rows } = pennedIn(across, deep);
		if (columns * rows >= count) break;
		if (across < most) across++;
		else deep++;
	}
	const x1 = width - 10;
	const pen = { x0: x1 - across * PANEL, x1, y0: sky + 40, y1: sky + 40 + deep * PANEL };
	const { columns, rows } = pennedIn(across, deep);
	const penned = range(rows).flatMap((row) =>
		range(columns).map((column) => ({
			x: pen.x0 + 28 + column * 40 + (row % 2) * 8,
			y: pen.y0 + 44 + row * 34,
		})),
	);
	const props: readonly Prop[] = [
		{ id: "hay", x: pen.x0 - 22, y: pen.y0 + 30 },
		{ id: "hay", x: pen.x0 - 26, y: pen.y0 + 62 },
		...range(across).map((at) => ({ id: "fence", x: pen.x0 + PANEL / 2 + at * PANEL, y: pen.y0 }) as const),
		...range(deep).flatMap((at) =>
			[pen.x0, pen.x1].map((x) => ({ id: "fenceSide", x, y: pen.y0 + PANEL / 2 + at * PANEL }) as const),
		),
	];
	return { pen, penned, props };
}

/** The far side of the field: the pen, the doghouse with beds for `flocks` collies, and trees where there is room. */
function yardFor(width: number, sky: number, count: number, flocks: number) {
	const { pen, penned, props } = penFor(width, sky, count);
	const doghouse = { x: EDGE + 32, y: sky + 136 };
	const gap = pen.x0 - doghouse.x - 80;
	const trees = (gap > 260 ? TREES : gap > 90 ? ONE_TREE : []).map(
		([id, part, y]) => ({ id, x: doghouse.x + 40 + gap * part, y: sky + y }) as const,
	);
	const solid: readonly Round[] = [
		{ x: doghouse.x, y: doghouse.y - 12, r: 36 },
		...trees.map(({ x, y }) => ({ x, y, r: 16 })),
	];
	// Beside the pen as far as it reaches, with the way to it free; below that, all across.
	const gate = pen.y1 + 60;
	const beds = range(flocks + 4)
		.flatMap((row) =>
			range(Math.floor((width - EDGE * 2) / COLUMN)).map((column) => ({
				x: EDGE + 18 + (column + (row % 2) * 0.5) * COLUMN,
				y: doghouse.y + 40 + row * 36,
			})),
		)
		.filter((bed) => bed.x < (bed.y < gate ? pen.x0 - 40 : width - EDGE - 10))
		.filter((bed) => solid.every((each) => distance(each, bed) > each.r + 14))
		.sort((a, b) => distance(a, doghouse) - distance(b, doghouse))
		.slice(0, Math.max(flocks, 1));
	return {
		...{ pen, penned, beds, doghouse, solid },
		props: [{ id: "doghouse", ...doghouse }, ...trees, ...props] as readonly Prop[],
		/** How far down it comes. */
		end: Math.max(gate + 10, ...beds.map(({ y }) => y + 44)),
	};
}

/** How deep a home `wide` across is for so many sheep. */
const homeDeep = (sheep: number, wide: number) => Math.max(HOME_DEEP, ((sheep + 2) * COLUMN * ROW * ROOM) / wide);

/**
 * The cells of the middle of the field, in rows, the nearest to the front first: the pond's, and one for each flock. As
 * many to a row as makes them look nearly twice as wide as they are deep, as a flock spreads; where they don't fit in
 * `deep`, as many as need the least depth.
 */
function cellsFor(flocks: readonly number[], wide: number, deep: number) {
	const cells = flocks.length + 1;
	const plans = range(clamp(Math.floor(wide / HOME_WIDE), 1, cells)).map((at) => {
		const columns = at + 1;
		const width = wide / columns;
		const rows = range(Math.ceil(cells / columns)).map((row) =>
			Math.max(
				...range(columns).map((column) => {
					const cell = row * columns + column;
					return cell === 0 ? HOME_DEEP : homeDeep(flocks[cell - 1] ?? 0, width);
				}),
			),
		);
		const total = rows.reduce((sum, each) => sum + each, 0);
		const looks = Math.max(total, deep) / rows.length / 2;
		const cost = total > deep ? 10 + total / deep : Math.abs(Math.log(width / looks / 1.8));
		return { columns, width, rows, total, cost };
	});
	const { columns, width, rows, total } = plans.reduce((a, b) => (b.cost < a.cost ? b : a));
	const more = Math.max(0, deep - total) / rows.length;
	return { columns, width, rows: rows.map((each) => each + more) };
}

function homeIn(box: Box): Home {
	const middle = (box.x0 + box.x1) / 2;
	const collie = { x: middle, y: box.y0 + 16 };
	const columns = Math.max(1, Math.floor((box.x1 - box.x0 - 12) / COLUMN));
	const spots = range(Math.max(1, Math.floor((box.y1 - box.y0 - 10) / ROW)))
		.flatMap((row) =>
			// Every other row half a place aside, so nobody hides who is behind; and none quite in line.
			range(columns + 1).map((column) => ({
				x: middle + (column - columns / 2 + (row % 2) * 0.5) * COLUMN + ((row * 5 + column * 7) % 9) - 4,
				y: collie.y + row * ROW + ((row * 7 + column * 5) % 11) - (row === 0 ? 0 : 5),
			})),
		)
		.filter((spot) => spot.x > box.x0 + 8 && spot.x < box.x1 - 8 && distance(spot, collie) > 36)
		.sort((a, b) => distance(a, collie) - distance(b, collie));
	return { box, collie, spots };
}

/** The field for `view`: as deep as the view shows, or more where so many don't fit. */
export function fieldFor({ width, height, top, bottom }: View, needs: Needs): Field {
	const [x0, x1, sky] = [EDGE, width - EDGE, top * 2];
	const yard = yardFor(width, sky, needs.penned, needs.flocks.length);
	const { pen, doghouse } = yard;
	const perRow = Math.max(1, Math.floor((x1 - x0) / FRONT));
	const frontRows = Math.max(1, Math.ceil(needs.front / perRow));
	const lower = frontRows * ROW + 26 + bottom * 2;
	const cells = cellsFor(needs.flocks, x1 - x0, height * 2 - yard.end - lower);
	const end = yard.end + cells.rows.reduce((sum, each) => sum + each, 0);
	const depth = end + lower;

	const props = [...yard.props];
	let below = end;
	const boxes = cells.rows.flatMap((deep, row) => {
		const [y0, y1] = [below - deep, below];
		below = y0;
		// Trees on the field's sides, between one row and the next.
		if (row > 0) props.push(row % 2 ? { id: "pine", x: 0, y: y1 } : { id: "tree", x: width, y: y1 });
		return range(cells.columns).map((column): Box => {
			const left = x0 + column * cells.width;
			return { x0: left + 6, x1: left + cells.width - 6, y0: y0 + 14, y1: y1 - 4 };
		});
	});
	const [wet, ...dry] = boxes as [Box, ...Box[]];
	const pond = {
		x: (wet.x0 + wet.x1) / 2,
		y: (wet.y0 + wet.y1) / 2,
		r: clamp(Math.min(wet.x1 - wet.x0, wet.y1 - wet.y0) / 2 - 26, 24, 58),
	};
	props.push({ id: "stone", x: pond.x + pond.r * 0.94, y: pond.y + 30 });
	for (const [across, down] of FLOWERS) {
		const spot = { x: x0 + (x1 - x0) * across, y: yard.end + (end - yard.end) * down };
		if (distance(spot, pond) > pond.r + 20) props.push({ id: "flowers", ...spot });
	}
	const gate = (pen.x0 + pen.x1) / 2;
	const along = (part: number) => doghouse.x + (gate - doghouse.x) * part;
	return {
		...{ width, depth, pen, penned: yard.penned, beds: yard.beds, pond, props },
		walk: { x0, x1, y0: sky + 60, y1: depth - bottom * 2 - 4 },
		homes: dry.slice(0, needs.flocks.length).map(homeIn),
		front: range(frontRows).flatMap((row) =>
			range(perRow).map((column) => ({
				x: width / 2 + (column - (perRow - 1) / 2) * FRONT,
				y: depth - bottom * 2 - 10 - row * ROW,
			})),
		),
		solid: [...yard.solid, { ...pond, r: pond.r + 8 }],
		path: [
			{ x: doghouse.x, y: doghouse.y + 16 },
			{ x: along(0.3), y: yard.end - 4 },
			{ x: along(0.7), y: yard.end + 14 },
			{ x: gate, y: yard.end - 10 },
			{ x: gate, y: pen.y1 - 30 },
		],
	};
}

/** `needs` and a few more of each, so the next ones that come move nobody. */
export function roomy({ flocks, penned, front }: Needs): Needs {
	const more = (count: number) => Math.ceil((count + 1) / 4) * 4;
	return { flocks: flocks.map(more), penned: more(penned), front: front + 1 };
}

/** What a page of `size`, in its pixels, shows of the field with each of the drawing's as large as `scale` of them. */
export const viewAt = ({ width, height, top, bottom }: View, scale: number): View => ({
	width: Math.max(NARROWEST, Math.ceil(width / scale)),
	height: Math.ceil(height / scale),
	top: Math.ceil(top / scale),
	bottom: Math.ceil(bottom / scale),
});

/**
 * How many of the page's pixels one of the drawing takes, always whole ones of the screen, which has `ratio` to each: as
 * large as looks right in a page of this `size`, and less where so many don't fit; about one at least, where a helmet
 * and glasses are still told apart. What doesn't fit then is reached by scrolling.
 */
export function scaleFor(size: View, ratio: number, needs: Needs): number {
	const least = Math.max(1, Math.ceil(ratio * 0.8));
	const most = Math.round(Math.sqrt((size.width * size.height) / 215_000) * ratio);
	for (let each = most; each > least; each--) {
		const scale = each / ratio;
		const view = viewAt(size, scale);
		if (size.width / scale >= NARROWEST && fieldFor(view, roomy(needs)).depth <= view.height * 2 + 1) return scale;
	}
	return least / ratio;
}

/** Whether `field`, made for `had`, has room for `needs` too: then nobody has to move for it. */
export const hasRoom = (had: Needs, needs: Needs): boolean =>
	needs.penned <= had.penned &&
	needs.front <= had.front &&
	needs.flocks.length <= had.flocks.length &&
	needs.flocks.every((count, home) => count <= had.flocks[home]!);

/** How near a way passes to what is solid. */
const BESIDE = 14;

/** How far `at` is from the straight way from `from` to `to`, and how much of it is behind there. */
function fromLine(from: Spot, to: Spot, at: Spot): { readonly away: number; readonly part: number } {
	const [dx, dy] = [to.x - from.x, to.y - from.y];
	const long = dx * dx + dy * dy;
	const part = long === 0 ? 0 : clamp(((at.x - from.x) * dx + (at.y - from.y) * dy) / long, 0, 1);
	return { away: distance(at, { x: from.x + dx * part, y: from.y + dy * part }), part };
}

/** The turns between two places out of the pen, that no solid thing and no fence is in the way. */
function turns(field: Field, from: Spot, to: Spot, deep = 0): readonly Spot[] {
	if (deep > 6) return [];
	const { pen, walk } = field;
	// The pen stands in the field's corner: there is one way round it.
	const corner = { x: pen.x0 - 22, y: pen.y1 + 22 };
	const [left, below] = from.x < to.x ? [from, to] : [to, from];
	if (left.x < pen.x0 && left.y < pen.y1 && below.x > pen.x0) {
		const part = (pen.x0 - left.x) / (below.x - left.x);
		if (left.y + (below.y - left.y) * part < pen.y1 + BESIDE)
			return [...turns(field, from, corner, deep + 1), corner, ...turns(field, corner, to, deep + 1)];
	}
	let first: { readonly each: Round; readonly part: number } | undefined;
	for (const each of field.solid) {
		const { away, part } = fromLine(from, to, each);
		// One that starts or ends right beside it only has to go out, or in.
		const room = Math.min(each.r + BESIDE, distance(from, each) - 0.5, distance(to, each) - 0.5);
		if (away < room && (first === undefined || part < first.part)) first = { each, part };
	}
	if (first === undefined) return [];
	const { each } = first;
	const long = distance(from, to) || 1;
	const across = { x: -(to.y - from.y) / long, y: (to.x - from.x) / long };
	const side = Math.sign((from.x - each.x) * across.x + (from.y - each.y) * across.y) || 1;
	const [near, far] = [side, -side].map((sign) => ({
		x: each.x + across.x * sign * (each.r + BESIDE + 6),
		y: each.y + across.y * sign * (each.r + BESIDE + 6),
	})) as [Spot, Spot];
	const fits = ({ x }: Spot) => x > walk.x0 - 8 && x < walk.x1 + 8;
	const turn = fits(near) || !fits(far) ? near : far;
	return [...turns(field, from, turn, deep + 1), turn, ...turns(field, turn, to, deep + 1)];
}

/** The way from one place to another, by its turns and to its end: into the pen and out of it by its open side. */
export function wayTo(field: Field, from: Spot, to: Spot): Spot[] {
	const { pen } = field;
	const [out, into] = [inside(pen, from), inside(pen, to)];
	if (out && into) return [to];
	const gate = ({ x }: Spot) => ({ x: clamp(x, pen.x0 + 24, pen.x1 - 24), y: pen.y1 + 26 });
	const start = out ? gate(from) : from;
	const end = into ? gate(to) : to;
	return [...(out ? [start] : []), ...turns(field, start, end), ...(into ? [end] : []), to];
}

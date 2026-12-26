// The Lobby's field on a canvas: pixel art from three sheets (`lobby/`), one pixel of the drawing as large as the page
// makes it. It only draws what it is given (`lobby-world.ts`), whenever it is told to.

import type { CollieName } from "./avatar.ts";
import type { Field, PropName, Spot } from "./lobby-field.ts";
import type { Animal, World } from "./lobby-world.ts";
import type { Sheep } from "./sheep.ts";

/** Each in its sheet by its place in this order, four to a row; the sheets have more sheep than Collies uses. */
const COLLIE_CELLS: readonly CollieName[] = [
	"clasico",
	"contento",
	"auris",
	"lentes",
	"gorra",
	"boina",
	"mate",
	"mago",
	"astro",
	"capucha",
	"chef",
	"corona",
	"fachero",
	"navidad",
];
const SHEEP_CELLS: readonly (Sheep | "rosa" | "flor" | "bufanda" | "luces")[] = [
	"clasica",
	"pastando",
	"negra",
	"rosa",
	"dormida",
	"esquilada",
	"campana",
	"flor",
	"casco",
	"minera",
	"lentes",
	"soporte",
	"bufanda",
	"luces",
];
/** Where an animal's frames start in its sheet; for the tests, that each has some. */
export const cellOf = ({ kind, look }: Pick<Animal, "kind" | "look">): number =>
	(kind === "collie" ? COLLIE_CELLS : (SHEEP_CELLS as readonly string[])).indexOf(look as CollieName);

/** A frame is so large, and its animal's feet stand so far down in it. */
const FRAME = 64;
const FEET = 54;
/** The columns of a frame: four of a walk, one standing, two sitting or grazing, one lying. */
const STANDS = 4;
const RESTS = 5;
const LIES = 7;

/** Each thing's piece of its sheet, and the point of it that is on the ground. */
const PIECES = {
	tree: [0, 0, 69, 81, 34, 77],
	pine: [70, 0, 58, 72, 29, 68],
	doghouse: [129, 0, 64, 77, 32, 64],
	fence: [194, 0, 70, 18, 35, 16],
	fenceSide: [265, 0, 6, 50, 3, 32],
	stone: [272, 0, 24, 16, 10, 11],
	hay: [297, 0, 22, 26, 11, 23],
	flowers: [320, 0, 19, 11, 10, 8],
} as const satisfies Record<PropName, readonly number[]>;

const INK = "#08070f";
const LIGHT = "#fff";
/** What waits for whoever looks: the only red of the field. */
const RED = "#e5263c";
/** What the night does to every colour, and the lamps in it. */
const NIGHT = "#6a62c8";
const LAMP = "rgb(255 196 104 / 26%)";

export type Sheets = Readonly<Record<"collies" | "sheep" | "things", HTMLImageElement>>;
type Picture = HTMLImageElement | HTMLCanvasElement;
type Paint = CanvasRenderingContext2D;

export type Look = {
	readonly night: boolean;
	/** Who is chosen, a sheep, or a collie and its flock with it. */
	readonly chosen: string | undefined;
	/** The rows to draw: those in view. */
	readonly from: number;
	readonly to: number;
};

function canvasOf(width: number, height: number): readonly [HTMLCanvasElement, Paint] {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return [canvas, canvas.getContext("2d")!];
}

/** `picture` by night. */
function byNight(picture: Picture): HTMLCanvasElement {
	const [canvas, paint] = canvasOf(picture.width, picture.height);
	paint.drawImage(picture, 0, 0);
	paint.globalCompositeOperation = "multiply";
	paint.fillStyle = NIGHT;
	paint.fillRect(0, 0, canvas.width, canvas.height);
	paint.globalCompositeOperation = "destination-in";
	paint.drawImage(picture, 0, 0);
	return canvas;
}

/** A filled ellipse of whole pixels, row by row. */
function ellipse(x: number, y: number, wide: number, high: number, row: (x: number, y: number, long: number) => void) {
	for (let at = -high; at <= high; at++) {
		const half = Math.round(wide * Math.sqrt(1 - (at / (high + 0.5)) ** 2));
		row(x - half, y + at, 2 * half + 1);
	}
}

/** The same numbers every time: a field doesn't change its grass. */
function chance(seed: number): () => number {
	let at = seed;
	return () => {
		at = (at * 16807) % 2147483647;
		return at / 2147483647;
	};
}

export class Drawing {
	readonly #paint: Paint;
	readonly #day: Sheets;
	#night: Record<keyof Sheets, HTMLCanvasElement> | undefined;
	#field: Field | undefined;
	#ground: HTMLCanvasElement | undefined;
	#groundByNight: HTMLCanvasElement | undefined;
	readonly #shadows = new Map<number, HTMLCanvasElement>();

	constructor(canvas: HTMLCanvasElement, sheets: Sheets) {
		// No part of the page shows through it.
		this.#paint = canvas.getContext("2d", { alpha: false })!;
		this.#day = sheets;
	}

	draw(world: World, look: Look): void {
		const { field, time } = world;
		const { night, chosen, from, to } = look;
		if (field !== this.#field) this.#lay(field);
		const paint = this.#paint;
		if (night) {
			this.#night ??= {
				collies: byNight(this.#day.collies),
				sheep: byNight(this.#day.sheep),
				things: byNight(this.#day.things),
			};
			this.#groundByNight ??= byNight(this.#ground!);
		}
		const sheets = night ? this.#night! : this.#day;
		const { width } = field;
		const rows = to - from;
		paint.drawImage(night ? this.#groundByNight! : this.#ground!, 0, from, width, rows, 0, from, width, rows);

		// A frame is taller than it is deep: who stands below the view may still show in it.
		const shown = ({ y }: Spot) => y / 2 > from - 14 && y / 2 < to + 84;
		const animals = world.animals.filter(shown);
		if (night) {
			paint.fillStyle = LAMP;
			const [house] = field.props;
			for (const [wide, high] of [
				[62, 21],
				[40, 14],
			] as const)
				this.#fill(house!.x, house!.y / 2 + 18, wide, high);
			// As by day, on a ground of light.
			for (const { waits, x, y } of animals)
				if (waits) for (const wide of [34, 24]) this.#fill(x, y / 2, wide, wide / 3);
		}
		this.#water(field.pond, time, night);
		for (const each of animals) {
			const is = chosen !== undefined && (each.id === chosen || each.flock === chosen);
			this.#shadow(each, is, night);
		}
		for (const each of [...field.props.filter(shown), ...animals].sort((a, b) => a.y - b.y)) {
			if ("kind" in each) this.#animal(each, each.waits ? this.#day : sheets);
			else {
				const [x, y, wide, high, left, up] = PIECES[each.id];
				const [atX, atY] = [Math.round(each.x) - left, Math.round(each.y / 2) - up];
				paint.drawImage(sheets.things, x, y, wide, high, atX, atY, wide, high);
				if (night && each.id === "doghouse") this.#window(Math.round(each.x), Math.round(each.y / 2));
			}
		}
		if (night) this.#fireflies(width, from, to, time);
		for (const each of animals) if (each.waits) this.#mark(each, time);
	}

	/** The ground of `field`, drawn once: grass, the path, the pond and its shore. */
	#lay(field: Field): void {
		this.#field = field;
		this.#groundByNight = undefined;
		const [width, height] = [field.width, Math.ceil(field.depth / 2)];
		const { canvas } = this.#paint;
		canvas.width = width;
		canvas.height = height;
		this.#paint.imageSmoothingEnabled = false;
		const [ground, paint] = canvasOf(width, height);
		this.#ground = ground;
		const image = paint.createImageData(width, height);
		const pixels = new Uint32Array(image.data.buffer);
		const next = chance(7);
		const { pond, path } = field;

		// Patches of grass: a chance at the corners of large squares, smooth between them.
		const SQUARE = 34;
		const across = Math.ceil(width / SQUARE) + 2;
		const corners = Float32Array.from({ length: across * (Math.ceil(height / SQUARE) + 2) }, next);
		const smooth = (part: number) => part * part * (3 - 2 * part);
		const columns = Float32Array.from({ length: width }, (_, x) => smooth((x % SQUARE) / SQUARE));
		const pathRows = [
			Math.min(...path.map(({ y }) => y)) / 2 - 20,
			Math.max(...path.map(({ y }) => y)) / 2 + 20,
		] as const;
		for (let row = 0; row < height; row++) {
			const y = row * 2;
			const down = smooth((row % SQUARE) / SQUARE);
			const first = Math.floor(row / SQUARE) * across;
			const nearPath = row > pathRows[0] && row < pathRows[1];
			const nearPond = Math.abs(y - pond.y) < pond.r + 20;
			for (let x = 0; x < width; x++) {
				const corner = first + Math.floor(x / SQUARE);
				const right = columns[x]!;
				const above = corners[corner]! * (1 - right) + corners[corner + 1]! * right;
				const below = corners[corner + across]! * (1 - right) + corners[corner + across + 1]! * right;
				const patch = above * (1 - down) + below * down;
				const grain = next();
				let color =
					patch < 0.28 + grain * 0.16 ? GRASS.dark : patch > 0.58 + grain * 0.16 ? GRASS.light : GRASS.plain;
				if (nearPath && fromPath(path, x, y) < 15 + (patch - 0.5) * 16 + (grain - 0.5) * 9)
					color = grain < 0.16 ? EARTH.dark : EARTH.plain;
				if (nearPond) {
					const out = Math.hypot(x - pond.x, y - pond.y) + (patch - 0.5) * 12;
					if (out < pond.r + 5) color = EARTH.plain;
					if (out < pond.r) color = out > pond.r - 5 || grain < 0.05 ? WATER.dark : WATER.plain;
				}
				pixels[row * width + x] = color;
			}
		}
		paint.putImageData(image, 0, 0);
		for (let tuft = 0; tuft < (width * height) / 900; tuft++) {
			const [x, y] = [Math.floor(next() * width), Math.floor(next() * height)];
			paint.fillStyle = next() < 0.7 ? "#4fb57f" : "#b5f0cd";
			if (Math.hypot(x - pond.x, y * 2 - pond.y) < pond.r + 16) continue;
			paint.fillRect(x, y, 1, 2);
			paint.fillRect(x + 2, y - 1, 1, 3);
			paint.fillRect(x + 4, y, 1, 2);
		}
	}

	#fill(x: number, y: number, wide: number, high: number): void {
		ellipse(Math.round(x), Math.round(y), wide, Math.round(high), (left, top, long) =>
			this.#paint.fillRect(left, top, long, 1),
		);
	}

	#water({ x, y, r }: Field["pond"], time: number, night: boolean): void {
		this.#paint.fillStyle = night ? "#8f8cf0" : "#d9efff";
		for (let at = 0; at < 6; at++) {
			const long = 5 + Math.sin(time * 0.5 + at * 1.7) * 4;
			if (long <= 2) continue;
			const [left, top] = [x + Math.sin(at * 2.6) * r * 0.55 - long / 2, y / 2 + Math.cos(at * 4.1) * r * 0.28];
			this.#paint.fillRect(Math.round(left), Math.round(top), Math.round(long), 1);
		}
	}

	/** Its shadow, from a drawing of each size kept: drawn pixel by pixel, those of a crowd are most of a frame's work. */
	#shadow({ x, y, facing }: Animal, chosen: boolean, night: boolean): void {
		const side = Math.abs(Math.sin(facing));
		const [atX, atY] = [Math.round(x), Math.round(y / 2)];
		if (chosen) {
			this.#paint.fillStyle = INK;
			this.#fill(atX, atY, 18 + Math.round(side * 6), 9);
			this.#paint.fillStyle = LIGHT;
			this.#fill(atX, atY, 17 + Math.round(side * 6), 8);
		}
		const wide = 13 + Math.round(side * 7);
		// Its edge is of every other pixel, always the same ones of the ground.
		const odd = (atX + atY) & 1;
		const key = wide * 4 + odd * 2 + (night ? 1 : 0);
		let shadow = this.#shadows.get(key);
		if (shadow === undefined) {
			const [canvas, paint] = canvasOf(48, 13);
			paint.fillStyle = night ? "#1d2f57" : "#3f9f6e";
			ellipse(24, 6, wide, 5, (left, top, long) => {
				for (let at = left; at < left + long; at++)
					if (((at + top + odd) & 1) === 1 || Math.abs(top - 6) < 4) paint.fillRect(at, top, 1, 1);
			});
			shadow = canvas;
			this.#shadows.set(key, shadow);
		}
		this.#paint.drawImage(shadow, atX - 24, atY - 6);
	}

	#animal(animal: Animal, sheets: Record<"collies" | "sheep", Picture>): void {
		const { kind, x, y, facing, does, stride, clock } = animal;
		const paint = this.#paint;
		const cell = cellOf(animal);
		const angle = Math.atan2(Math.sin(facing), Math.cos(facing));
		// From the front to the back in five; the left ones are the right ones in a mirror.
		const row = Math.round(Math.abs(angle) / (Math.PI / 4));
		const other = Math.floor(clock * (kind === "collie" ? 4 : 1.6)) % 2;
		const column =
			does === "walks"
				? Math.floor(((stride / (Math.PI * 2)) % 1) * 4)
				: does === "lies"
					? LIES
					: does === "stands"
						? STANDS
						: RESTS + other;
		const [atX, atY] = [Math.round(x), Math.round(y / 2)];
		const from = [(cell % 4) * 512 + column * FRAME, Math.floor(cell / 4) * 320 + row * FRAME] as const;
		const sheet = kind === "collie" ? sheets.collies : sheets.sheep;
		if (angle < 0) paint.setTransform(-1, 0, 0, 1, atX, atY - FEET);
		else paint.setTransform(1, 0, 0, 1, atX, atY - FEET);
		paint.drawImage(sheet, ...from, FRAME, FRAME, -FRAME / 2, 0, FRAME, FRAME);
		paint.setTransform(1, 0, 0, 1, 0, 0);
		if (does === "lies") {
			const up = (clock * 0.5) % 1;
			this.#zed(Math.round(x + 12 + up * 5), Math.round(y / 2 - 34 - up * 9), up < 0.5 ? 4 : 5);
		}
	}

	#zed(x: number, y: number, size: number): void {
		const paint = this.#paint;
		paint.fillStyle = INK;
		paint.fillRect(x - 1, y - 1, size + 2, size + 2);
		paint.fillStyle = LIGHT;
		paint.fillRect(x, y, size, 1);
		paint.fillRect(x, y + size - 1, size, 1);
		for (let at = 0; at < size; at++) paint.fillRect(x + size - 1 - at, y + at, 1, 1);
	}

	/** Over who waits, and over all the rest: red in white in black, so it stands out from any ground. */
	#mark({ x, y, kind, clock }: Animal, time: number): void {
		const paint = this.#paint;
		const up = time === 0 ? 0 : Math.round(Math.abs(Math.sin(clock * 3)) * 3);
		const [left, top] = [Math.round(x) - 6, Math.round(y / 2) - (kind === "collie" ? 66 : 58) - up];
		for (const [color, by] of [
			[INK, 0],
			[LIGHT, 1],
			[RED, 2],
		] as const) {
			paint.fillStyle = color;
			paint.fillRect(left + by, top + by + 1, 13 - by * 2, 15 - by * 2);
			paint.fillRect(left + by + 1, top + by, 11 - by * 2, 17 - by * 2);
		}
		paint.fillStyle = LIGHT;
		paint.fillRect(left + 5, top + 4, 3, 5);
		paint.fillRect(left + 5, top + 11, 3, 2);
	}

	/** The doghouse's door, lit. */
	#window(x: number, y: number): void {
		this.#paint.fillStyle = "#ffc83d";
		this.#paint.fillRect(x - 10, y - 1, 21, 13);
		this.#paint.fillRect(x - 9, y - 4, 19, 3);
		this.#paint.fillRect(x - 6, y - 6, 13, 2);
	}

	#fireflies(width: number, from: number, to: number, time: number): void {
		this.#paint.fillStyle = "#ffe08a";
		for (let at = 0; at < 26; at++) {
			if (Math.sin(time * 1.7 + at * 2.3) < 0) continue;
			const x = (at * 97.3 + Math.sin(time * 0.4 + at) * 16 + width) % width;
			const y = from + ((at * 53.7 + Math.cos(time * 0.5 + at) * 10 + 20) % (to - from));
			this.#paint.fillRect(Math.round(x), Math.round(y), 1, 1);
		}
	}
}

/** How far a pixel of the ground is from the path. */
function fromPath(path: readonly Spot[], x: number, y: number): number {
	let least = Number.POSITIVE_INFINITY;
	for (let at = 1; at < path.length; at++) {
		const [a, b] = [path[at - 1]!, path[at]!];
		const [dx, dy] = [b.x - a.x, b.y - a.y];
		const part = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
		least = Math.min(least, Math.hypot(x - a.x - dx * part, y - a.y - dy * part));
	}
	return least;
}

/** A colour as a pixel of an image holds it: its bytes in the order every machine that shows this page has them. */
const pixel = (color: string): number => {
	const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
	return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
};
const GRASS = { dark: pixel("#6ccb96"), plain: pixel("#7ed9a6"), light: pixel("#92e3b5") };
const EARTH = { plain: pixel("#e8dcae"), dark: pixel("#d9ca94") };
const WATER = { plain: pixel("#8ccbff"), dark: pixel("#6fb4f5") };

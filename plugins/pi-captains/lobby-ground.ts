// The ground of the Lobby's field, drawn once for each field: grass, the path of earth, the pond and its shore.

import type { Field, Spot } from "./lobby-field.ts";

export function canvasOf(width: number, height: number): readonly [HTMLCanvasElement, CanvasRenderingContext2D] {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return [canvas, canvas.getContext("2d")!];
}

/** The same numbers every time: a field doesn't change its grass. */
function chance(seed: number): () => number {
	let at = seed;
	return () => {
		at = (at * 16807) % 2147483647;
		return at / 2147483647;
	};
}

const GRAINS = 5003;

/** The ground of `field`, a pixel for each of the drawing's: the same for the same field. */
export function groundOf(field: Field): HTMLCanvasElement {
	const [width, height] = [field.width, Math.ceil(field.depth / 2)];
	const [ground, paint] = canvasOf(width, height);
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
	// And a grain for each pixel: from a few thousand, each row from another one on.
	const grains = Float32Array.from({ length: GRAINS }, next);
	for (let row = 0; row < height; row++) {
		const y = row * 2;
		const start = Math.floor(next() * GRAINS);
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
			const grain = grains[(start + x) % GRAINS]!;
			let color = patch < 0.28 + grain * 0.16 ? GRASS.dark : patch > 0.58 + grain * 0.16 ? GRASS.light : GRASS.plain;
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
	return ground;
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

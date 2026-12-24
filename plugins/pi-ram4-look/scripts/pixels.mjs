// Writes the look's pixel textures, RAM4's "trama": squares of 4 px, fewer and fewer. They are masks (black or nothing),
// so the theme gives them their color. Run after changing one: node scripts/pixels.mjs
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const SQUARE = 4;
let seed = 4;
const random = () => {
	seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
	return seed / 2 ** 32;
};
const chunk = (type, data) => {
	const body = Buffer.concat([Buffer.from(type), data]);
	const out = Buffer.alloc(8 + body.length);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), 4 + body.length);
	return out;
};
/** `columns` × `rows` squares, each there with the chance `chance(x, y)` says, as a PNG of one bit a pixel. */
const write = (name, columns, rows, chance) => {
	const lines = [];
	for (let y = 0; y < rows; y++) {
		const line = Buffer.alloc(1 + (columns * SQUARE) / 8);
		for (let x = 0; x < columns; x++) if (random() < chance(x, y)) line[1 + (x >> 1)] |= x % 2 === 0 ? 0xf0 : 0x0f;
		for (let copy = 0; copy < SQUARE; copy++) lines.push(line);
	}
	const head = Buffer.alloc(13);
	head.writeUInt32BE(columns * SQUARE, 0);
	head.writeUInt32BE(rows * SQUARE, 4);
	head.set([1, 3, 0, 0, 0], 8);
	const file = Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", head),
		chunk("PLTE", Buffer.alloc(6)),
		chunk("tRNS", Buffer.from([0, 255])),
		chunk("IDAT", deflateSync(Buffer.concat(lines), { level: 9 })),
		chunk("IEND", Buffer.alloc(0)),
	]);
	writeFileSync(new URL(`../assets/${name}`, import.meta.url), file);
	console.log(name, file.length);
};

/** The ground: full at its foot, in hills that meet at the sides, so it repeats. */
const GROUND = { columns: 256, rows: 56 };
write("ground.png", GROUND.columns, GROUND.rows, (x, y) => {
	const turn = (x / GROUND.columns) * 2 * Math.PI;
	const hill = 0.5 + 0.26 * Math.sin(turn * 2 + 1) + 0.16 * Math.sin(turn * 5) + 0.08 * Math.sin(turn * 9 + 2);
	return Math.max(0, y / (GROUND.rows - 4) - 0.55 * (1 - hill)) ** 1.9 * 1.25;
});
/** The curtain what appears comes from behind of: a third there, a third falling apart, a third gone. */
const CURTAIN = { columns: 452, rows: 57 };
write("curtain.png", CURTAIN.columns, CURTAIN.rows, (x) => 2 - (x / CURTAIN.columns) * 3);

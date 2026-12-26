// A stand-in for PokéAPI: its shape, with 151 creatures, 18 kinds and attacks that are nobody's.
import { deflateSync } from "node:zlib";
import { dicer } from "../engine.ts";

const ROOT = "https://pokeapi.co/api/v2/";
/** What PokéAPI calls a creature: in its addresses, and so in the names of what is kept. */
export const CREATURE = "pokemon";
const PICTURES = "https://raw.githubusercontent.com/PokeAPI/sprites/";
const link = (what: string, name: string) => ({ name, url: `${ROOT}${what}/${name}/` });
const inBoth = (es: string | undefined, en: string) => [
	...(es === undefined ? [] : [{ name: es, language: link("language", "es") }]),
	{ name: en, language: link("language", "en") },
];
/** What it is told to be, over the years: of the last, only that it isn't used; and in screens' lines. */
const told = (es: string | undefined, en: string) =>
	[en, en, "Not used."].flatMap((text, at) => [
		{ flavor_text: text.replace(" ", at === 0 ? "\n" : "\f"), language: link("language", "en") },
		...(es === undefined ? [] : [{ flavor_text: at === 2 ? "Sin uso." : es, language: link("language", "es") }]),
	]);
const KINDS = 18;
const EACH = 12;
const kindOf = (at: number) => `k${((at - 1) % KINDS) + 1}`;

function answerOf(path: string): unknown {
	const [what, id = ""] = path.split("/");
	const at = Number(id.replace(/\D/g, ""));
	if (what === "type") {
		const to = (step: number) => [link("type", kindOf(at + step))];
		return {
			...{ name: `k${at}`, names: inBoth(at === 2 ? undefined : `Clase ${at}`, `Kind ${at}`) },
			damage_relations: { double_damage_to: to(1), half_damage_to: to(2), no_damage_to: at === 1 ? to(3) : [] },
			moves: Array.from({ length: EACH }, (_each, n) => link("move", `hit-${(at - 1) * EACH + n + 1}`)),
		};
	}
	if (what === "move") {
		// One of every four does no damage, and one is too much for this game.
		const power = at % 4 === 0 ? null : at % 11 === 0 ? 250 : 40 + (at % 9) * 10;
		return {
			...{
				name: id,
				names: inBoth(`Golpe ${at}`, `Hit ${at}`),
				power,
				accuracy: at % 5 === 0 ? null : 70 + (at % 7) * 5,
			},
			...{
				priority: at % 13 === 0 ? 1 : 0,
				damage_class: link("move-damage-class", at % 2 ? "physical" : "special"),
			},
			flavor_text_entries: told(`Pega el gol\u00ad\npe ${at}.`, `Lands hit ${at}.`),
			...{ type: link("type", kindOf(Math.ceil(at / EACH))), meta: at % 17 === 0 ? { drain: 50 } : null },
		};
	}
	if (what === "ability")
		return {
			...{ name: id, names: inBoth(`Don ${at}`, `Gift ${at}`) },
			// Some, in one language only.
			flavor_text_entries: told(at % 2 ? undefined : `Lo que hace el don ${at}.`, `What gift ${at} does.`),
		};
	if (what === `${CREATURE}-species`) return { name: id, names: inBoth(`Criatura ${at}`, `Creature ${at}`) };
	const random = dicer(at);
	const stat = (name: string) => ({ base_stat: 35 + Math.floor(random() * 80), stat: link("stat", name) });
	const place = at === 13 ? "https://elsewhere.example/" : PICTURES;
	return {
		...{ name: `creature-${at}`, abilities: [{ is_hidden: false, ability: link("ability", `gift-${at % 9}`) }] },
		types: [kindOf(at), ...(at % 2 ? [kindOf(at + 5)] : [])].map((name) => ({ type: link("type", name) })),
		stats: ["hp", "attack", "defense", "special-attack", "special-defense", "speed"].map(stat),
		moves: Array.from({ length: KINDS * EACH }, (_each, n) => n + 1)
			.filter((n) => (n + at) % 3 !== 0)
			.map((n) => ({ move: link("move", `hit-${n}`) })),
		sprites: { front_default: `${place}${at}.png`, back_default: `${place}back/${at}.png` },
	};
}

/** A PNG of 48 by 48: a round thing with two eyes, of a color by its number. */
function picture(at: number): Buffer {
	const size = 48;
	const [red, green, blue] = [(at * 53) % 200, (at * 97) % 200, (at * 151) % 200];
	const rows = Buffer.alloc(size * (1 + size * 4));
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const far = Math.hypot(x - 24, y - 26);
			if (far > 20) continue;
			const eye = Math.hypot(Math.abs(x - 24) - 7, y - 22) < 3;
			const edge = far > 18;
			rows.set(
				eye ? [255, 255, 255, 255] : edge ? [20, 20, 40, 255] : [55 + red, 55 + green, 55 + blue, 255],
				y * (1 + size * 4) + 1 + x * 4,
			);
		}
	const crcOf = (bytes: Buffer) => {
		let crc = ~0;
		for (const byte of bytes) {
			crc ^= byte;
			for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
		return ~crc >>> 0;
	};
	const part = (name: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(name), data]);
		const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
		length.writeUInt32BE(data.length);
		crc.writeUInt32BE(crcOf(body));
		return Buffer.concat([length, body, crc]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(size, 0);
	head.writeUInt32BE(size, 4);
	head.set([8, 6], 8);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		...[part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))],
	]);
}

/** Answers `fetch` for PokéAPI and its pictures; this machine's own goes on; anybody else is refused. */
export function api() {
	const real = globalThis.fetch;
	const asked: string[] = [];
	let [isDown, now, most] = [false, 0, 0];
	globalThis.fetch = async (input, init) => {
		const url = input instanceof Request ? input.url : String(input);
		if (/^(127\.0\.0\.1|localhost)$/.test(new URL(url).hostname)) return real(input, init);
		asked.push(url);
		most = Math.max(most, ++now);
		await new Promise((done) => setTimeout(done, 1));
		now--;
		if (isDown) throw new TypeError("fetch failed");
		if (url.startsWith(ROOT)) return Response.json(answerOf(url.slice(ROOT.length)));
		if (url.startsWith(PICTURES)) return new Response(new Uint8Array(picture(Number(/(\d+)\.png$/.exec(url)![1]))));
		throw new Error(`nobody answers for ${url}`);
	};
	return {
		asked,
		most: () => most,
		down: (is: boolean) => {
			isDown = is;
		},
		stop: () => {
			globalThis.fetch = real;
		},
	};
}

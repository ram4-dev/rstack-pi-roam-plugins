// The creatures that come with the plugin: ours, and enough to play with no setting and no internet.
import { type Chart, type Creature, dicer, type Move, type Stats, type Words } from "./engine.ts";

/** Each does more on the next one, and less on the one before: a ring. */
const RING = ["wool", "glitch", "code", "cloud"] as const;
export const OWN_TYPES: Readonly<Record<string, Words>> = {
	wool: { es: "Lana", en: "Wool" },
	glitch: { es: "Falla", en: "Glitch" },
	code: { es: "Código", en: "Code" },
	cloud: { es: "Nube", en: "Cloud" },
};
export const OWN_CHART: Chart = Object.fromEntries(
	RING.map((type, at) => [type, { [RING[(at + 1) % 4]!]: 2, [RING[(at + 3) % 4]!]: 0.5 }]),
);

const move = (es: string, en: string, type: string, power: number, accuracy = 100, more: Partial<Move> = {}): Move => ({
	...{ name: { es, en }, type, power, accuracy, special: type === "cloud" || type === "code", priority: 0, drain: 0 },
	...more,
});
const one = (
	id: string,
	es: string,
	en: string,
	type: string,
	[hp, atk, def, spa, spd, spe]: readonly [number, number, number, number, number, number],
	moves: Move[],
): Creature => ({
	...{
		id: `own-${id}`,
		name: { es, en },
		types: [type],
		stats: { hp, atk, def, spa, spd, spe } satisfies Stats,
		moves,
	},
	...{ ability: { es: "", en: "" }, art: `own:${id}` },
});

export const OWN: readonly Creature[] = [
	one(
		"sheep",
		"Ovillo",
		"Woolly",
		"wool",
		[95, 80, 95, 60, 85, 55],
		[
			move("Topetazo", "Wool Bonk", "wool", 75),
			move("Avalancha de lana", "Wool Slide", "wool", 100, 75),
			move("Siesta en la nube", "Cloud Nap", "cloud", 55, 100, { drain: 50 }),
			move("Balido certero", "Sharp Bleat", "code", 65, 95),
		],
	),
	one(
		"bug",
		"Bichito",
		"Glitchy",
		"glitch",
		[70, 95, 65, 70, 65, 105],
		[
			move("Mordisco suelto", "Loose Bite", "glitch", 75),
			move("Pánico total", "Total Panic", "glitch", 110, 70),
			move("Carrera", "Race Condition", "wool", 45, 100, { priority: 1 }),
			move("Desborde", "Overflow", "cloud", 70, 95),
		],
	),
	one(
		"robot",
		"Pibot",
		"Pibot",
		"code",
		[80, 70, 85, 95, 80, 70],
		[
			move("Compilar", "Compile", "code", 75),
			move("Despliegue de viernes", "Friday Deploy", "code", 110, 70),
			move("Parche rápido", "Quick Patch", "glitch", 45, 100, { priority: 1 }),
			move("Tirón de cable", "Cable Yank", "wool", 65, 95),
		],
	),
	one(
		"cloud",
		"Nubarrón",
		"Nimbus",
		"cloud",
		[85, 60, 75, 95, 95, 75],
		[
			move("Chaparrón", "Downpour", "cloud", 75),
			move("Apagón regional", "Region Outage", "cloud", 110, 70),
			move("Sorber tokens", "Token Sip", "glitch", 55, 100, { drain: 50 }),
			move("Rayo de datos", "Data Bolt", "code", 70, 95),
		],
	),
];

/** Two of them, by `seed`. */
export function ownTeam(seed: number): Creature[] {
	const random = dicer(seed);
	const first = Math.floor(random() * OWN.length);
	const second = (first + 1 + Math.floor(random() * (OWN.length - 1))) % OWN.length;
	return [OWN[first]!, OWN[second]!];
}

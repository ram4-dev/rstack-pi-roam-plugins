// 151 made-up creatures of 18 made-up types, as uneven as a real set would be: nothing here is anybody's.
import { type Chart, type Creature, dicer, type Move } from "../engine.ts";

const random = dicer(2026);
const between = (low: number, high: number) => Math.round(low + random() * (high - low));
const TYPES = Array.from({ length: 18 }, (_each, at) => `t${at + 1}`);
const chart: Chart = Object.fromEntries(
	TYPES.map((type) => [
		type,
		Object.fromEntries(
			TYPES.flatMap((on) => {
				const luck = random();
				return luck < 0.16 ? [[on, 2]] : luck < 0.35 ? [[on, 0.5]] : luck < 0.375 ? [[on, 0]] : [];
			}),
		),
	]),
);
const words = (text: string) => ({ es: text, en: text });
const attack = (type: string, at: number): Move => ({
	...{
		name: words(`Ataque ${at}`),
		type,
		power: between(8, 24) * 5,
		accuracy: random() < 0.6 ? 100 : between(70, 95),
	},
	...{ special: random() < 0.5, priority: random() < 0.05 ? 1 : 0, drain: random() < 0.05 ? 50 : 0 },
});
const all: Creature[] = Array.from({ length: 151 }, (_each, at) => {
	const total = between(200, 600);
	const share = Array.from({ length: 6 }, () => 0.5 + random());
	const [hp, atk, def, spa, spd, spe] = share.map((part) =>
		Math.round((total * part) / share.reduce((sum, each) => sum + each, 0)),
	) as [number, number, number, number, number, number];
	const types = [TYPES[between(0, 17)]!, ...(random() < 0.45 ? [TYPES[between(0, 17)]!] : [])];
	return {
		...{ id: `${at + 1}`, name: words(`Inventada ${at}`), types: [...new Set(types)], art: `${at + 1}` },
		...{ stats: { hp, atk, def, spa, spd, spe }, ability: words("") },
		moves: [types[0]!, types.at(-1)!, TYPES[between(0, 17)]!, TYPES[between(0, 17)]!].map(attack),
	};
});
const team = (seed: number): Creature[] => {
	const next = dicer(seed);
	return [all[Math.floor(next() * 151)]!, all[Math.floor(next() * 151)]!];
};
/** Whole, as they come from PokéAPI. */
const whole = (seed: number) => ({
	creatures: team(seed),
	types: Object.fromEntries(TYPES.map((type) => [type, words(type)])),
	chart,
});
export const invented = { all, team, chart, whole };

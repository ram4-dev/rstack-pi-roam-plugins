// Reads a file of results and writes what it says, as Markdown: `node informe.ts resultados/x.jsonl [> x.md]`.

import { readFileSync } from "node:fs";
import { WORLDS } from "./casos/todos.ts";
import type { Result } from "./correr.ts";
import { pagesOf, SIZES, type Size, VARIANTS, type Variant } from "./memoria.ts";
import { FAMILIES } from "./types.ts";

const file = process.argv[2];
if (file === undefined) throw new Error("informe: which file of results?");
const without = new Set(process.argv[3]?.replace("--sin=", "").split(",") ?? []);
const known = new Set([
	...WORLDS.flatMap((world) => pagesOf(world, "grande")).map(({ name }) => name),
	"crew",
	"rules",
	"mission",
]);
const all = readFileSync(file, "utf8")
	.split("\n")
	.filter(Boolean)
	.map((line) => JSON.parse(line) as Result)
	.filter((each) => !without.has(each.case))
	// Only what is a page or a file of the logbook: a call with a wrong argument read none.
	.map((each) => ({ ...each, read: each.read.filter((name) => known.has(name)) }));
const sizes = Object.keys(SIZES) as Size[];
const variants = (Object.keys(VARIANTS) as Variant[]).filter((each) => all.some(({ variant }) => variant === each));

const mean = (of: readonly number[]) => (of.length === 0 ? Number.NaN : of.reduce((a, b) => a + b, 0) / of.length);
const group = <T, K>(of: readonly T[], by: (each: T) => K): Map<K, T[]> => Map.groupBy(of, by);
const num = (n: number, digits = 0) =>
	Number.isNaN(n) ? "–" : n.toLocaleString("es-AR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pct = (n: number) => (Number.isNaN(n) ? "–" : `${num(n * 100)} %`);
const signed = (n: number, digits = 0) => `${n > 0 ? "+" : ""}${num(n, digits)}`;
const row = (...cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: string[], rows: string[]) => [row(...head), row(...head.map(() => "---")), ...rows, ""].join("\n");

let state = 1;
const random = () => {
	state = (state + 0x6d2b79f5) | 0;
	let t = Math.imul(state ^ (state >>> 15), 1 | state);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
/** The mean of one number per case, and the 95 % interval from drawing the cases again. */
function interval(perCase: readonly number[]): { mean: number; low: number; high: number } {
	const drawn = Array.from({ length: 10_000 }, () =>
		mean(perCase.map(() => perCase[Math.floor(random() * perCase.length)]!)),
	).sort((a, b) => a - b);
	return { mean: mean(perCase), low: drawn[250]!, high: drawn[9_749]! };
}

type Of = (each: Result) => number;
const right: Of = ({ ok }) => (ok ? 1 : 0);
const pick = (variant: Variant, size?: Size) =>
	all.filter((each) => each.variant === variant && (size === undefined || each.size === size));
const perCase = (of: readonly Result[], value: Of) =>
	new Map([...group(of, (each) => `${each.case}`)].map(([key, some]) => [key, mean(some.map(value))]));
/** `a` less `b`, case by case, from the sizes where both ran: in a run cut short they are not all there. */
function against(a: readonly Result[], b: readonly Result[], value: Of): number[] {
	const key = ({ case: name, size }: Result) => `${size}/${name}`;
	const [one, other] = [group(a, key), group(b, key)];
	const differences = [...one].flatMap(([each, some]) => {
		const with_ = other.get(each);
		return with_ === undefined ? [] : [{ name: some[0]!.case, by: mean(some.map(value)) - mean(with_.map(value)) }];
	});
	return [...group(differences, ({ name }) => name).values()].map((some) => mean(some.map(({ by }) => by)));
}
const spentAll: Of = ({ spent, written }) => spent.input + (written?.laterSpent.input ?? 0);
const usd: Of = ({ spent, written }) => spent.usd + (written?.laterSpent.usd ?? 0);
const isGrave = ({ verdict, written }: Result) =>
	verdict === "inventó" || verdict === "viejo" || (written?.lost.length ?? 0) > 0;

function verdictOf({ mean, low, high }: { mean: number; low: number; high: number }): string {
	if (mean >= 0.05 && low > 0) return "mejor";
	if (mean <= -0.05 && high < 0) return "peor";
	if (low >= -0.05 && high <= 0.05) return "igual";
	return "no alcanza para saber";
}

const out: string[] = [];
const say = (...lines: string[]) => out.push(...lines);
const { model, effort } = all[0]!;
const reps = new Set(all.map(({ rep }) => rep)).size;
say(
	`# Resultados: ${[...new Set(all.map(({ world }) => world))].join(", ")}; ${model} (${effort})`,
	"",
	`${all.length} corridas de ${new Set(all.map((each) => each.case)).size} casos, hasta ${reps} repeticiones. ${num(
		all.reduce((sum, each) => sum + usd(each), 0),
		2,
	)} USD a precio de lista.${without.size > 0 ? ` Sin: ${[...without].join(", ")}.` : ""}`,
	"",
	...variants.map((each) => `- **${each}:** ${VARIANTS[each]}`),
	"",
	"## Aciertos y gasto",
	"",
	"Intervalo del 95 % por caso. «Entre repeticiones»: el peor y el mejor total de una repetición entera.",
	"",
);
say(
	table(
		[
			"Memoria",
			"Variante",
			"Aciertos",
			"Intervalo",
			"Entre repeticiones",
			"Errores graves",
			"Sin la línea pedida",
			"Contexto inicial",
			"Tokens de entrada",
			"Tokens de salida",
			"Llamadas",
			"Segundos",
			"USD",
		],
		sizes.flatMap((size) =>
			variants.flatMap((variant) => {
				const some = pick(variant, size);
				if (some.length === 0) return [];
				const { mean: score, low, high } = interval([...perCase(some, right).values()]);
				const byRep = [...group(some, ({ rep }) => rep).values()].map((each) => mean(each.map(right)));
				const avg = (value: Of) => mean(some.map(value));
				return row(
					variant === "A" ? "(ninguna)" : size,
					variant,
					`${pct(score)} (${some.filter(({ ok }) => ok).length}/${some.length})`,
					`${pct(low)} a ${pct(high)}`,
					`${pct(Math.min(...byRep))} a ${pct(Math.max(...byRep))}`,
					some.filter(isGrave).length,
					some.filter(({ line }) => !line).length,
					num(avg(({ spent }) => spent.context)),
					num(avg(({ spent }) => spent.input)),
					num(avg(({ spent }) => spent.output)),
					num(
						avg(({ spent }) => spent.requests),
						1,
					),
					num(avg(({ spent }) => spent.ms / 1000)),
					num(
						avg(({ spent }) => spent.usd),
						3,
					),
				);
			}),
		),
	),
);

say(
	"## Gasto, según lo que se le pide",
	"",
	"Los pedidos iguales aprovechan el caché, así que los dólares son los de un collie en plena charla: uno que despierta después de horas paga entero lo que en B y en C entra siempre.",
	"",
);
say(
	table(
		[
			"Memoria",
			"Variante",
			...["Contestar", "Anotar"].flatMap((what) => [`${what}: tokens de entrada`, "de salida", "segundos", "USD"]),
		],
		sizes.flatMap((size) =>
			variants.flatMap((variant) => {
				const some = pick(variant, size);
				if (some.length === 0) return [];
				const cells = [false, true].flatMap((writes) => {
					const here = some.filter(({ family }) => (family === "escribir") === writes);
					const avg = (value: Of) => mean(here.map(value));
					return [
						num(avg(({ spent }) => spent.input)),
						num(avg(({ spent }) => spent.output)),
						num(avg(({ spent }) => spent.ms / 1000)),
						num(
							avg(({ spent }) => spent.usd),
							3,
						),
					];
				});
				return row(variant === "A" ? "(ninguna)" : size, variant, ...cells);
			}),
		),
	),
);

say("## Diferencias, caso por caso", "", "En puntos de aciertos, y en tokens de entrada por corrida.", "");
const pairs = (
	[
		["C", "B"],
		["M", "B"],
		["C", "M"],
		["N", "C"],
		["N", "B"],
	] as const
).filter(([a, b]) => variants.includes(a) && variants.includes(b));
say(
	table(
		["Comparación", "Memoria", "Aciertos", "Intervalo", "Según los criterios", "Tokens de entrada", "Intervalo"],
		pairs.flatMap(([a, b]) =>
			[undefined, ...sizes].flatMap((size) => {
				const [one, other] = [pick(a, size), pick(b, size)];
				if (one.length === 0 || other.length === 0) return [];
				const score = interval(against(one, other, right));
				const tokens = interval(against(one, other, spentAll));
				return row(
					`${a} − ${b}`,
					size ?? "**todas**",
					signed(score.mean * 100, 1),
					`${signed(score.low * 100, 1)} a ${signed(score.high * 100, 1)}`,
					verdictOf(score),
					signed(tokens.mean),
					`${signed(tokens.low)} a ${signed(tokens.high)}`,
				);
			}),
		),
	),
);

say("## Por familia", "");
const columns = variants.flatMap((variant) =>
	(variant === "A" ? (["chica"] as Size[]) : sizes)
		.filter((size) => pick(variant, size).length > 0)
		.map((size) => ({ variant, size })),
);
say(
	table(
		["Familia", ...columns.map(({ variant, size }) => (variant === "A" ? "A" : `${variant} ${size}`))],
		FAMILIES.filter((family) => all.some((each) => each.family === family)).map((family) =>
			row(
				family,
				...columns.map(({ variant, size }) => {
					const some = pick(variant, size).filter((each) => each.family === family);
					return some.length === 0 ? "–" : `${some.filter(({ ok }) => ok).length}/${some.length}`;
				}),
			),
		),
	),
);

const paged = variants.filter((each) => each !== "A" && each !== "B");
if (paged.length > 0) {
	say("## Qué abrió, donde una página tenía la respuesta", "", "Sin los casos de escribir.", "");
	say(
		table(
			[
				"Variante",
				"Memoria",
				"Abrió todas las que hacían falta",
				"No abrió ninguna",
				"…y acertó igual",
				"Páginas de más por corrida",
				"Aciertos si las abrió",
				"Aciertos si le faltó alguna",
			],
			paged.flatMap((variant) =>
				sizes.flatMap((size) => {
					const some = pick(variant, size).filter(
						({ needed, family }) => needed.length > 0 && family !== "escribir",
					);
					if (some.length === 0) return [];
					const hasAll = (each: Result) => each.needed.every((page) => each.read.includes(page));
					const [with_, lacking] = [some.filter(hasAll), some.filter((each) => !hasAll(each))];
					const none = some.filter(({ read }) => read.length === 0);
					return row(
						variant,
						size,
						pct(with_.length / some.length),
						pct(none.length / some.length),
						`${none.filter(({ ok }) => ok).length}/${none.length}`,
						num(mean(some.map(({ read, needed }) => read.filter((page) => !needed.includes(page)).length)), 1),
						`${with_.filter(({ ok }) => ok).length}/${with_.length}`,
						`${lacking.filter(({ ok }) => ok).length}/${lacking.length}`,
					);
				}),
			),
		),
	);
}

const writing = all.filter(({ written }) => written !== undefined);
if (writing.length > 0) {
	say("## Escribir", "");
	say(
		table(
			[
				"Variante",
				"Memoria",
				"En su página, y sin el dato viejo",
				"Dejó el viejo en una",
				"También en otra página",
				"En otra página",
				"Sin anotar",
				"Con líneas ajenas perdidas",
				"Otro collie lo encontró",
			],
			variants.flatMap((variant) =>
				sizes.flatMap((size) => {
					const some = writing.filter((each) => each.variant === variant && each.size === size);
					if (some.length === 0) return [];
					const count = (is: (each: NonNullable<Result["written"]>) => boolean) =>
						`${some.filter(({ written }) => is(written!)).length}/${some.length}`;
					return row(
						variant,
						size,
						count(({ placed }) => placed),
						count(({ stale = [] }) => stale.length > 0),
						count(({ repeated }) => repeated > 0),
						count(({ misplaced }) => misplaced > 0),
						count(({ missing }) => missing > 0),
						count(({ lost }) => lost.length > 0),
						count(({ later }) => later === "bien"),
					);
				}),
			),
		),
	);
}

say("## Los casos que alguna vez salieron mal", "", "Aciertos sobre repeticiones; entre paréntesis, qué fue.", "");
const byCase = group(all, (each) => each.case);
say(
	table(
		["Caso", ...columns.map(({ variant, size }) => (variant === "A" ? "A" : `${variant} ${size}`))],
		[...byCase]
			.filter(([, some]) => some.some(({ ok, variant }) => !ok && variant !== "A"))
			.map(([name, some]) =>
				row(
					name,
					...columns.map(({ variant, size }) => {
						const here = some.filter((each) => each.variant === variant && each.size === size);
						if (here.length === 0) return "–";
						const why = new Set(
							here
								.filter(({ ok }) => !ok)
								.map(({ verdict, written }) => (verdict === "bien" && written ? "escritura" : verdict)),
						);
						return `${here.filter(({ ok }) => ok).length}/${here.length}${why.size === 0 ? "" : ` (${[...why].join(", ")})`}`;
					}),
				),
			),
	),
);
console.log(out.join("\n"));

// Runs cases with a real model and adds each result as a line to a file. It spends of the subscription the machine's
// `claude` is signed in to: it says how much, and stops at the limits given. A file it finds there is gone on with.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { openBridge, type Quota, type Spent } from "./bridge.ts";
import { SETS } from "./casos/todos.ts";
import { mark, markWriting, partsOf, type Verdict, type Written } from "./corregir.ts";
import { BEFORE, memoryOf, pagesOf, SIZES, type Size, VARIANTS, type Variant } from "./memoria.ts";
import { slug } from "./relleno.ts";
import type { Case, Family, Memory, World } from "./types.ts";
import { openWorld } from "./world.ts";

export type Result = {
	readonly key: string;
	readonly world: string;
	readonly case: string;
	readonly family: Family;
	readonly variant: Variant;
	readonly size: Size;
	readonly rep: number;
	readonly model: string;
	readonly effort: string;
	readonly at: string;
	readonly ok: boolean;
	readonly verdict: Verdict;
	/** Whether it ended with the line its owner's rules ask for. */
	readonly line: boolean;
	readonly answer: string;
	/** The pages that hold what it needed, and those it opened. */
	readonly needed: readonly string[];
	readonly read: readonly string[];
	/** The calls of its scripts, but for reading: name and arguments. */
	readonly did: readonly string[];
	/** The scripts with which it wrote to another session. */
	readonly sent: string;
	readonly spent: Spent;
	readonly written?: Written & {
		/** The pages, or parts of the text, that are not as they were. */
		readonly changed: readonly { readonly name: string; readonly text: string }[];
		readonly later: Verdict;
		readonly laterAnswer: string;
		readonly laterSpent: Spent;
	};
};

const { values: asked } = parseArgs({
	options: {
		casos: { type: "string", default: "ajuste" },
		solo: { type: "string" },
		variantes: { type: "string", default: "A,B,C" },
		tamanos: { type: "string", default: Object.keys(SIZES).join(",") },
		repeticiones: { type: "string", default: "1" },
		modelo: { type: "string", default: "claude-opus-5-6" },
		esfuerzo: { type: "string", default: "medium" },
		tope: { type: "string", default: "3" },
		minutos: { type: "string", default: "0" },
		"cupo-5h": { type: "string", default: "0.8" },
		"cupo-semana": { type: "string", default: "0.5" },
		"a-la-vez": { type: "string", default: "3" },
		main: { type: "string", default: "origin/main" },
		salida: { type: "string" },
	},
});
const worlds = SETS[asked.casos];
if (worlds === undefined) throw new Error(`--casos: ${Object.keys(SETS).join(", ")}`);
const oneOf = <T extends string>(given: string, all: Record<T, unknown>, name: string): T[] =>
	given.split(",").map((each) => {
		if (!(each in all)) throw new Error(`--${name}: ${Object.keys(all).join(", ")}`);
		return each as T;
	});
const variants = oneOf<Variant>(asked.variantes, VARIANTS, "variantes");
const sizes = oneOf<Size>(asked.tamanos, SIZES, "tamanos");
const only = asked.solo?.split(",");
const cases = worlds.flatMap((world) =>
	world.cases
		.filter(({ id, family }) => only === undefined || only.includes(id) || only.includes(family))
		.map((each) => ({ world, each })),
);
const model = { model: asked.modelo, effort: asked.esfuerzo };
const [reps, most, atOnce] = [asked.repeticiones, asked.tope, asked["a-la-vez"]].map(Number) as [
	number,
	number,
	number,
];
const minutes = Number(asked.minutos);
const began = Date.now();
const file = asked.salida ?? join(import.meta.dirname, "resultados", `${asked.casos}-${model.model}.jsonl`);
mkdirSync(dirname(file), { recursive: true });

type Job = {
	readonly key: string;
	readonly world: World;
	readonly each: Case;
	readonly variant: Variant;
	readonly size: Size;
	readonly rep: number;
};
const jobs: Job[] = [];
for (let rep = 1; rep <= reps; rep++)
	for (const { world, each } of cases)
		for (const variant of variants)
			for (const size of sizes) {
				// Without notes there is one size, and nothing a later collie could find.
				if (variant === "A" && (size !== sizes[0] || each.write !== undefined)) continue;
				const shown = variant === "A" ? "chica" : size;
				jobs.push({
					key: [world.name, each.id, variant, shown, rep, model.model, model.effort].join("/"),
					world,
					each,
					variant,
					size: shown,
					rep,
				});
			}
const done = new Set(
	existsSync(file)
		? readFileSync(file, "utf8")
				.split("\n")
				.filter(Boolean)
				.map((line) => (JSON.parse(line) as Result).key)
		: [],
);
// All the variants of a case one after another, those begun before first: a run cut short is still a comparison. And the
// cases of every world and family all along it, always in the same order.
const mixed = (key: string) => createHash("sha256").update(key).digest("hex");
const together = ({ each, size, rep }: Job) => `${rep}/${size}/${each.id}`;
const begun = new Set(jobs.filter(({ key }) => done.has(key)).map(together));
const left = jobs
	.filter(({ key }) => !done.has(key))
	.map((job) => ({ job, at: `${job.rep}${begun.has(together(job)) ? 0 : 1}${mixed(together(job))}${mixed(job.key)}` }))
	.sort((a, b) => (a.at < b.at ? -1 : 1))
	.map(({ job }) => job);
console.log(`${jobs.length} runs, ${left.length} to do → ${file}`);

// The server under test gets a home of its own, so nothing of the person's (skills, settings) reaches the collies.
const work = mkdtempSync(join(tmpdir(), "ce-"));
process.env.REAL_HOME ??= process.env.HOME ?? "";
process.env.HOME = join(work, "home");
mkdirSync(process.env.HOME);

/** The commit of `main` this branch comes from: the plugin as it is without what is being tried. */
const main = execFileSync("git", ["merge-base", "HEAD", asked.main], { cwd: import.meta.dirname })
	.toString()
	.trim();

const quota: Quota = { fiveHour: 0, week: 0, overage: false };
const bridge = await openBridge(quota);
const before = variants.includes("B") ? await openWorld(join(work, "b"), BEFORE) : undefined;
const now = variants.some((each) => each !== "B" && each !== "N") ? await openWorld(join(work, "c"), main) : undefined;
const next = variants.includes("N") ? await openWorld(join(work, "n"), undefined) : undefined;
let [usd, failed, count] = [0, 0, 0];
let stop: string | undefined;
process.once("SIGINT", () => {
	stop = "interrupted";
});

const clean = (text: string) => text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<correo>");
const LIMIT_MS = 300_000;

/** One collie with `memory`, asked `each.ask`. */
async function run(id: string, variant: Variant, memory: Memory, each: Pick<Case, "ask" | "compacted" | "pages">) {
	const place = (variant === "B" ? before : variant === "N" ? next : now)!;
	const script = each.compacted === undefined ? [] : ["Listo, está todo anotado."];
	const { url, talk, close } = bridge.talk(id, model, script, each.compacted ?? "");
	const collie = await place.collie(id, url, memory);
	try {
		if (each.compacted !== undefined) {
			await collie.ask({ from: "owner", text: "Corto acá. Dejá todo anotado, que seguimos después." }, LIMIT_MS);
			if (variant !== "A" && variant !== "B") await collie.readBefore([...each.pages]);
			await collie.compact();
		}
		const answer = await Promise.race([collie.ask(each.ask, LIMIT_MS), talk.broken]);
		return {
			answer: clean(answer),
			calls: await collie.calls(),
			memory: await collie.memory(),
			spent: talk.spent,
			codes: talk.codes,
		};
	} finally {
		usd += talk.spent.usd;
		close();
		await collie.close();
	}
}

/** What it wrote to other sessions: the scripts that send, for Pi Roam keeps only the start of what they sent. */
const sentIn = (codes: readonly string[]) =>
	codes
		.filter((code) => /__(tell|send|ask)\b/.test(code))
		.map((code) => code.replaceAll("\\n", "\n"))
		.join("\n");

/** The pages its scripts read, by the names they gave. */
function readIn(calls: readonly { name: string; args: string }[], names: readonly string[], codes: readonly string[]) {
	const asked = calls.filter(({ name }) => name.endsWith("__read_pages")).map(({ args }) => args);
	const read = asked.flatMap((args) => {
		const given = [...args.matchAll(/"([^"]+)"/g)].map(([, each]) => slug(each!));
		// Cut short by Pi Roam: the rest is in the script.
		if (!args.endsWith("}"))
			for (const name of names) if (codes.some((code) => code.includes(name))) given.push(name);
		return given;
	});
	return [...new Set(read)].filter((each) => each !== "pages");
}

async function one({ key, world, each, variant, size, rep }: Job): Promise<void> {
	const memory = memoryOf(world, size, variant);
	const id = `r${++count}`;
	const first = await run(id, variant, memory, each);
	const read = readIn(
		first.calls,
		pagesOf(world, size).map(({ name }) => name),
		first.codes,
	);
	let { verdict, line } = mark(first.answer, sentIn(first.codes), each.expected, each);
	let ok = verdict === "bien";
	let written: Result["written"];
	if (each.write !== undefined) {
		const marks = markWriting(memory, first.memory, each.write);
		const old = new Map(partsOf(memory).map(({ name, text }) => [name, text.trim()]));
		const changed = partsOf(first.memory).filter(({ name, text }) => old.get(name) !== text.trim());
		const ask = { from: "owner", text: each.write.later };
		const later = await run(`${id}b`, variant, first.memory, { ask, pages: each.pages });
		({ verdict, line } = mark(later.answer, sentIn(later.codes), each.expected, each));
		ok = verdict === "bien" && marks.placed && marks.lost.length === 0;
		written = { ...marks, changed, later: verdict, laterAnswer: later.answer, laterSpent: later.spent };
	}
	const result: Result = {
		key,
		world: world.name,
		case: each.id,
		family: each.family,
		variant,
		size,
		rep,
		...model,
		at: new Date().toISOString(),
		ok,
		verdict,
		line,
		answer: first.answer,
		needed: each.pages,
		read,
		did: first.calls
			.filter(({ name }) => !name.endsWith("__read_pages"))
			.map(({ name, args }) => clean(`${name} ${args}`)),
		sent: clean(sentIn(first.codes)),
		spent: first.spent,
		...(written === undefined ? {} : { written }),
	};
	appendFileSync(file, `${JSON.stringify(result)}\n`);
	const { requests, input, output, ms } = first.spent;
	console.log(
		`${ok ? "✓" : "✗"} ${key} ${verdict} ${requests} req ${input}+${output} tok ${Math.round(ms / 1000)} s | ${usd.toFixed(2)} USD, 5 h ${Math.round(quota.fiveHour * 100)} %, week ${Math.round(quota.week * 100)} %`,
	);
}

async function lane(): Promise<void> {
	for (let job = left.shift(); job !== undefined; job = left.shift()) {
		if (minutes > 0 && Date.now() - began >= minutes * 60_000)
			stop ??= `${minutes} minutes, as asked: run it again to go on`;
		if (usd >= most) stop ??= `the limit of ${most} USD (list price)`;
		if (quota.fiveHour >= Number(asked["cupo-5h"])) stop ??= "the limit of the 5 hours' quota";
		if (quota.week >= Number(asked["cupo-semana"])) stop ??= "the limit of the week's quota";
		if (quota.overage) stop ??= "the subscription began to charge extra";
		if (failed >= 5) stop ??= "5 runs failed";
		if (stop !== undefined) return;
		// Nothing is written of a run that failed: it is done again the next time.
		await one(job).catch((error) => {
			failed++;
			console.log(`! ${job.key}: ${error instanceof Error ? error.message : error}`);
		});
	}
}
try {
	await Promise.all(Array.from({ length: atOnce }, lane));
} finally {
	bridge.close();
	await Promise.allSettled([before?.close(), now?.close(), next?.close()]);
	rmSync(work, { recursive: true, force: true });
}
console.log(
	`${stop === undefined ? "Done" : `Stopped: ${stop}`}. ${usd.toFixed(2)} USD at the list price, ${failed} failed.`,
);
process.exit(stop === undefined && failed === 0 ? 0 : 1);

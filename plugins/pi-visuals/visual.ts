// What an agent gave to draw, read into something safe to draw. The page and the worker read the same arguments with
// this one function: the page to draw them, the worker to say in words what the person sees. A model wrote them, maybe
// after reading a stranger's text, so nothing here is trusted: only plain text and finite numbers get through, each
// within a limit, and data that can't be drawn honestly comes out as a table or as text, never as an error.

export const LIMITS = {
	title: 120,
	text: 140,
	unit: 16,
	bars: 20,
	points: 60,
	series: 4,
	steps: 12,
	/** Steps side by side: more don't fit a phone. */
	branches: 3,
	options: 4,
	criteria: 10,
	/** A table's or a text's, for what can't be drawn. */
	rows: 40,
	columns: 6,
	/** Beyond it a number can't be told from its neighbors in a double, nor read in a chart. */
	value: 1e15,
} as const;

/** Why data is not drawn as it was asked. */
export type Why = "mismatch" | "not-numbers" | "too-many" | "bad-steps" | "nothing";

type Head = { readonly title: string; readonly note: string | undefined };
export type Series = { readonly name: string; readonly values: readonly (number | null)[] };
export type Chart = Head & {
	readonly kind: "bars" | "line";
	readonly unit: string;
	readonly labels: readonly string[];
	readonly series: readonly Series[];
};
export type Next = { readonly to: number; readonly label: string };
export type Step = { readonly text: string; readonly note: string; readonly next: readonly Next[] };
export type Flow = Head & { readonly kind: "flow"; readonly steps: readonly Step[] };
export type Compare = Head & {
	readonly kind: "compare";
	readonly options: readonly string[];
	readonly rows: readonly { readonly name: string; readonly cells: readonly (string | null)[] }[];
	readonly pick: number | undefined;
};
export type Table = Head & {
	readonly kind: "table";
	readonly why: Why;
	readonly head: readonly string[];
	readonly rows: readonly (readonly (string | null)[])[];
	/** Rows left out. */
	readonly more: number;
};
export type Lines = Head & {
	readonly kind: "text";
	readonly why: Why;
	readonly lines: readonly string[];
	readonly more: number;
};
export type Visual = Chart | Flow | Compare | Table | Lines;

type Bag = { readonly [key: string]: unknown };

const bag = (value: unknown): Bag =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Bag) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** An address of any scheme, or one a reader would open: a drawing leads nowhere. */
const ADDRESS = /(?:\b[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data|mailto|file):|\bwww\.|\/\/(?=[\w-]+\.))\S*/gi;
/** Controls, and the marks that reorder or hide text (a name that reads backwards, an invisible word). */
const HIDDEN = /[\p{Cc}\p{Cs}\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/gu;

/** `value` as one plain line of at most `limit` characters; "" for what is no text or number. */
export function plain(value: unknown, limit: number): string {
	if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return "";
	// Cut before the patterns run: they never see more than a few times what shows.
	const text = String(value)
		.slice(0, limit * 4)
		.replace(HIDDEN, " ")
		.replace(ADDRESS, "[…]")
		.replace(/\s+/g, " ")
		.trim();
	const letters = Array.from(text);
	return letters.length > limit ? `${letters.slice(0, limit - 1).join("")}…` : text;
}

/** A cell as text; `null` for one not given. */
const cell = (value: unknown): string | null => plain(value, LIMITS.text) || null;

export function readVisual(args: unknown): Visual {
	const given = bag(args);
	const note = plain(given.note, LIMITS.text);
	const head: Head = { title: plain(given.title, LIMITS.title), note: note === "" ? undefined : note };
	if (given.kind === "flow") return readFlow(head, given);
	if (given.kind === "compare") return readCompare(head, given);
	return readChart(head, given.kind === "line" ? "line" : "bars", given);
}

function readChart(head: Head, kind: "bars" | "line", given: Bag): Visual {
	const labels = list(given.labels).map((label) => plain(label, LIMITS.text));
	const series = list(given.series).map((each) => ({
		name: plain(bag(each).name, LIMITS.text),
		values: list(bag(each).values),
	}));
	const unit = plain(given.unit, LIMITS.unit);
	const all = series.flatMap((each) => each.values);
	const instead = (why: Why): Visual => {
		const count = Math.max(labels.length, ...series.map((each) => each.values.length));
		const columns = series.slice(0, LIMITS.columns - 1);
		const unitOf = (name: string) => (unit === "" ? name : `${name} (${unit})`.trim());
		return table(
			head,
			why,
			["", ...columns.map((each) => unitOf(each.name))],
			Array.from({ length: Math.min(count, LIMITS.rows) }, (_, at) => [
				labels[at] || `${at + 1}`,
				...columns.map((each) => cell(each.values[at])),
			]),
			count,
		);
	};
	if (labels.length === 0 && all.length === 0) return nothing(head);
	if (series.length === 0 || series.some((each) => each.values.length !== labels.length)) return instead("mismatch");
	const drawable = (value: unknown) =>
		value === null || (typeof value === "number" && Math.abs(value) <= LIMITS.value);
	if (!all.every(drawable) || all.every((value) => value === null)) return instead("not-numbers");
	if (series.length > LIMITS.series || labels.length > (kind === "line" ? LIMITS.points : LIMITS.bars))
		return instead("too-many");
	// One point is no line.
	return {
		...head,
		kind: labels.length === 1 ? "bars" : kind,
		unit,
		labels: labels.map((label, at) => label || `${at + 1}`),
		// SAFETY: every value passed `drawable`.
		series: series as readonly { name: string; values: readonly (number | null)[] }[],
	};
}

function readFlow(head: Head, given: Bag): Visual {
	const raw = list(given.steps);
	const texts = raw.map((step) => plain(typeof step === "string" ? step : bag(step).text, LIMITS.text));
	if (texts.every((text) => text === "")) return nothing(head);
	if (raw.length > LIMITS.steps) return text(head, "too-many", texts);
	const steps = raw.map((step, at): Step => {
		const next = bag(step).next;
		const following = at + 1 < raw.length ? [{ to: at + 1, label: "" }] : [];
		return {
			text: texts[at]!,
			note: plain(bag(step).note, LIMITS.text),
			// Counted from 1 by the agent, as people see them.
			next: Array.isArray(next)
				? next.map((each) => ({ to: Number(bag(each).to) - 1, label: plain(bag(each).label, 40) }))
				: following,
		};
	});
	const whole = steps.every(
		(step) => step.text !== "" && step.next.every(({ to }) => Number.isInteger(to) && to >= 0 && to < steps.length),
	);
	return whole ? { ...head, kind: "flow", steps } : text(head, "bad-steps", texts);
}

function readCompare(head: Head, given: Bag): Visual {
	const options = list(given.options).map((option) => plain(option, LIMITS.text));
	const rows = list(given.rows).map((row) => ({
		name: plain(bag(row).name, LIMITS.text),
		cells: list(bag(row).cells).map(cell),
	}));
	if (options.length === 0 && rows.length === 0) return nothing(head);
	const instead = (why: Why) => {
		const columns = Math.min(Math.max(options.length, ...rows.map((row) => row.cells.length)), LIMITS.columns - 1);
		return table(
			head,
			why,
			["", ...Array.from({ length: columns }, (_, at) => options[at] ?? "")],
			rows.map((row) => [row.name, ...Array.from({ length: columns }, (_, at) => row.cells[at] ?? null)]),
			rows.length,
		);
	};
	if (rows.length === 0 || options.length < 2 || rows.some((row) => row.cells.length !== options.length))
		return instead("mismatch");
	if (options.length > LIMITS.options || rows.length > LIMITS.criteria) return instead("too-many");
	const pick = Number(given.pick) - 1;
	return { ...head, kind: "compare", options, rows, pick: options[pick] === undefined ? undefined : pick };
}

function table(head: Head, why: Why, names: readonly string[], rows: Table["rows"], count: number): Table {
	const shown = rows.slice(0, LIMITS.rows);
	return { ...head, kind: "table", why, head: names, rows: shown, more: count - shown.length };
}

function text(head: Head, why: Why, lines: readonly string[]): Lines {
	const shown = lines.slice(0, LIMITS.rows);
	return { ...head, kind: "text", why, lines: shown, more: lines.length - shown.length };
}

const nothing = (head: Head): Lines => text(head, "nothing", []);

/** The steps by row, each below every step that leads to it; a step that goes back up doesn't move anything. */
export function layersOf(steps: readonly Step[]): readonly (readonly number[])[] {
	const depth = steps.map(() => 0);
	for (const [at, step] of steps.entries())
		for (const { to } of step.next) if (to > at) depth[to] = Math.max(depth[to]!, depth[at]! + 1);
	const layers = Array.from({ length: Math.max(...depth) + 1 }, (_, row) =>
		steps.map((_, at) => at).filter((at) => depth[at] === row),
	);
	// Too many side by side: one under another, and each step says where it leads.
	return layers.some((layer) => layer.length > LIMITS.branches) ? steps.map((_, at) => [at]) : layers;
}

/** Where a chart starts and ends, and the round values between them. A bar's always holds zero: its length is its value. */
export function scaleOf(chart: Chart): {
	readonly from: number;
	readonly to: number;
	readonly ticks: readonly number[];
} {
	const values = chart.series.flatMap((each) => each.values.filter((value) => value !== null));
	const low = Math.min(...values, ...(chart.kind === "bars" ? [0] : []));
	const high = Math.max(...values, ...(chart.kind === "bars" ? [0] : []));
	// A flat line still needs a height to be drawn in.
	const span = high - low || Math.abs(high) || 1;
	const rough = span / 4;
	const power = 10 ** Math.floor(Math.log10(rough));
	const step = power * ([1, 2, 2.5, 5, 10].find((each) => each * power >= rough * 0.999) ?? 10);
	const first = Math.floor(low / step + 1e-9);
	const last = Math.max(Math.ceil(high / step - 1e-9), first + 1);
	const ticks = Array.from({ length: last - first + 1 }, (_, at) => Number(((first + at) * step).toPrecision(12)));
	return { from: ticks[0]!, to: ticks.at(-1)!, ticks };
}

const WHY: { readonly [why in Why]: string } = {
	mismatch: "labels and values don't match in number",
	"not-numbers": "a value is not a number",
	"too-many": "too much data to draw",
	"bad-steps": "a step is empty or leads nowhere",
	nothing: "no data",
};

/**
 * What the person sees, in words: the tool's answer. It is what the model reads, and what is left to read of a drawing
 * once the plugin is off.
 */
export function inWords(visual: Visual): string {
	const missing = (value: number | string | null) => value ?? "—";
	const lines: string[] = [];
	if (visual.kind === "bars" || visual.kind === "line") {
		const named = visual.series.length > 1;
		for (const [at, label] of visual.labels.entries())
			lines.push(
				`${label}: ${visual.series.map((each) => `${named ? `${each.name} ` : ""}${missing(each.values[at]!)}`).join("; ")}`,
			);
	} else if (visual.kind === "flow")
		for (const [at, step] of visual.steps.entries()) {
			const next = step.next.map(({ to, label }) => `${to + 1}${label === "" ? "" : ` (${label})`}`).join(", ");
			lines.push(`${at + 1}. ${step.text}${step.note && ` (${step.note})`}${next && ` → ${next}`}`);
		}
	else if (visual.kind === "compare")
		for (const { name, cells } of visual.rows)
			lines.push(`${name}: ${visual.options.map((option, at) => `${option} = ${missing(cells[at]!)}`).join("; ")}`);
	else if (visual.kind === "table")
		for (const row of [visual.head, ...visual.rows]) lines.push(row.map(missing).join(" | "));
	else if (visual.kind === "text") lines.push(...visual.lines);
	const drawn = visual.kind === "table" || visual.kind === "text";
	const said = drawn ? `Shown as ${visual.kind} (${WHY[visual.why]}); don't draw it again.` : "Shown.";
	const unit = "unit" in visual && visual.unit !== "" ? ` (${visual.unit})` : "";
	const pick = visual.kind === "compare" && visual.pick !== undefined ? [`✓ ${visual.options[visual.pick]}`] : [];
	const more = "more" in visual && visual.more > 0 ? [`+${visual.more}`] : [];
	return [said, `${visual.title}${unit}`, ...lines, ...more, ...pick, visual.note ?? ""].filter(Boolean).join("\n");
}

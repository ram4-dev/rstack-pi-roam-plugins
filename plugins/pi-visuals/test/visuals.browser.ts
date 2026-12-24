// The drawings in a real chat: in place, once in motion, still there after a reload, and legible once the plugin is
// off. PI_ROAM_SHOTS: where the pictures go. VISUALS_BESIDE: a folder of one more plugin to load (the RAM4 look).
import assert from "node:assert/strict";
import { cp, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	type Browser,
	callsAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { VISUAL_TOOL } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BESIDE = process.env.VISUALS_BESIDE === undefined ? [] : [process.env.VISUALS_BESIDE];
const FIELD = "[data-composer-field] [contenteditable]";

const BARS = {
	kind: "bars",
	title: "Los tests de navegador son dos tercios del CI",
	unit: "s",
	labels: ["Instalar", "Lint", "Unitarios", "Navegador", "Publicar", "Caché"],
	series: [{ name: "Tiempo", values: [48, 35, 110, 380, null, 0] }],
	note: "Mediana de 20 corridas",
};
const LINE = {
	kind: "line",
	title: "Errores por día, antes y después del arreglo",
	unit: "errores",
	labels: ["1 dic", "2 dic", "3 dic", "4 dic", "5 dic", "6 dic", "7 dic", "8 dic"],
	series: [
		{ name: "Web", values: [1240, 1320, 1290, null, 610, 540, 520, 505] },
		{ name: "Móvil", values: [820, 805, 840, 830, 790, 640, 560, 530] },
	],
};
/** As a model drew it: two forks, and a way back over three rows. */
const FLOW = {
	kind: "flow",
	title: "Qué pasa con un webhook",
	steps: [
		{ text: "Llega el webhook" },
		{
			text: "¿Firma válida?",
			next: [
				{ to: 3, label: "no" },
				{ to: 4, label: "sí" },
			],
		},
		{ text: "Se rechaza con 401", next: [] },
		{ text: "Entra en la cola" },
		{
			text: "Un worker lo procesa",
			next: [
				{ to: 6, label: "sale bien" },
				{ to: 7, label: "falla" },
			],
		},
		{ text: "Se marca procesado", next: [] },
		{
			text: "¿Ya falló 5 veces?",
			next: [
				{ to: 4, label: "no, reintenta" },
				{ to: 8, label: "sí" },
			],
		},
		{ text: "Va a la cola de muertos", note: "Se avisa por Slack", next: [] },
	],
};
const COMPARE = {
	kind: "compare",
	title: "Dónde guardar las sesiones",
	options: ["Postgres", "Redis", "Archivo"],
	rows: [
		{ name: "Costo mensual", cells: ["USD 15", "USD 30", "USD 0"] },
		{ name: "Sobrevive un reinicio", cells: ["Sí", "Solo con persistencia activada", "Sí"] },
		{ name: "Varias máquinas", cells: ["Sí", "Sí", null] },
	],
	pick: 1,
};
const HOSTILE = {
	kind: "compare",
	title: "<img src=x onerror=alert(1)>",
	options: ["[acá](https://malo.example)", "<script>window.bad = 1</script>"],
	rows: [{ name: "https://malo.example/robar", cells: ["javascript:alert(1)", "<a href='//malo.example'>x</a>"] }],
	note: "x".repeat(5000),
};
const TABLE = {
	...BARS,
	title: "Con datos que no sirven",
	series: [{ name: "Tiempo", values: [48, "35 s", 110, 380, null, 0] }],
};

type Options = { viewport?: Viewport; language?: string; dark?: boolean; still?: boolean; installed?: boolean };

async function start(
	calls: readonly object[],
	{ viewport = DESKTOP, language = "es", dark = true, still, installed }: Options = {},
) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage(
		{
			plugins: [...(installed ? [] : [ROOT]), TEST_MODEL_PROVIDER, ...BESIDE],
			as: owner,
			viewport,
			colorScheme: dark ? "dark" : "light",
		},
		context,
	);
	const { browser, server } = page;
	if (installed) {
		// As a person installs it: only then it can be switched off.
		const filter = (path: string) => !path.includes("node_modules");
		await cp(ROOT, join(server.userRoot, "ram4.visuals"), { recursive: true, filter });
		await server.apply(context);
	}
	const as = { principal: { kind: "person", person: page.as.person, name: page.as.name } } as const;
	await server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
		context,
		as,
	);
	const pi = await server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx),
		context,
	);
	const script = [
		callsAnswer(calls.map((args) => ({ tool: VISUAL_TOOL, args: args as never }))),
		"Esa es la conclusión.",
	];
	const provider = await testModelProvider(server, { workspace: pi, by: page.as, script }, context);
	const session = await server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const by = { kind: "person", person: page.as.person } as const;
		const made = { workspace: pi, name: "Visuales", input, by } as never;
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
	}, context);
	if (still) {
		const features = [{ name: "prefers-reduced-motion", value: "reduce" }];
		await browser.call("Emulation.setEmulatedMedia", { features });
	}
	await page.open(`/at/w/${session}?app=${CodingApp}`);
	await browser.wait(`document.querySelector("${FIELD}") !== null`);
	await browser.evaluate(`(() => {
		window.moved = [];
		document.addEventListener("animationstart", (event) => {
			if (event.target.closest("[data-ram4-visual]")) window.moved.push(event.animationName);
		}, true);
	})()`);
	await browser.type(FIELD, "Mostrame cómo viene");
	// A phone's Enter is a new line.
	await browser.click("[data-composer-send]");
	const shown = async () => {
		await browser.wait(`document.querySelectorAll("[data-ram4-visual]").length === ${calls.length}`);
		await browser.wait(`document.body.innerText.includes("Esa es la conclusión.")`);
		await new Promise((done) => setTimeout(done, 1500));
	};
	await shown();
	const shot = async (name: string) => {
		for (let at = 0; at < calls.length; at++) {
			await browser.evaluate(
				`document.querySelectorAll("[data-ram4-visual]")[${at}].scrollIntoView({ block: "center" })`,
			);
			await new Promise((done) => setTimeout(done, 350));
			await browser.screenshot(join(SHOTS, `${name}-${at + 1}.png`));
		}
	};
	const clean = () => {
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(server.errors, []);
	};
	return { ...page, session, shown, shot, clean };
}

type Fit = {
	readonly kind: string;
	readonly wide: boolean;
	readonly fills: boolean;
	readonly out: string[];
	readonly text: string;
};

/** Each drawing's text and what sticks out of it, in view: Pi lays out nothing off screen. */
async function fits(browser: Browser): Promise<readonly Fit[]> {
	const found: Fit[] = [];
	const count = await browser.evaluate<number>(`document.querySelectorAll("[data-ram4-visual]").length`);
	for (let at = 0; at < count; at++) {
		await browser.evaluate(
			`document.querySelectorAll("[data-ram4-visual]")[${at}].scrollIntoView({ block: "center" })`,
		);
		await new Promise((done) => setTimeout(done, 300));
		found.push(
			await browser.evaluate<Fit>(`(() => {
				const each = document.querySelectorAll("[data-ram4-visual]")[${at}];
				const box = each.getBoundingClientRect();
				const out = [...each.querySelectorAll("*")].filter((node) => {
					const at = node.getBoundingClientRect();
					if (at.width <= 1 || node.closest('[class*="hidden"], [class*="scroll"]')) return false;
					return at.right > box.right + 1 || at.left < box.left - 1;
				});
				return {
					kind: each.dataset.ram4Visual,
					wide: box.right > innerWidth,
					fills: box.width > Math.min(innerWidth, 560) * 0.85,
					out: out.map((node) => node.outerHTML.slice(0, 120)),
					text: each.innerText,
				};
			})()`),
		);
	}
	return found;
}

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`the four in place, moving once, and still there after a reload (${name})`, { skip: BROWSER_SKIP }, async () => {
		const page = await start([BARS, LINE, FLOW, COMPARE], { viewport });
		const { browser } = page;
		try {
			const drawn = await fits(browser);
			for (const { kind, wide, fills, out } of drawn) {
				assert.ok(fills, `${kind} takes the chat's width`);
				assert.ok(!wide, `${kind} is wider than the page`);
				assert.deepEqual(out, [], `${kind} holds all it draws`);
			}
			const moved = await browser.evaluate<string[]>("window.moved");
			assert.equal(moved.filter((each) => each.includes("grow")).length, 5, "each bar once");
			await page.shot(`${name}-oscuro`);
			const zero = await browser.evaluate(
				`[...document.querySelectorAll("[data-visual-bar]")].map((bar) => [bar.dataset.visualBar, bar.style.insetInlineStart, bar.style.inlineSize])`,
			);
			assert.deepEqual(zero, [
				["48", "0%", "12%"],
				["35", "0%", "8.75%"],
				["110", "0%", "27.5%"],
				["380", "0%", "95%"],
				["0", "0%", "0%"],
			]);
			const [bars, line] = drawn.map((each) => each.text) as [string, string];
			assert.match(bars, /sin dato/);
			assert.match(bars, /380 s/);
			assert.match(line, /Falta 1 dato/);
			assert.match(line, /El eje empieza en/);
			assert.match(line, /1 dic/);
			assert.match(line, /1240 errores/, "numbers as the reader's language writes them");
			assert.doesNotMatch(line, /\d,\d/);
			assert.equal(
				await browser.evaluate(`getComputedStyle(document.querySelector("[data-ram4-visual]")).borderRadius`),
				"0px",
			);
			await browser.reload();
			await page.shown();
			assert.equal(
				await browser.evaluate(`document.querySelectorAll("[data-moves]").length`),
				0,
				"still, once reloaded",
			);
			assert.equal(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-ram4-visual], [data-ram4-visual] *")].filter((each) => getComputedStyle(each).animationName !== "none").length`,
				),
				0,
			);
			page.clean();
		} finally {
			await page.close(context);
		}
	});

it("still for whoever asked for less motion, and in English", { skip: BROWSER_SKIP }, async () => {
	const page = await start([BARS, LINE], { language: "en", dark: false, still: true });
	try {
		assert.deepEqual(await page.browser.evaluate("window.moved"), []);
		const said = (await fits(page.browser)).map((each) => each.text).join("\n");
		assert.match(said, /no data/);
		assert.match(said, /The axis starts at/);
		assert.match(said, /1,240 errores/);
		assert.match(said, /Highest: Navegador, 380 s/);
		await page.shot("escritorio-claro");
		page.clean();
	} finally {
		await page.close(context);
	}
});

it("a stranger's text stays text, and unusable data a table", { skip: BROWSER_SKIP }, async () => {
	const page = await start([HOSTILE, TABLE], { viewport: PHONE });
	const { browser } = page;
	try {
		const inside = `document.querySelectorAll("[data-ram4-visual] :is(a, img, script, iframe, style, form)").length`;
		assert.equal(await browser.evaluate(inside), 0);
		assert.equal(await browser.evaluate("window.bad"), undefined);
		const said = await browser.evaluate<string>(`document.querySelector("[data-ram4-visual]").textContent`);
		assert.ok(!said.includes("https:") && !said.includes("javascript:"), said);
		assert.ok(said.length < 1500);
		const drawn = await fits(browser);
		for (const { out } of drawn) assert.deepEqual(out, []);
		const table = drawn[1]!.text;
		assert.match(table, /35 s/);
		assert.match(table, /no son números/);
		await page.shot("celular-datos-raros");
		page.clean();
	} finally {
		await page.close(context);
	}
});

it("off in Plugins, what was drawn is left as text in its step", { skip: BROWSER_SKIP }, async () => {
	const page = await start([BARS], { installed: true });
	const { browser, server } = page;
	try {
		const runtime = await server.host.registry(ServerRuntime, context);
		const answer = await runtime.value.plugins.change(
			{ kind: "switch", request: { plugins: ["ram4.visuals"], on: false } } as never,
			context,
		);
		assert.equal((answer as { kind: string }).kind, "delivered", JSON.stringify(answer));
		await browser.reload();
		await browser.wait(`document.body.innerText.includes("Esa es la conclusión.")`);
		await browser.wait(`document.querySelector("[data-ram4-visual]") === null`);
		// Its run's line opens the steps, and the step what it said.
		for (const button of ["[data-transcript-activity]", "[data-transcript-step] button"]) {
			await browser.wait(`document.querySelector("${button}") !== null`);
			await browser.evaluate(`document.querySelector("${button}").click()`);
			await new Promise((done) => setTimeout(done, 600));
		}
		await browser.wait(`document.body.innerText.includes("Navegador: 380")`);
		await new Promise((done) => setTimeout(done, 800));
		await browser.screenshot(join(SHOTS, "apagado.png"));
	} finally {
		await page.close(context);
	}
});

// The flock's tab in a real browser: sessions in each state, each as its sheep and in words, on a desktop and a phone.
// SHEEP_LOOK names the folder of a look to wear (RAM4's). Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	PHONE,
	SHOTS,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import type { CrewRole } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { captainPage } from "./issue-page.ts";

const APP = "octocat/tienda";
const LOOK = process.env.SHEEP_LOOK;
const WORK = callAnswer("bash", { command: "sleep 200" });
const ASK = callAnswer("codemode", {
	code: `return await tools.pi__things__workspace__ask({ question: "¿Cobramos en pesos o en dólares?", choices: ["Pesos", "Dólares"] });`,
});
/** Cut off: the test model can't read it, so the run fails. */
const BROKEN = "\u0001call bash {";

type Made = {
	name: string;
	script: string[];
	role?: CrewRole;
	issue?: string;
	stop?: true;
	sheep: string;
	says: RegExp;
};
const FLOCK: readonly Made[] = [
	{
		name: "Pago con tarjeta",
		script: [ASK, "Pregunté la moneda."],
		sheep: "campana",
		says: /^(Te espera|Waits for you)$/,
	},
	{ name: "Migrar la base", script: [BROKEN], sheep: "negra", says: /^(Falló|Failed)$/ },
	{
		...{ name: "Carrito nuevo", script: [WORK], role: "worker", issue: `${APP}#12` },
		...{ sheep: "casco", says: /^(Trabajando|Working) · Worker$/ },
	},
	{ name: "Probar el carrito", script: [WORK], role: "verifier", sheep: "lentes", says: / · (Verificador|Verifier)$/ },
	{ name: "Compra en un celular", script: [WORK], role: "validation", sheep: "soporte", says: / · Valid/ },
	{ name: "Diseño de envíos", script: [WORK], role: "architect", sheep: "minera", says: / · (Arquitecto|Architect)$/ },
	{ name: "Ordenar las fotos", script: [WORK], sheep: "clasica", says: /^(Trabajando|Working)$/ },
	{
		...{ name: "Buscador", script: ["Listo: busca por nombre y por marca."], role: "worker", issue: `${APP}#7` },
		...{ sheep: "esquilada", says: /^(Terminó: lista para archivar|Done: ready to archive)$/ },
	},
	{ name: "Reseñas", script: [WORK], stop: true, sheep: "dormida", says: /^(Detenida|Stopped)$/ },
	{
		name: "Textos de la portada",
		script: ["Los textos están listos: 3 títulos y 12 descripciones, revisados con la guía de estilo de la tienda."],
		...{ sheep: "pastando", says: /^(Libre|Free) / },
	},
];
const LIST = `[...document.querySelectorAll("[data-captain-sheep]")]`;

it("shows each session of the flock as its sheep, and says it", { skip: BROWSER_SKIP }, async () => {
	const github = fakeGithub({
		[APP]: {
			issues: [
				fakeIssue(APP, 12, { title: "Carrito nuevo", labels: ["agent:running"] }),
				fakeIssue(APP, 7, { title: "Buscador", state: "CLOSED" }),
				fakeIssue(APP, 9, { title: "Cupones", labels: ["agent:question"] }),
			],
		},
	});
	const page = await captainPage(DESKTOP, ["ok"], { repos: [APP] }, LOOK === undefined ? [] : [LOOK]);
	const { browser, server } = page;
	const shot = async (name: string) => {
		await browser.settled("[data-captain-logbook]");
		await browser.screenshot(join(SHOTS, `sheep-${LOOK === undefined ? "pi" : "ram4"}-${name}.png`));
	};
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		await page.lead((book, ctx) => book.refresh({ force: true }, ctx));
		await page.limit(20);
		for (const [at, { name, script, role, issue, stop }] of FLOCK.entries()) {
			const provider = await testModelProvider(
				server,
				{ workspace: pi, by: page.as, script, name: `Faux ${at}` },
				context,
			);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const asked = { name, brief: "Work.", call: `sheep-${at}`, model, role, issue };
			const { session } = await page.lead((book, ctx) => book.start(asked, ctx));
			if (stop) await page.lead((book, ctx) => book.stopCrew({ session }, ctx));
		}
		await page.show();
		await browser.wait(`document.querySelector("[data-captain-tab=crew]") !== null`);
		await browser.click("[data-captain-tab=crew]");
		const seen = () =>
			browser.evaluate<[string, string, string][]>(
				`${LIST}.map((row) => {
					const link = row.querySelector("a");
					return [link.innerText, row.dataset.captainSheep, document.getElementById(link.getAttribute("aria-describedby")).innerText];
				}).sort()`,
			);
		const right = `${LIST}.length === ${FLOCK.length} && ${JSON.stringify(FLOCK.map(({ name, sheep }) => [name, sheep]))}.every(([name, sheep]) => ${LIST}.some((row) => row.querySelector("a").innerText === name && row.dataset.captainSheep === sheep))`;
		await browser.wait(right).catch(async (error) => {
			throw new Error(JSON.stringify(await seen()), { cause: error });
		});
		for (const [name, , says] of await seen()) assert.match(says, FLOCK.find((each) => each.name === name)!.says);
		// One mark for one thing: Pi's shows only for an answer not read yet.
		assert.equal(
			await browser.evaluate(
				`document.querySelectorAll("[data-captain-logbook] [data-session-mark]:not([data-session-mark=unread])").length`,
			),
			0,
		);
		// Each drawing is there, at its size, and the row hardly taller than it.
		const drawn = await browser.evaluate<{ url: string; wide: number; tall: number }[]>(
			`${LIST}.map((row) => { const s = row.querySelector("[data-sheep]"); return { url: getComputedStyle(s).backgroundImage, wide: s.offsetWidth, tall: row.offsetHeight }; })`,
		);
		assert.equal(new Set(drawn.map(({ url }) => url)).size, FLOCK.length);
		for (const { wide, tall } of drawn) assert.ok(wide === 42 && tall >= 58 && tall <= 110, `${wide} in ${tall}`);
		// The red is only on what waits for whoever looks.
		const edges = await browser.evaluate<[string, string][]>(
			`${LIST}.map((row) => [row.dataset.captainSheep, getComputedStyle(row).borderInlineStartColor])`,
		);
		for (const [sheep, color] of edges) assert.equal(color === "rgba(0, 0, 0, 0)", sheep !== "campana", sheep);

		for (const scheme of ["dark", "light"] as const) {
			await browser.colorScheme(scheme);
			await shot(`desktop-${scheme}`);
		}
		await browser.size(PHONE);
		// And in Spanish.
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "es-AR",
		});
		await browser.reload();
		await browser.wait(`document.querySelector("[data-captain-panel=plan]") !== null`);
		await browser.click("[data-captain-panel=plan]");
		await browser.wait(`document.querySelector("[data-captain-tab=crew]")?.checkVisibility() === true`);
		await browser.click("[data-captain-tab=crew]");
		await browser.wait(right);
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "it fits a phone");
		const words = (await seen()).map(([, , says]) => says);
		assert.ok(words.includes("Te espera") && words.includes("Trabajando · Verificador"), words.join());
		for (const scheme of ["light", "dark"] as const) {
			await browser.colorScheme(scheme);
			await shot(`phone-${scheme}`);
		}

		// Its issue left at a question: it waits too. Live, with nothing opened again.
		const free = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) => /portada/.test(name))!;
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: free.session }, ctx));
		await browser.wait(`${LIST}.find((row) => row.innerText.includes("portada")).dataset.captainSheep === "campana"`);
		assert.deepEqual(
			browser.errors.filter((each) => !each.includes('reads "tracker"')),
			[],
		);
		assert.deepEqual(github.writes(), []);
	} finally {
		await page.close(context);
		github.close();
	}
});

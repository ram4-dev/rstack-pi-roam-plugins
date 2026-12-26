// A Pi with all that the look dresses, for its browser tests: a collie with its flock, a chat full of code, mail, WhatsApp
// and an agent that asks. Everything in it is invented, by the fakes of the plugins beside this one: they are imported by
// path, as their types need packages this plugin doesn't have.
import { cp, mkdir, realpath, symlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
	Question,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, raiseAsServer, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Browser,
	callAnswer,
	DESKTOP,
	ids,
	type OpenedPage,
	PHONE,
	SHOTS,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";

// biome-ignore lint/suspicious/noExplicitAny: the fakes of the plugins beside this one, whose types need packages it lacks.
type Fake = any;

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
export const at = (name: string) => join(PLUGINS, name);
export const GLASS = at("pi-glass-look");
export const LOOK = at("pi-ram4-look");
export const WIDE = { ...DESKTOP, width: 1440, height: 900 };
export { PHONE };

const { captainPage } = await import(at("pi-captains/test/issue-page.ts"));
const { APP, FLOCK, flockGithub } = await import(at("pi-captains/test/flock.ts"));
const { HISTORY, inside, outside } = await import(at("pi-whatsapp/test/world.ts"));
const post = await import(at("pi-mail/test/world.ts"));
const { mail } = await import(at("pi-mail/test/imap-server.ts"));

/** What the title bar and the rail hold on a full Pi: the limits of two providers, and three machines. */
async function crowd() {
	const limits = await import(at("pi-limits/test/world.ts"));
	const usage = await import(at("pi-machine-usage/test/world.ts"));
	const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
	const net = limits.answering({
		[limits.CLAUDE_TOKEN]: limits.signedIn,
		[limits.CLAUDE_USAGE]: () => ({
			body: {
				limits: [
					{ kind: "session", group: "session", percent: 86, resets_at: soon(2.4) },
					{ kind: "weekly_all", group: "weekly", percent: 18, resets_at: soon(76) },
				],
			},
		}),
	});
	return {
		plugins: [limits.ROOT, usage.ROOT, usage.MACHINES] as string[],
		fill: async (server: OpenedPage["server"], who: OpenedPage["as"], pi: WorkspaceId) => {
			await limits.signIn(server, who, pi, "anthropic", { method: "oauth", name: "Anthropic", answers: ["code"] });
			await limits.signIn(server, who, pi, "openai", { method: "api_key", name: "OpenAI", answers: ["sk-test"] });
			const small = { memory: 7_800, disk: 74_000 };
			for (const [name, says] of [
				["taller", () => ({ ...small, cpu: 42, left: 3_100, diskLeft: 21_000 })],
				["servidor-de-pruebas-largo", () => ({ ...small, cpu: 71, left: 330, diskLeft: 3_100 })],
				["notebook", "off"],
			])
				await usage.machine(server, who, pi, name, says);
		},
		end: () => net.stop(),
	};
}

const CODE = `\`\`\`ts
// Una sola cuenta para el carrito, el resumen y el mail
export function cuenta(lineas: readonly Linea[], cupon?: Cupon) {
	const bruto = lineas.reduce((total, linea) => total + linea.precio * linea.cantidad, 0);
	const rebaja = cupon === undefined ? 0 : Math.min(bruto, cupon.monto);
	return { total: bruto - rebaja, ahorro: rebaja };
}
\`\`\``;
/** An answer with all that a chat has: words, a list, a table, a link and code. */
export const ANSWER = `Revisé los tres lugares donde se calcula el total. El mail de confirmación tenía su propia cuenta, y ahí la rebaja del cupón se restaba dos veces.

| Dónde | Función | Resta la rebaja |
| --- | --- | --- |
| Carrito | \`total()\` | Una vez |
| Resumen del pedido | \`total()\` | Una vez |
| Mail de confirmación | \`totalMail()\` | Dos veces |

Ahora los tres usan la misma, y [acá está el cambio](https://repo.example/pr/41):

${CODE}

1. El total baja al sacar un producto.
2. El mail dice **cuánto se ahorró**.
`;

export type Dressed = Awaited<ReturnType<typeof dressed>>;

/** Opens that Pi, its page not shown yet. `plugins`: the folders beside Collies; `small`: only the chat, for speed. */
export async function dressed({
	viewport = WIDE,
	plugins = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail"), LOOK, GLASS],
	flock = [
		"Pago con tarjeta",
		"Migrar la base",
		"Carrito nuevo",
		"Probar el carrito",
		"Buscador",
		"Textos de la portada",
	],
	turns = 1,
	post: withPost = true,
	crowded = false,
}: {
	viewport?: Viewport;
	plugins?: readonly string[];
	flock?: readonly string[];
	/** How many times the long chat asks and is answered. */
	turns?: number;
	post?: boolean;
	/** The limits in the title bar and the machines in the rail too. */
	crowded?: boolean;
} = {}) {
	await mkdir(SHOTS, { recursive: true });
	const more = crowded ? await crowd() : undefined;
	const github = flockGithub();
	const phone = outside();
	const letters = await post.outside();
	const page = (await captainPage(viewport, [ANSWER], { repos: [APP] }, [
		...plugins,
		...(more?.plugins ?? []),
	])) as OpenedPage & {
		home: WorkspaceId;
		lead: (fn: (book: Fake, ctx: Ctx<PiRoamPrincipal>) => Promise<Fake>) => Promise<Fake>;
		limit: (limit: number) => Promise<void>;
	};
	const { browser, server } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await (await server.client(page.as, context)).root(
		async (ctx) => (await ctx.get(LocaleChoice, {})).choose("es", ctx),
		context,
	);
	await more?.fill(server, page.as, pi);
	if (flock.length > 0) {
		await page.lead((book, ctx) => book.refresh({ force: true }, ctx));
		await page.limit(20);
	}
	for (const [n, { name, script, role, issue, stop }] of FLOCK.filter((each: { name: string }) =>
		flock.includes(each.name),
	).entries()) {
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: page.as, script, name: `Faux ${n}` },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" };
		const asked = { name, brief: "Seguí con esto.", call: `flock-${n}`, model, role, issue };
		const { session } = await page.lead((book, ctx) => book.start(asked, ctx));
		if (stop) await page.lead((book, ctx) => book.stopCrew({ session }, ctx));
	}
	/** A session of nobody's flock: the long chat. */
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by: page.as,
			name: "Faux chat",
			script: [callAnswer("bash", { command: "echo 24 de 24" }), ANSWER],
		},
		context,
	);
	const chat = await asServer(async (ctx) => {
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const by = { kind: "person", person: page.as.person } as const;
		const made = { workspace: pi, name: "Total del carrito", input, by } as never;
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
	});
	if (withPost) {
		const w = await inside(server);
		await w.connect((connect: Fake, ctx: never) => connect.link({}, ctx));
		await w.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
		await phone.scan();
		await phone.emit("messaging-history.set", HISTORY());
		await w.mine((line: { state: string }) => line.state === "on", "linked");
		await letterbox(letters, server, pi);
		await asServer(async (ctx) =>
			raiseAsServer(
				await ctx.get(Things, {}),
				Question,
				{
					workspace: pi,
					input: { question: "¿Publico la versión 2.4 hoy o espera al lunes?", choices: ["Hoy", "El lunes"] },
					why: "Los checks pasaron",
					by: { kind: "agent", session: chat as never },
				},
				ctx,
			),
		);
	}
	const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const FIELD = "[data-composer-field] [contenteditable]";
	return {
		...{ page, browser, server, pi, chat, home: page.home, q, has, turns },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		press: async (selector: string) => {
			await has(selector);
			await browser.evaluate(`${q(selector)}.click()`);
		},
		/** This plugin as a person's own, installed and off: one the server starts with can't be turned off. */
		install: async () => {
			const own = (path: string) => !["node_modules", "test"].includes(basename(path));
			const to = join(server.userRoot, "pi-glass-look");
			await cp(GLASS, to, { recursive: true, filter: own });
			await mkdir(join(to, "node_modules"));
			const pi = "node_modules/@earendil-works";
			await symlink(await realpath(join(GLASS, pi)), join(to, pi));
			await server.apply(context);
		},
		/** Turns this plugin on or off as the Plugins page does. */
		turn: async (on: boolean) => {
			const answer: Fake = await asServer(async (ctx) =>
				(await server.host.registry(ServerRuntime, context)).value.plugins.change(
					{ kind: "switch", request: { plugins: ["ram4.glass"], on } } as never,
					ctx,
				),
			);
			if (answer.kind === "refused") throw new Error(JSON.stringify(answer));
		},
		/** The collie's screen: its chat, with its flock and its issues beside it. */
		collie: async () => {
			await page.open(`/at/w/${page.home}?app=${CodingApp}`);
			await has(FIELD);
			await has("[data-transcript-answer]");
		},
		/** The long chat, asked and answered `turns` times. */
		talk: async (times = turns) => {
			await page.open(`/at/w/${chat}?app=${CodingApp}`);
			await has(FIELD);
			for (let n = 1; n <= times; n += 1) {
				await browser.type(FIELD, n % 2 === 1 ? "¿Por qué no baja el total?" : "Que usen todos la misma cuenta.");
				// On a phone Enter is a new line.
				await browser.wait(`${q("[data-composer-send]:not([disabled], [data-disabled])")} !== null`);
				await browser.evaluate(`${q("[data-composer-send]")}.click()`);
				await browser.wait(`document.querySelectorAll("[data-transcript-answer-foot]").length >= ${n}`);
			}
		},
		inbox: async () => {
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await has("[data-inbox-open]");
			await browser.evaluate(`${q("[data-inbox-open]")}.click()`);
			await has("[data-inbox-row]");
		},
		/** Picks how much glass in the person's own Preferences: `amount` is its place in the list. */
		glass: async (amount: 0 | 1 | 2) => {
			const row = "[data-preference-choice='ram4.glass.amount']";
			await browser.evaluate(`${q("[data-account]")}.click()`);
			await has("[data-me-section='preferences']");
			await browser.evaluate(`${q("[data-me-section='preferences']")}.click()`);
			await has(row);
			await browser.evaluate(`${q(row)}.scrollIntoView({ block: "center" })`);
			await browser.evaluate(
				`(${q(row)}.matches("button, [role=combobox]") ? ${q(row)} : ${q(row)}.querySelector("button, [role=combobox]")).click()`,
			);
			await has("[role=option], [role=menuitemradio]");
			await browser.evaluate(`document.querySelectorAll("[role=option], [role=menuitemradio]")[${amount}].click()`);
			await browser.wait(`${q("[role=option], [role=menuitemradio]")} === null`);
		},
		shot: async (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		end: async () => {
			await page.close(context);
			await letters.close();
			phone.end();
			github.close();
			more?.end();
		},
	};
}

/** Two accounts and a morning like any: read and not, and what needs attention. */
async function letterbox(letters: Fake, server: OpenedPage["server"], pi: WorkspaceId): Promise<void> {
	const { icloud, gmail } = letters;
	const [mine, other] = ["nadie.de.prueba@icloud.com", "nadie.de.prueba@gmail.com"];
	const put = (
		box: Fake,
		from: string,
		subject: string,
		body: string,
		hours: number,
		flags: string[] = [],
		head = {},
	) =>
		box.arrive(
			mail(
				from,
				subject,
				body,
				{ To: box === icloud ? mine : other, ...head },
				new Date(Date.now() - hours * 3_600_000),
			),
			"INBOX",
			flags,
		);
	const seen = ["\\Seen"];
	const list = { "List-Unsubscribe": "<https://tienda.example/baja>" };
	put(
		icloud,
		"Lucía Paz <lucia.paz@cliente.example>",
		"Contrato 2027: falta tu visto",
		"Te paso el contrato corregido. ¿Lo podés mirar antes del viernes?\n\nCambié dos cosas: el plazo de entrega, que ahora son veinte días, y la cláusula de los envíos.\n\nUn abrazo,\nLucía",
		0.4,
	);
	put(
		gmail,
		"Banco Ejemplo <avisos@banco.example>",
		"Tu tarjeta vence el lunes",
		"Podés pagarla desde la app.",
		2.2,
		[],
		list,
	).labels.add("\\Important");
	put(
		gmail,
		"Tienda Ejemplo <novedades@tienda.example>",
		"Tu resumen de diciembre",
		"Gracias por comprar este año.",
		1.2,
		[],
		list,
	);
	put(
		gmail,
		"Repositorio <avisos@repo.example>",
		"[tienda] Los checks de la PR 41 pasaron",
		"Todos los checks terminaron bien.",
		1.6,
		seen,
		{ "Auto-Submitted": "auto-generated" },
	);
	put(
		icloud,
		"Taller Paz <info@tallerpaz.example>",
		"¿Cuánto sale una página?",
		"Buenas, vi el trabajo que hicieron para la panadería.",
		4,
	);
	put(gmail, "Marta Luna <marta@familia.example>", "Fotos del cumpleaños", "Te dejo las que salieron mejor.", 27, [
		...seen,
		"\\Flagged",
	]);
	put(
		icloud,
		"Acme Hosting <facturacion@acme.example>",
		"Tu factura de diciembre",
		"Adjuntamos la factura del mes.",
		29,
		seen,
	);
	put(
		gmail,
		"Boletín de Diseño <hola@boletin.example>",
		"Diez ideas para una lista que se lee sola",
		"El contraste primero, el color después.",
		50,
		[],
		list,
	);
	const w = await post.inside(server);
	for (const [kind, name, address, password] of [
		["icloud", "Estudio", mine, post.APP_PASSWORD],
		["gmail", "Personal", other, post.GOOGLE_PASSWORD],
	])
		await w.connect((connect: Fake, ctx: object) =>
			connect.password({ kind, name, address, password, others: [], from: pi }, ctx),
		);
	await w.mine(
		(all: readonly { state: string; filling: boolean }[]) =>
			all.length === 2 && all.every(({ state, filling }) => state === "on" && !filling),
		"both accounts",
	);
}

/** As most screens are: two pixels to one, and three on a phone. */
export const sharp = (browser: Browser, { width, height, phone }: Viewport, scale = phone ? 3 : 2) =>
	browser.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: phone });

// A page of a real Pi with the Inbox, the real WhatsApp and Mail over an invented phone and mail servers here, for the
// tests in a browser.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
	Question,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

export const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
export const at = (name: string) => join(PLUGINS, name);
/** Its types need Baileys', which this plugin doesn't have. */
export const { ANA, BRUNO, GROUP, HISTORY, inside, message, outside } = await import(
	join(PLUGINS, "pi-whatsapp/test/world.ts")
);
/** Mail's, the same way: iCloud and Gmail on this machine. */
export const post = await import(join(PLUGINS, "pi-mail/test/world.ts"));
export const { mail } = await import(join(PLUGINS, "pi-mail/test/imap-server.ts"));
export const WIDE = { ...DESKTOP, width: 1440 };
/** Each row, as drawn: its ground, what says that it isn't read, how far its name stands from the page, and its texts under 4.5 to 1 (WCAG 2.2). */
export const DRAWN = `(() => {
	const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const over = (color, under) => {
		paint.fillStyle = \`rgb(\${under.join(" ")})\`;
		paint.fillRect(0, 0, 1, 1);
		paint.fillStyle = color;
		paint.fillRect(0, 0, 1, 1);
		return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (rgb) => {
		const [r, g, b] = rgb.map((each) => each / 255).map((each) => (each <= 0.04045 ? each / 12.92 : ((each + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const contrast = (one, other) => {
		const [most, least] = [light(one), light(other)].sort((a, b) => b - a);
		return (most + 0.05) / (least + 0.05);
	};
	const groundOf = (element) => {
		const grounds = [];
		for (let at = element; at !== null; at = at.parentElement) grounds.unshift(getComputedStyle(at).backgroundColor);
		return grounds.reduce((under, color) => over(color, under), [255, 255, 255]);
	};
	const has = (each) => contrast(over(getComputedStyle(each).color, groundOf(each)), groundOf(each));
	return [...document.querySelectorAll("[data-inbox-row]")].filter((row) => row.checkVisibility()).map((row) => {
		const texts = [...row.querySelectorAll("span")].filter((each) => each.checkVisibility({ visibilityProperty: true }) && [...each.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== ""));
		const dot = row.querySelector("[data-inbox-dot]");
		return {
			row: row.dataset.inboxRow,
			level: row.ariaCurrent === "true" ? "open" : "waits" in row.dataset ? "attention" : "unread" in row.dataset ? "unread" : "read",
			ground: groundOf(row).join(),
			raised: contrast(groundOf(row), groundOf(row.closest("ul"))),
			name: Math.round(contrast(over(getComputedStyle(texts[0]).color, groundOf(row.closest("ul"))), groundOf(row.closest("ul"))) * 10) / 10,
			weight: getComputedStyle(texts[0]).fontWeight,
			dot: dot !== null && dot.checkVisibility() && dot.getBoundingClientRect().width > 4,
			waits: "waits" in row.dataset,
			faint: texts.flatMap((each) => (has(each) < 4.5 ? [each.textContent + " " + has(each).toFixed(2)] : [])),
		};
	});
})()`;
export type Drawn = {
	row: string;
	level: string;
	ground: string;
	raised: number;
	name: number;
	weight: string;
	dot: boolean;
	waits: boolean;
	faint: string[];
};
export const fits = "document.documentElement.scrollWidth <= innerWidth";
export const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
/** As an entry or among the things of the tree. */
export const WHATSAPP_IN_BAR = `[...document.querySelectorAll("[data-coding-rail] [data-wa-icon]")].some((each) => each.checkVisibility())`;
export const MAIL_IN_BAR = `[...document.querySelectorAll("[data-coding-rail] [data-mail-icon]")].some((each) => each.checkVisibility())`;
export const PI_BUTTON = "[data-coding-rail-foot] [data-coding-inbox-entry]";

export async function start(plugins: readonly string[], language: "es" | "en" = "es") {
	await mkdir(SHOTS, { recursive: true });
	const out = outside();
	const letters = await post.outside();
	const page = await openPage(
		{ plugins: [...plugins, TEST_MODEL_PROVIDER], as: owner, viewport: WIDE, colorScheme: "dark" },
		context,
	);
	const { browser, server } = page;
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source:
			"const e=console.error;console.error=(...a)=>e(...a.map((x)=>x?.error?(x.error.stack??JSON.stringify(x.error))+' '+String(x.error.cause??''):x instanceof Error?x.stack+' '+String(x.cause??''):typeof x==='object'?JSON.stringify(x):x))",
	});
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(server, { workspace: pi, by: page.as }, context);
	const session = await asServer(async (ctx) => {
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const by = { kind: "person", person: page.as.person } as const;
		const made = { workspace: pi, name: "Collie Web", input, by } as never;
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
	});
	await (await server.client(page.as, context)).root(
		async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
		context,
	);
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const seen = (selector: string, is = true) => browser.wait(`(${q(selector)}?.checkVisibility() ?? false) === ${is}`);
	return {
		...{ out, letters, page, browser, server, pi, provider, asServer, has, seen },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		press: async (selector: string) => {
			await has(selector);
			await browser.evaluate(`${q(selector)}.click()`);
		},
		/** What is chosen to look for something: its buttons are out of sight until they are asked for. */
		choose: async (selector: string) => {
			if (await browser.evaluate(`${q("[data-inbox-filters]")} === null`))
				await browser.evaluate(`${q("[data-inbox-filter]")}.click()`);
			await has(selector);
			await browser.evaluate(`${q(selector)}.click()`);
		},
		unfilter: async () => {
			await has("[data-inbox-unfilter]");
			await browser.evaluate(`${q("[data-inbox-unfilter]")}.click()`);
			await browser.wait(`${q("[data-inbox-filtered]")} === null && ${q("[data-inbox-filters]")} === null`);
		},
		waits: (count: number) => browser.wait(`(${q("[data-inbox-waits]")}?.dataset.inboxWaits ?? "0") === "${count}"`),
		count: (count: number) => browser.wait(`document.querySelectorAll("[data-inbox-row]").length === ${count}`),
		shot: async (name: string, over = "[data-inbox-board]") => {
			await browser.evaluate("document.activeElement?.blur()");
			await browser.settled(over);
			await browser.screenshot(join(SHOTS, `${name}.png`));
		},
		fill: (selector: string, value: string) =>
			browser.evaluate(`(() => {
				const field = ${q(selector)};
				const kind = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
				Object.getOwnPropertyDescriptor(kind.prototype, "value").set.call(field, ${JSON.stringify(value)});
				field.dispatchEvent(new Event("input", { bubbles: true }));
			})()`),
		home: async () => {
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await has("[data-coding-rail-foot]");
		},
		open: async () => {
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await has("[data-inbox-open]");
			await browser.evaluate(`${q("[data-inbox-open]")}.click()`);
			await has("[data-inbox-list]");
		},
		ask: (question: string, choices: string[], why: string) =>
			asServer(async (ctx) =>
				raiseAsServer(
					await ctx.get(Things, {}),
					Question,
					{ workspace: pi, input: { question, choices }, why, by: { kind: "agent", session: session as never } },
					ctx,
				),
			),
		link: async (history: () => object = HISTORY) => {
			const w = await inside(server);
			await w.connect((connect: never, ctx: never) =>
				(connect as { link: (...args: object[]) => unknown }).link({}, ctx),
			);
			await w.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
			await out.scan();
			await out.emit("messaging-history.set", history());
			await w.mine((line: { state: string }) => line.state === "on", "linked");
		},
		/** Two accounts, with who waits and who doesn't. */
		accounts: async () => {
			const { icloud, gmail } = letters;
			const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
			const to = { To: "nadie.de.prueba@icloud.com" };
			icloud.arrive(
				mail("Lucía Paz <lucia@cliente.example>", "Contrato: falta tu visto", "¿Lo pudiste ver?", to, ago(2)),
			);
			const html = { "Content-Type": "text/html; charset=utf-8", To: "nadie.de.prueba@gmail.com" };
			const shop =
				'<p>Gracias. <a href="https://tienda.example/pedidos">Tus pedidos</a></p><img src="https://tienda.example/a.png" width="120" height="60">';
			const list = { ...html, "List-Unsubscribe": "<https://tienda.example/baja>" };
			gmail.arrive(mail("Tienda Ejemplo <novedades@tienda.example>", "Tu resumen de diciembre", shop, list, ago(1)));
			gmail.arrive(
				mail(
					"Bruno Paz <bruno@taller.example>",
					"Para que sepas",
					"Va copia.",
					{ To: "otra@x.example", Cc: "nadie.de.prueba@gmail.com" },
					ago(3),
				),
			);
			icloud.arrive(mail("Taller Paz <info@tallerpaz.example>", "¿Cuánto sale una página?", "Buenas.", to, ago(4)));
			for (let n = 0; n < 3; n += 1)
				icloud.arrive(mail("Acme <facturacion@acme.example>", `Tu factura ${n}`, "Adjunta.", to, ago(5 + n / 100)));
			const w = await post.inside(server);
			for (const [kind, name, address, password] of [
				["icloud", "Estudio", "nadie.de.prueba@icloud.com", post.APP_PASSWORD],
				["gmail", "Personal", "nadie.de.prueba@gmail.com", post.GOOGLE_PASSWORD],
			])
				await w.connect((connect: { password: (...all: object[]) => Promise<{ kind: string }> }, ctx: object) =>
					connect.password({ kind, name, address, password, others: [], from: pi }, ctx),
				);
			await w.mine(
				(all: readonly { state: string; filling: boolean; unread: number }[]) =>
					all.length === 2 && all.every(({ state, filling, unread }) => state === "on" && !filling && unread > 0),
				"both accounts",
			);
			return w;
		},
		/** A morning like any: read and not, waiting and not, of the three. `chats` first, with `link`. */
		morning: async () => {
			const { icloud, gmail } = letters;
			const [mine, other] = ["nadie.de.prueba@icloud.com", "nadie.de.prueba@gmail.com"];
			const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
			const seen = ["\\Seen"];
			const put = (
				box: { arrive: (...all: unknown[]) => { labels: Set<string>; flags: Set<string> } },
				[from, subject, body]: readonly [string, string, string],
				hours: number,
				{ flags = [] as string[], head = {} as Record<string, string> } = {},
			) =>
				box.arrive(
					mail(from, subject, body, { To: box === icloud ? mine : other, ...head }, ago(hours)),
					"INBOX",
					flags,
				);
			const paper = (name: string, text: string) => ({
				head: { "Content-Type": 'multipart/mixed; boundary="m"' },
				body: ["--m", "Content-Type: text/plain; charset=utf-8", "", text, "--m", "Content-Type: application/pdf"]
					.concat(["Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${name}"`, ""])
					.concat([Buffer.from("contenido").toString("base64"), "--m--", ""])
					.join("\r\n"),
			});
			const contract = paper(
				"contrato-2027.pdf",
				"Te paso el contrato corregido. ¿Lo podés mirar antes del viernes?",
			);
			put(icloud, ["Lucía Paz <lucia.paz@cliente.example>", "Contrato 2027: falta tu visto", contract.body], 0.4, {
				head: contract.head,
			});
			const list = { "List-Unsubscribe": "<https://tienda.example/baja>" };
			// A bulletin by its headers, which Gmail marks; and somebody who answers.
			put(
				gmail,
				["Banco Ejemplo <avisos@banco.example>", "Tu tarjeta vence el lunes", "Podés pagarla desde la app."],
				2.2,
				{
					head: list,
				},
			).labels.add("\\Important");
			const mine2 = mail(
				"Nadie <hola@estudio.example>",
				"¿Seguimos con la segunda etapa?",
				"¿Cómo venís?",
				{ To: "martin.suarez@obra.example" },
				ago(20),
			);
			icloud.arrive(mine2, icloud.boxes.find(({ use }: { use: string }) => use === "\\Sent").name, seen);
			put(
				icloud,
				[
					"Martín Suárez <martin.suarez@obra.example>",
					"Re: ¿Seguimos con la segunda etapa?",
					"Tengo el presupuesto aprobado, me falta tu fecha de inicio.",
				],
				3,
				{
					head: { To: "hola@estudio.example", References: /Message-ID: (<[^>]+>)/.exec(mine2)![1]! },
				},
			);
			put(
				gmail,
				[
					"Tienda Ejemplo <novedades@tienda.example>",
					"Tu resumen de diciembre",
					"Gracias por comprar este año. Mirá lo que viene en enero.",
				],
				1.2,
				{ head: list },
			);
			put(
				gmail,
				[
					"Repositorio <avisos@repo.example>",
					"[app] Los checks de la PR 57 pasaron",
					"Todos los checks terminaron bien.",
				],
				1.6,
				{ flags: seen, head: { "Auto-Submitted": "auto-generated" } },
			);
			put(
				icloud,
				[
					"Taller Paz <info@tallerpaz.example>",
					"¿Cuánto sale una página?",
					"Buenas, vi el trabajo que hicieron para la panadería.",
				],
				4,
			);
			put(
				gmail,
				["Marta Luna <marta@familia.example>", "Fotos del cumpleaños", "Te dejo las que salieron mejor."],
				27,
				{ flags: [...seen, "\\Flagged"] },
			).labels.add("Familia");
			const bill = paper("factura-0012.pdf", "Adjuntamos la factura del mes.");
			put(icloud, ["Acme Hosting <facturacion@acme.example>", "Tu factura de diciembre", bill.body], 29, {
				flags: seen,
				head: { ...bill.head, "Auto-Submitted": "auto-generated" },
			});
			put(
				icloud,
				[
					"Bruno Sosa <bruno.sosa@taller.example>",
					"Para que sepas: cambio de horario",
					"Va copia, no hace falta que hagas nada.",
				],
				31,
				{ flags: seen, head: { To: "otra@x.example", Cc: mine } },
			);
			put(
				gmail,
				[
					"Boletín de Diseño <hola@boletin.example>",
					"Diez ideas para una lista que se lee sola",
					"El contraste primero, el color después.",
				],
				50,
				{ head: list },
			);
			const w = await post.inside(server);
			for (const [kind, name, address, password, others] of [
				["icloud", "Estudio", mine, post.APP_PASSWORD, ["hola@estudio.example"]],
				["gmail", "Personal", other, post.GOOGLE_PASSWORD, []],
			])
				await w.connect((connect: { password: (...all: object[]) => Promise<{ kind: string }> }, ctx: object) =>
					connect.password({ kind, name, address, password, others, from: pi }, ctx),
				);
			await w.mine(
				(all: readonly { state: string; filling: boolean; unread: number }[]) =>
					all.length === 2 && all.every(({ state, filling, unread }) => state === "on" && !filling && unread > 0),
				"both accounts",
			);
		},
		end: async () => {
			await page.close(context);
			await letters.close();
			out.end();
		},
	};
}
/** The plugin's files, as in a folder of a person's plugins. */
export function copied(to: string): void {
	cpSync(at("pi-inbox"), to, {
		recursive: true,
		filter: (path) => !["node_modules", "test"].includes(basename(path)),
	});
	mkdirSync(join(to, "node_modules"));
	symlinkSync(
		realpathSync(join(at("pi-inbox"), "node_modules/@earendil-works")),
		join(to, "node_modules/@earendil-works"),
	);
}
export type Started = Awaited<ReturnType<typeof start>>;
/** `fn`, with a picture of how it was if it fails. */
export async function during(p: Started, fn: () => Promise<void>): Promise<void> {
	try {
		await fn();
		// Of a plugin that isn't installed, Chord says once in the console that nobody serves it: nothing else notices.
		const known =
			/"unbound_long","waitingFor":"registry ram4\.(?:captains|automations|limits|agent-access|github-prs)\.source"/;
		assert.deepEqual(
			p.browser.errors.filter((each) => !known.test(each)),
			[],
		);
	} catch (error) {
		await p.browser.screenshot(join(SHOTS, "fallo.png")).catch(() => undefined);
		console.log(p.browser.errors, p.out.heard.slice(-2));
		throw error;
	} finally {
		await p.end();
	}
}
export const ALL = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail"), at("pi-ram4-look")];

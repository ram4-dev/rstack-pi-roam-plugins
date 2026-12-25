// The Inbox in a real browser, over the real WhatsApp plugin with an invented phone, and the test Pi's own requests:
// npm run test:browser, with CHROMIUM_BIN; pictures go to PI_ROAM_SHOTS. In RAM4 look.
import assert from "node:assert/strict";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
	Question,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, raiseAsServer, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const at = (name: string) => join(PLUGINS, name);
/** Its types need Baileys', which this plugin doesn't have. */
const { ANA, GROUP, HISTORY, inside, message, outside } = await import(join(PLUGINS, "pi-whatsapp/test/world.ts"));
/** Mail's, the same way: iCloud and Gmail on this machine. */
const post = await import(join(PLUGINS, "pi-mail/test/world.ts"));
const { mail } = await import(join(PLUGINS, "pi-mail/test/imap-server.ts"));
const WIDE = { ...DESKTOP, width: 1440 };
const fits = "document.documentElement.scrollWidth <= innerWidth";
const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
/** As an entry or among the things of the tree. */
const WHATSAPP_IN_BAR = `[...document.querySelectorAll("[data-coding-rail] [data-wa-icon]")].some((each) => each.checkVisibility())`;
const MAIL_IN_BAR = `[...document.querySelectorAll("[data-coding-rail] [data-mail-icon]")].some((each) => each.checkVisibility())`;
const PI_BUTTON = "[data-coding-rail-foot] [data-coding-inbox-entry]";

async function start(plugins: readonly string[], language: "es" | "en" = "es") {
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
			"const e=console.error;console.error=(...a)=>e(...a.map((x)=>x?.error?String(x.error.stack??x.error)+' '+String(x.error.cause??''):x))",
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
		...{ out, letters, page, browser, server, pi, asServer, has, seen },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		press: async (selector: string) => {
			await has(selector);
			await browser.evaluate(`${q(selector)}.click()`);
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
		link: async () => {
			const w = await inside(server);
			await w.connect((connect: never, ctx: never) =>
				(connect as { link: (...args: object[]) => unknown }).link({}, ctx),
			);
			await w.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
			await out.scan();
			await out.emit("messaging-history.set", HISTORY());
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
				icloud.arrive(mail("Acme <facturacion@acme.example>", `Tu factura ${n}`, "Adjunta.", to, ago(5 + n)));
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
		end: async () => {
			await page.close(context);
			await letters.close();
			out.end();
		},
	};
}
/** The plugin's files, as in a folder of a person's plugins. */
function copied(to: string): void {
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
type Started = Awaited<ReturnType<typeof start>>;
/** `fn`, with a picture of how it was if it fails. */
async function during(p: Started, fn: () => Promise<void>): Promise<void> {
	try {
		await fn();
		assert.deepEqual(p.browser.errors, []);
	} catch (error) {
		await p.browser.screenshot(join(SHOTS, "fallo.png")).catch(() => undefined);
		console.log(p.browser.errors, p.out.heard.slice(-2));
		throw error;
	} finally {
		await p.end();
	}
}
const ALL = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail"), at("pi-ram4-look")];

for (const language of ["es", "en"] as const)
	it(`one list for all there is (${language})`, { skip: BROWSER_SKIP }, async () => {
		const p = await start(ALL, language);
		const shot = (name: string, over?: string) => p.shot(`${language}-${name}`, over);
		await during(p, async () => {
			await p.link();
			await p.ask("¿Publico la versión 2.4 hoy o espera al lunes?", ["Hoy", "El lunes"], "Los checks pasaron");
			await p.home();
			// One number: Ana, and the collie. WhatsApp has no entry, nor Pi's button; Mail, with no account yet, does.
			await p.waits(2);
			await p.seen(PI_BUTTON, false);
			await p.browser.wait(`${WHATSAPP_IN_BAR} === false`);
			await p.seen("[data-mail-open]");
			await p.open();
			await p.count(3);
			await p.has("[data-inbox-off=mail] [data-inbox-home]");
			await shot("01-todo");
			await p.press("[data-inbox-view=waits]");
			await p.count(2);
			await shot("02-te-esperan");

			// A chat: in sight, and nobody told. Answered from here, by where it says.
			await p.press("[data-inbox-row='Ana Ríos']");
			await p.has("[data-wa-chat='Ana Ríos']");
			await p.has("[data-wa-untold]");
			await p.browser.wait(`${q("[data-inbox-via=whatsapp]")}.innerText.includes("+5491100000000")`);
			await shot("03-chat");
			assert.deepEqual(p.out.read, []);
			await p.fill("[data-wa-write]", "Hoy lo tenés");
			await p.browser.wait(`${q("[data-wa-send]")}.disabled === false`);
			await p.press("[data-wa-send]");
			await p.waits(1);
			assert.deepEqual(p.out.sent, [{ to: ANA, text: "Hoy lo tenés" }]);

			// What the collie asks: Pi's own form.
			await p.press("[data-inbox-row^='¿Publico']");
			await p.has("[data-inbox-request]");
			await p.browser.wait(`${q("[data-inbox-request] :is([role=radio], input[type=radio])")} !== null`);
			await shot("04-pedido");
			await p.press("[data-inbox-request] :is([role=radio], input[type=radio])");
			const send = `[...document.querySelectorAll("[data-inbox-request] button")].find((each) => /^(Enviar|Submit)$/.test(each.innerText.trim()))`;
			await p.browser.wait(`${send} !== undefined && !${send}.disabled`);
			await p.browser.evaluate(`${send}.click()`);
			await p.waits(0);
			await p.has("[data-inbox-empty]");
			await p.ask("¿Borro la rama vieja?", ["Sí", "No"], "Ya está en main");
			await p.waits(1);

			// Done with from the list, and taken back.
			await p.press("[data-inbox-view=all]");
			await p.has("[data-inbox-row='Ana Ríos']");
			await p.browser.evaluate(
				`${q("[data-inbox-row='Ana Ríos']")}.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))`,
			);
			await p.has("[data-inbox-act=mute]");
			await p.press("[data-inbox-act=mute]");
			await p.has("[data-inbox-note=mute]");
			assert.deepEqual(p.out.changed.at(-1), { chat: ANA, what: { mute: -1 } });
			await p.press("[data-inbox-undo]");
			await p.gone("[data-inbox-note]");
			assert.deepEqual(p.out.changed.at(-1), { chat: ANA, what: { mute: null } });

			await p.fill("[data-inbox-search]", "carbon");
			await p.has("[data-inbox-row='Asado del sábado']");
			await p.count(1);
			await p.press("[data-inbox-row='Asado del sábado']");
			await p.has("[data-wa-item=G1][data-sought]");
			await shot("05-buscar");
			await p.fill("[data-inbox-search]", "");

			// The filter used last is there on the next page.
			await p.press("[data-inbox-service=whatsapp]");
			await p.press("[data-inbox-view=unread]");
			await p.count(1);
			await new Promise((resolve) => setTimeout(resolve, 500));
			await p.open();
			await p.has("[data-inbox-service=whatsapp][aria-pressed=true]");
			await p.count(1);
			await p.press("[data-inbox-view=all]");
			await p.press("[data-inbox-service=whatsapp]");

			// Pi's own Inbox is one press away, with its button while it is open.
			await p.press("[data-inbox-service=agents]");
			await p.count(1);
			await p.press("[data-inbox-pi]");
			await p.has("[data-coding-inbox]");
			await p.seen(PI_BUTTON);
			await p.open();
			await p.has("[data-inbox-service=agents][aria-pressed=true]");
			await p.press("[data-inbox-service=agents]");

			// WhatsApp without a connection, and then unlinked: said, its entry back to put it right, and the rest goes on.
			await p.out.close(408);
			await p.has("[data-inbox-trouble=whatsapp]");
			await p.has("[data-inbox-row='Ana Ríos']");
			await p.out.emit("connection.update", { connection: "open" });
			await p.gone("[data-inbox-trouble]");
			await p.out.close(401);
			await p.has("[data-inbox-trouble=whatsapp]");
			await p.seen("[data-wa-open]");
			await p.has("[data-inbox-row^='¿Borro']");
			await shot("06-whatsapp-desvinculado");
		});
	});

it("the three together: mail opens, and is put away, as in Mail", { skip: BROWSER_SKIP }, async () => {
	const p = await start(ALL);
	await during(p, async () => {
		await p.link();
		await p.accounts();
		await p.ask("¿Publico la versión 2.4 hoy o espera al lunes?", ["Hoy", "El lunes"], "Los checks pasaron");
		await p.home();
		// Lucía, Ana and the collie: neither the shop, nor a copy, nor invoices, nor who may not be a person.
		await p.waits(3);
		await p.browser.wait(`${MAIL_IN_BAR} === false && ${WHATSAPP_IN_BAR} === false`);
		await p.open();
		await p.count(10);
		await p.gone("[data-inbox-apart]");
		await p.gone("[data-inbox-off]");
		await p.browser.wait(`document.body.innerText.includes("¿Lo pudiste ver?")`);
		await p.shot("es-10-tres-juntos");
		await p.press("[data-inbox-view=waits]");
		await p.count(4);
		// Folded under them, the first contact that nobody can be sure of.
		await p.has("[data-inbox-firsts='1']");
		const folded = `${q("[data-inbox-firsts] [data-inbox-row]")}.checkVisibility()`;
		assert.equal(await p.browser.evaluate(folded), false);
		await p.press("[data-inbox-firsts] summary");
		assert.equal(await p.browser.evaluate(folded), true);
		await p.shot("es-11-tres-te-esperan");
		await p.press("[data-inbox-view=unread]");
		await p.has("[data-inbox-row^='Tu resumen']");
		await p.press("[data-inbox-view=all]");

		// Opened, it is read there, as from Mail; nothing else changes, and it still waits.
		const flags = () => p.letters.icloud.box("INBOX").mails.map((each: { flags: Set<string> }) => [...each.flags]);
		assert.ok(flags().every((each: string[]) => each.length === 0));
		await p.press("[data-inbox-row^='Contrato']");
		await p.has("[data-mail-thread^=Contrato] [data-mail-body=text]");
		await p.browser.wait(`${q("[data-inbox-via=mail]")}.innerText.includes("todavía no envía")`);
		await p.shot("es-12-mail-abierto");
		for (let tries = 0; tries < 100 && flags()[0]!.length === 0; tries += 1)
			await new Promise((resolve) => setTimeout(resolve, 50));
		assert.deepEqual(flags().flat(), ["\\Seen"]);
		await p.waits(3);

		// HTML in its frame, with its pictures brought by Pi and its links.
		assert.equal(p.letters.seen.filter((each: string) => each.startsWith("tienda")).length, 0);
		await p.press("[data-inbox-row^='Tu resumen']");
		await p.has("[data-mail-frame]");
		await p.browser.wait(`${q("[data-mail-frame]")}.src.includes("/all")`);
		assert.equal(await p.browser.evaluate(`${q("[data-mail-frame]")}.contentDocument`), null, "an origin of its own");
		assert.deepEqual(
			p.letters.seen.filter((each: string) => each.startsWith("tienda")),
			["tienda.example/a.png"],
		);

		// Put aside; archived from its own buttons, and back.
		await p.press("[data-inbox-row^='Contrato']");
		await p.has("[data-mail-thread^=Contrato] [data-mail-act=done]");
		await p.press("[data-mail-act=done]");
		await p.waits(2);
		await p.press("[data-mail-act=archive]");
		await p.has("[data-mail-note=archived] [data-mail-undo]");
		await p.count(9);
		await p.press("[data-mail-undo]");
		await p.has("[data-mail-thread^=Contrato]");
		await p.count(10);
		// From the list, too.
		await p.browser.evaluate(
			`${q("[data-inbox-row^='Tu resumen']")}.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))`,
		);
		await p.press("li:has(> [data-inbox-row^='Tu resumen']) [data-inbox-act=trash]");
		await p.has("[data-inbox-note=trash]");
		await p.count(9);
		await p.press("[data-inbox-undo]");
		await p.count(10);
		// A sender that never waits: said once, for all of theirs; and taken back.
		await p.has("[data-inbox-row^='¿Cuánto'] [data-inbox-first]");
		await p.browser.evaluate(
			`${q("[data-inbox-row^='¿Cuánto']")}.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))`,
		);
		await p.press("li:has([data-inbox-row^='¿Cuánto']) [data-inbox-act=done]");
		await p.has("[data-inbox-quiet]");
		await p.shot("es-16-nunca-espera");
		await p.press("[data-inbox-quiet]");
		await p.has("[data-inbox-note=quiet]");
		await p.gone("[data-inbox-first]");
		await p.press("[data-inbox-row^='¿Cuánto']");
		await p.has("[data-mail-sender=quiet]");
		await p.press("[data-mail-quiet=off]");
		await p.gone("[data-mail-sender]");
		await p.fill("[data-inbox-search]", "presupuesto");
		await p.count(1);
		await p.fill("[data-inbox-search]", "contrato");
		await p.has("[data-inbox-row^='Contrato']");
		await p.fill("[data-inbox-search]", "");

		// She writes again.
		const { icloud, gmail } = p.letters;
		gmail.arrive(
			mail("Lucía Paz <lucia@cliente.example>", "Otra cosa", "¿Seguimos el lunes?", {
				To: "nadie.de.prueba@gmail.com",
			}),
		);
		await p.waits(3);

		// On a phone.
		await p.browser.size(PHONE);
		await p.open();
		await p.count(11);
		assert.ok(await p.browser.evaluate(fits), "the list fits");
		await p.shot("es-13-celular-tres", "[data-inbox-search]");
		await p.press("[data-inbox-row='Otra cosa']");
		await p.has("[data-mail-thread='Otra cosa'] [data-mail-body=text]");
		assert.ok(await p.browser.evaluate(fits), "a mail fits");
		await p.shot("es-14-celular-mail", "[data-inbox-conversation]");
		await p.browser.size(WIDE);

		// An account that needs its person: said, its entry back, and the rest goes on.
		icloud.state.signIn = () => "NO [AUTHENTICATIONFAILED] Authentication Failed";
		icloud.cutAll();
		await p.open();
		await p.has("[data-inbox-trouble=mail]");
		await p.browser.wait(`${MAIL_IN_BAR} === true`);
		await p.has("[data-mail-rail] [data-mail-asks]");
		await p.has("[data-inbox-row='Otra cosa']");
		await p.has("[data-inbox-row='Ana Ríos']");
		await p.shot("es-15-correo-te-necesita");
	});
});

it("on a phone", { skip: BROWSER_SKIP }, async () => {
	const p = await start(ALL);
	await during(p, async () => {
		await p.link();
		await p.out.arrive(message(GROUP, "Llevo el pan", { who: ANA }));
		await p.ask("¿Publico la versión 2.4 hoy o espera al lunes?", ["Hoy", "El lunes"], "Los checks pasaron");
		await p.browser.size(PHONE);
		await p.open();
		await p.count(3);
		assert.ok(await p.browser.evaluate(fits), "the list fits");
		await p.shot("es-07-celular-todo", "[data-inbox-search]");
		await p.press("[data-inbox-row='Ana Ríos']");
		await p.has("[data-wa-chat]");
		assert.ok(await p.browser.evaluate(fits), "a chat fits");
		const seen = `(() => {
			const box = ${q("[data-inbox-via] span")}.getBoundingClientRect();
			return [box.top + 2, box.bottom - 2].every((y) => document.elementFromPoint(box.left + 4, y)?.closest("[data-inbox-via]") != null);
		})()`;
		await p.browser.wait(seen);
		await p.shot("es-08-celular-chat", "[data-inbox-conversation]");
		await p.press("[data-inbox-back]");
		await p.has("[data-inbox-row^='¿Publico']");
		await p.press("[data-inbox-row^='¿Publico']");
		await p.has("[data-inbox-request]");
		assert.ok(await p.browser.evaluate(fits), "a request fits");
	});
});

it("comes off; on, and off again, all is as it was", { skip: BROWSER_SKIP }, async () => {
	// As a person's own plugin: those of `start` can't be turned off.
	const p = await start(ALL.slice(1));
	await during(p, async () => {
		copied(join(p.server.userRoot, "pi-inbox"));
		await p.server.apply(context);
		await p.link();
		await p.accounts();
		await p.ask("¿Sigo?", ["Sí", "No"], "Falta poco");
		await p.home();
		const before = async () => {
			await p.gone("[data-inbox-rail]");
			await p.seen("[data-wa-open]");
			await p.seen("[data-mail-open]");
			await p.seen(PI_BUTTON);
			await p.has(`${PI_BUTTON} [data-coding-inbox-badge]`);
		};
		await before();
		await p.browser.evaluate("window.sinRecargar = true");
		const turn = (on: boolean) =>
			p.asServer(async (ctx) => {
				const { plugins } = await p.server.host.registry(ServerRuntime, context).then((runtime) => runtime.value);
				const answer = await plugins.change({ kind: "switch", request: { plugins: ["ram4.inbox"], on } }, ctx);
				assert.ok(!JSON.stringify(answer).includes("refused"), JSON.stringify(answer));
			});
		for (let times = 0; times < 2; times += 1) {
			await turn(true);
			await p.waits(3);
			await p.seen(PI_BUTTON, false);
			await p.browser.wait(`${WHATSAPP_IN_BAR} === false`);
			await p.browser.wait(`${MAIL_IN_BAR} === false`);
			await turn(false);
			await before();
		}
		await p.shot("es-09-apagado", "[data-coding-rail-foot]");
		assert.equal(await p.browser.evaluate("window.sinRecargar"), true);
	});
});

// Pi changes, or this has a mistake: each way of failing, put into a copy of the plugin.
for (const [what, file, from, to] of [
	[
		"can't be asked for",
		"agents.tsx",
		"await held.plain.count({}, ctx)",
		"await Promise.reject(new Error('changed'))",
	],
	[
		"fail to be followed",
		"agents.tsx",
		"const revision =",
		"if (Date.now() > 0) throw new Error('changed');\n\tconst revision =",
	],
	["come short", "agents.tsx", "page.rows.map(rowOf)", "page.rows.slice(1).map(rowOf)"],
	[
		"can't be drawn",
		"agents.tsx",
		"const state = useRequest(id as RequestId);",
		"const state = useRequest(id as RequestId);\n\tif (Date.now() > 0) throw new Error('changed');",
	],
	[
		"have the whole entry fail",
		"rail.tsx",
		"const waits = waiting(answers);",
		"if (Date.now() > 0) throw new Error('changed');\n\tconst waits = waiting(answers);",
	],
] as const)
	it(`when requests ${what}, Pi's own button is there`, { skip: BROWSER_SKIP }, async () => {
		const work = mkdtempSync(join(tmpdir(), "inbox-"));
		const copy = join(work, "pi-inbox");
		copied(copy);
		const text = readFileSync(join(copy, file), "utf8");
		assert.ok(text.includes(from), from);
		writeFileSync(join(copy, file), text.replace(from, to));
		const p = await start([copy, at("pi-whatsapp")]);
		try {
			await p.link();
			await p.ask("¿Sigo?", ["Sí", "No"], "Falta poco");
			await p.home();
			if (what === "can't be drawn") {
				await p.open();
				await p.has("[data-inbox-row='¿Sigo?']");
				await p.press("[data-inbox-row='¿Sigo?']");
				await p.has("[data-inbox-failed=agents] [data-inbox-pi]");
			}
			await p.seen(PI_BUTTON);
			await p.has(`${PI_BUTTON} [data-coding-inbox-badge]`);
			if (what === "have the whole entry fail") await p.seen("[data-wa-open]");
			else {
				await p.open();
				await p.has("[data-inbox-row='Ana Ríos']");
			}
			await p.browser.evaluate(`${q(PI_BUTTON)}.click()`);
			await p.browser.wait(`${q("[data-coding-inbox]")}?.innerText.includes("¿Sigo?") === true`);
		} catch (error) {
			await p.browser.screenshot(join(SHOTS, "fallo.png")).catch(() => undefined);
			console.log(p.browser.errors);
			throw error;
		} finally {
			await p.end();
			rmSync(work, { recursive: true, force: true });
		}
	});

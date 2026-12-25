// The section in a real browser, dark, over invented accounts on this machine: npm run test:browser, with CHROMIUM_BIN;
// pictures go to PI_ROAM_SHOTS. BESIDE: other plugins' folders, comma-separated.
import assert from "node:assert/strict";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { HOSTILE } from "./hostile.ts";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, CLIENT, GOOGLE_PASSWORD, inside, outside, ROOT } from "./world.ts";

/** Each text of the first row not read whose contrast, as drawn, is under 4.5 (WCAG 2.2). */
const FAINT = `(() => {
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
	return [...document.querySelectorAll("[data-mail-row][data-unread] span")]
		.filter((each) => each.checkVisibility({ visibilityProperty: true }) && [...each.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== ""))
		.flatMap((each) => {
			const grounds = [];
			for (let at = each; at !== null; at = at.parentElement) grounds.unshift(getComputedStyle(at).backgroundColor);
			const ground = grounds.reduce((under, color) => over(color, under), [255, 255, 255]);
			const [one, other] = [light(over(getComputedStyle(each).color, ground)), light(ground)].sort((a, b) => b - a);
			const has = (one + 0.05) / (other + 0.05);
			(window.measured ??= []).push([each.textContent, has]);
			return has < 4.5 ? [each.textContent + " " + has.toFixed(2)] : [];
		});
})()`;
const BESIDE = (process.env.BESIDE ?? "").split(",").filter((each) => each !== "");
const fits = "document.documentElement.scrollWidth <= innerWidth";
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const html = { "Content-Type": "text/html; charset=utf-8", To: "nadie.de.prueba@gmail.com" };
const withFile = (name: string, text: string) => ({
	head: { "Content-Type": 'multipart/mixed; boundary="m"' },
	body: [
		...["--m", "Content-Type: text/plain; charset=utf-8", "", text, "--m", "Content-Type: application/octet-stream"],
		...["Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${name}"`, ""],
		...[Buffer.from("contenido").toString("base64"), "--m--", ""],
	].join("\r\n"),
});

for (const language of ["es", "en"] as const)
	it(`connects, reads and acts (${language})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		const out = await outside();
		const { gmail, icloud } = out;
		const file = withFile(
			"../../contrato-2027.pdf",
			"Hola Nadie:\n\nTe paso el contrato de soporte para 2027. ¿Lo ves?",
		);
		const contract = mail(
			"Ana Ríos <ana@cliente.example>",
			"Contrato de soporte: falta tu visto",
			file.body,
			{
				...{ ...file.head, To: "Estudio <hola@estudio.example>" },
			},
			ago(30),
		);
		const root = /Message-ID: (<[^>]+>)/.exec(contract)![1]!;
		icloud.arrive(contract, "INBOX", ["\\Seen"]);
		const answer =
			"Nadie, ¿pudiste verlo? Me falta saber si las 20 horas se acumulan de un mes al otro.\n\nGracias,\nAna";
		icloud.arrive(
			mail(
				"Ana Ríos <ana@cliente.example>",
				"Re: Contrato de soporte: falta tu visto",
				answer,
				{
					...{ To: "Estudio <hola@estudio.example>", References: root, "In-Reply-To": root },
				},
				ago(0.3),
			),
		);
		icloud.arrive(
			mail(
				"Carla Sosa <carla@amigos.example>",
				"Reunión del jueves",
				"La pasamos a las 11.",
				{ To: "nadie.de.prueba@icloud.com" },
				ago(26),
			),
			"INBOX",
			["\\Seen", "\\Flagged"],
		);
		icloud.arrive(
			mail(
				"Bruno Paz <bruno@taller.example>",
				"Consulta por un presupuesto",
				"Buenas. Quiero una página con turnos.",
				{ To: "ventas@estudio.example" },
				ago(3),
			),
		);
		gmail.arrive(
			mail(
				"Banco Ejemplo <avisos@seguridad-cuentas.invalid>",
				"Tu cuenta será suspendida hoy",
				HOSTILE,
				html,
				ago(0.8),
			),
		);
		const shop = `<html><head><style>
			body { background: #eef3ee; } .card { width: 600px; background: #ffffff; border-radius: 12px; }
			.go { display: inline-block; padding: 12px 24px; background: #205c40; color: #ffffff; border-radius: 6px; text-decoration: none; }
			@media (max-width: 600px) { .card { width: 100% !important; } .side { display: block !important; width: 100% !important; } }
			@media (prefers-color-scheme: dark) { .card { background: #000000 !important; } }
		</style></head><body style="margin:0;padding:24px 0"><div style="display:none;max-height:0;overflow:hidden;opacity:0">Lo que nadie ve</div>
		<table class="card" align="center" cellpadding="24"><tr><td align="center"><h2 style="color:#205c40">Gracias por comprar este año</h2><img src="https://tienda.example/a.png" alt="[Imagen]" width="120" height="60"><img src="https://tienda.example/a.svg"><img src="https://tienda.example/lejos.png"><p>El detalle está en <a href="https://tienda.example/pedidos">tus pedidos</a>.</p><a class="go" href="https://tienda.example/pedidos">Ver mis pedidos</a><table width="100%"><tr><td class="side" width="50%">Envío gratis en toda la tienda</td><td class="side" width="50%">Cambios hasta el 15 de enero</td></tr></table></td></tr></table><img src="https://tienda.example/abierto.gif" width="1" height="1"></body></html>`;
		const shopping = gmail.arrive(
			mail("Tienda Ejemplo <novedades@tienda.example>", "Tu resumen de diciembre", shop, html, ago(5)),
			"INBOX",
			["\\Seen"],
		);
		shopping.labels.add("Familia");
		gmail.arrive(
			mail(
				"Repositorio <avisos@repo.example>",
				"[app] PR #57 lista para revisar",
				"Pasó todos los checks.",
				{},
				ago(7),
			),
			"INBOX",
			["\\Seen"],
		);

		const page = await openPage({ plugins: [ROOT, ...BESIDE], as: owner, viewport: DESKTOP }, context);
		const { browser, server } = page;
		try {
			await browser.colorScheme("dark");
			const w = await inside(server);
			await (await server.client(w.owner, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
				context,
			);
			const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
			const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
			const gone = (selector: string) => browser.wait(`${q(selector)} === null`);
			const shot = async (name: string) => {
				await browser.settled("[data-mail-board]");
				await browser.screenshot(join(SHOTS, `${language}-${name}.png`));
			};
			const rows = (count: number) =>
				browser.wait(`document.querySelectorAll("[data-mail-row]").length === ${count}`);
			const row = (subject: string) => browser.click(`[data-mail-row="${subject}"]`);
			const fill = (selector: string, value: string) =>
				browser.evaluate(`(() => {
					const field = ${q(selector)};
					Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(value)});
					field.dispatchEvent(new Event("input", { bubbles: true }));
				})()`);
			// Pi's list stays in the page once opened: closed is not seen.
			const closed = () =>
				browser.wait(
					`[...document.querySelectorAll("[data-mail-option]")].every((each) => !each.checkVisibility())`,
				);
			const choose = async (list: string, option: string) => {
				await browser.click(list);
				await browser.click(`[data-mail-option=${JSON.stringify(option)}]`);
				await closed();
			};
			const key = async (text: string) => {
				await browser.call("Input.dispatchKeyEvent", { type: "keyDown", key: text, text });
				await browser.call("Input.dispatchKeyEvent", { type: "keyUp", key: text });
			};
			const list = async () => {
				await browser.click("[data-mail-board] [data-pane-tab] [role=tab]");
				await browser.wait(`${q("[data-mail-list]")}?.checkVisibility() === true`);
			};
			const agree = async (words: RegExp) => {
				const button = `[...document.querySelectorAll("[role=alertdialog] button, [role=dialog] button")].findLast((each) => each.checkVisibility({ visibilityProperty: true }) && each.closest("[inert], [aria-hidden=true]") === null && ${words}.test(each.innerText.trim()))`;
				await browser.wait(`${button} !== undefined`);
				await browser.evaluate(`${button}.click()`);
			};
			const FRAME = "[data-mail-frame]";

			// Nothing yet, and the two ways in; iCloud with a password of another shape first.
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-mail-open]");
			await browser.click("[data-mail-open]");
			await has("[data-mail-add-gmail]");
			await shot("01-sin-cuentas");
			await browser.click("[data-mail-add-icloud]");
			await has("[data-mail-sign-in=icloud]");
			await shot("02-icloud");
			await fill("[data-mail-address]", "hola@estudio.example");
			await fill("[data-mail-secret]", "mi clave de siempre");
			assert.equal(await browser.evaluate(`${q("[data-mail-connect]")}.disabled`), true, "Apple's own address");
			await fill("[data-mail-address]", "nadie.de.prueba@icloud.com");
			// Told before it goes, and not kept from going.
			await browser.click("[data-mail-connect]");
			await has("[data-mail-doubt]");
			assert.deepEqual(icloud.state.tried, []);
			await shot("03-icloud-otra-forma");
			await browser.click("[data-mail-connect]");
			await has("[data-mail-details]");
			assert.deepEqual(icloud.state.tried, [
				"nadie.de.prueba mi clave de siempre",
				"nadie.de.prueba@icloud.com mi clave de siempre",
			]);
			await browser.click("[data-mail-details] summary");
			await shot("04-icloud-rechazada");
			const told = (await browser.evaluate(`${q("[data-mail-details] code")}.innerText`)) as string;
			assert.match(told, /^mail icloud password · .+: AUTHENTICATIONFAILED · .+: AUTHENTICATIONFAILED · /);
			assert.doesNotMatch(told, /nadie.de.prueba|@|clave de siempre|Failed/);
			await browser.click("[data-mail-more-fields] summary");
			await browser.click("[data-mail-others]");
			await browser.type("[data-mail-others]", "hola@estudio.example");
			// As it comes from a note: another dash, and marks nobody sees.
			await fill("[data-mail-secret]", `\u200b${APP_PASSWORD.replaceAll("-", "\u2013")} `);
			await browser.click("[data-mail-connect]");
			await rows(3);

			// Gmail: the person's own app is folded away, and still goes to Google and back.
			await browser.click("[data-mail-accounts]");
			await has("[data-mail-add-gmail]");
			await browser.click("[data-mail-add-gmail]");
			await has("[data-mail-sign-in=gmail]");
			assert.equal(await browser.evaluate(`${q("[data-mail-own-app]")}.open`), false);
			assert.equal(
				await browser.evaluate(`${q("[data-mail-sign-in] a")}.href`),
				"https://myaccount.google.com/apppasswords",
			);
			await shot("05-gmail");
			await browser.click("[data-mail-own-app] summary");
			await browser.click("[data-mail-own-app-go]");
			await has("[data-mail-client]");
			await fill("[data-mail-address]", "nadie.de.prueba@gmail.com");
			await fill("[data-mail-client]", CLIENT.id);
			await fill("[data-mail-secret]", CLIENT.secret);
			await browser.click("[data-mail-connect]");
			await has("[data-mail-go]");
			const go = (await browser.evaluate(`${q("[data-mail-go]")}.dataset.mailGo`)) as string;
			await fill("[data-mail-pasted]", out.allow(go));
			await browser.click("[data-mail-connect]");
			await rows(6);
			// The same account, now with an app password; stopped by Google the first time.
			await browser.click("[data-mail-accounts]");
			await browser.click("[data-mail-card=Gmail] [data-mail-again]");
			await has("[data-mail-sign-in=gmail]");
			await browser.click("[data-mail-more-fields] summary");
			await fill("[data-mail-name]", "Personal");
			await fill("[data-mail-secret]", GOOGLE_PASSWORD);
			gmail.state.signIn = () => "NO [ALERT] Too many login attempts";
			await browser.click("[data-mail-connect]");
			await has("[data-mail-details]");
			assert.equal(await browser.evaluate(q("[data-mail-doubt]")), null);
			await shot("06-gmail-demasiados");
			gmail.state.signIn = undefined;
			await browser.click("[data-mail-connect]");
			await rows(6);
			await browser.wait(`${q("[data-mail-waits]")}?.innerText === "2"`);
			// What needs attention, and what isn't read: of the inbox.
			await browser.click("[data-mail-view=waits]");
			await rows(3);
			// The «bank» may not be a person: folded under them, and in no number.
			await has("[data-mail-firsts='1'] [data-mail-row^='Tu cuenta'] [data-mail-first]");
			const folded = `${q("[data-mail-firsts] [data-mail-row]")}.checkVisibility()`;
			assert.equal(await browser.evaluate(folded), false);
			await browser.click("[data-mail-firsts] summary");
			await browser.wait(folded);
			await shot("06b-atencion");
			// Put aside from its row, without opening it; and back.
			const bruno = await browser.box("[data-mail-row^='Consulta']");
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: bruno.x + 40, y: bruno.y + 10 });
			await browser.click("li:has(> [data-mail-row^='Consulta']) [data-mail-row-act=done]");
			await has("[data-mail-note=settled] [data-mail-tell=always]");
			await browser.wait(`${q("[data-mail-waits]")}?.innerText === "1"`);
			await shot("06c-listo");
			await browser.click("[data-mail-note=settled] [data-mail-undo]");
			await browser.wait(`${q("[data-mail-waits]")}?.innerText === "2"`);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 700 });
			await browser.click("[data-mail-view=unread]");
			await rows(3);
			await browser.click("[data-mail-view=all]");
			await rows(6);
			await gone("[data-mail-filling]");
			await browser.wait(`document.body.innerText.includes("Pasó todos los checks")`);
			assert.equal(
				await browser.evaluate(`document.querySelectorAll("[data-mail-rail] :is(a, li, button)").length`),
				1,
			);
			// The list of folders has its icon and no arrow; its ground says it can be pressed.
			const PLACE = "[data-mail-place]";
			const ground = `getComputedStyle(${q(PLACE)}).backgroundColor`;
			assert.equal(await browser.evaluate(`${q(PLACE)}.querySelectorAll("svg").length`), 1);
			assert.equal(await browser.evaluate(`${q(PLACE)}.ariaHasPopup + ${q(PLACE)}.ariaExpanded`), "listboxfalse");
			const quiet = await browser.evaluate(ground);
			const over = await browser.box(PLACE);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: over.x + 20, y: over.y + 10 });
			await browser.wait(`${ground} !== ${JSON.stringify(quiet)}`);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 700 });
			await browser.wait(`${ground} === ${JSON.stringify(quiet)}`);
			// What isn't read yet is read well on its ground, in both themes and under the pointer.
			for (const scheme of ["light", "dark"] as const)
				for (const near of [false, true]) {
					await browser.colorScheme(scheme);
					const unread = await browser.box("[data-mail-row][data-unread]");
					await browser.call("Input.dispatchMouseEvent", {
						...{ type: "mouseMoved", x: near ? unread.x + 200 : 900, y: near ? unread.y + 20 : 700 },
					});
					await new Promise((resolve) => setTimeout(resolve, 250));
					const short = await browser.evaluate<string[]>(FAINT);
					assert.deepEqual(short, [], `${scheme}${near ? ", under the pointer" : ""}`);
				}
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 700 });
			await shot("07-bandeja");
			// Without the Agent access plugin beside it, nothing of agents shows.
			assert.equal(await browser.evaluate(`${q("[data-mail-agents]")} === null`), true);
			await browser.click("[data-mail-filter=iCloud]");
			await rows(3);
			assert.equal(await browser.evaluate(`${q("[data-mail-got]")}.querySelectorAll("svg").length`), 0);
			await choose("[data-mail-got]", "hola@estudio.example");
			await rows(1);
			await shot("08-por-direccion");
			await browser.click("[data-mail-filter=every]");
			await rows(6);
			await browser.click("[data-mail-place]");
			await has("[data-mail-option=Familia]");
			assert.equal(await browser.evaluate(`${q(PLACE)}.ariaExpanded`), "true");
			await new Promise((resolve) => setTimeout(resolve, 400));
			await browser.screenshot(join(SHOTS, `${language}-08-carpetas.png`));
			await browser.escape();
			await closed();

			// From its row, without opening it: archived, and back.
			const paper = "[data-mail-row^='[app]']";
			const { x, y } = await browser.box(paper);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 40, y: y + 10 });
			await browser.wait(`${q(`li:has(> ${paper}) [data-mail-row-act=archive]`)}.checkVisibility()`);
			await shot("08-fila");
			await browser.click(`li:has(> ${paper}) [data-mail-row-act=archive]`);
			await rows(5);
			await browser.click("[data-mail-undo]");
			await rows(6);
			await fill("[data-mail-search]", "presup");
			await rows(1);
			await browser.click("[data-mail-find]");
			await gone("[data-mail-find]");
			await fill("[data-mail-search]", "");
			await rows(6);

			// A hostile one: nothing of it runs, loads or covers, and its false link is told.
			await row("Tu cuenta será suspendida hoy");
			await has(FRAME);
			await browser.wait(`${q(FRAME)}.getBoundingClientRect().height > 130`);
			assert.equal(await browser.evaluate(`${q(FRAME)}.contentDocument`), null, "an origin of its own");
			assert.ok(((await browser.evaluate(`${q(FRAME)}.getBoundingClientRect().height`)) as number) < 300);
			await new Promise((resolve) => setTimeout(resolve, 500));
			assert.notEqual(await browser.evaluate("document.title"), "taken");
			await shot("09-hostil");
			const box = (await browser.evaluate(
				`(() => { const { x, y } = ${q(FRAME)}.getBoundingClientRect(); return { x, y }; })()`,
			)) as { x: number; y: number };
			let asked = false;
			for (let y = 60; y < 170 && !asked; y += 8)
				for (let x = 150; x < 420 && !asked; x += 60) {
					for (const type of ["mousePressed", "mouseReleased"])
						await browser.call("Input.dispatchMouseEvent", {
							...{ type, x: box.x + x, y: box.y + y, button: "left", clickCount: 1 },
						});
					asked = (await browser.evaluate(
						`document.body.innerText.includes("seguridad-cuentas.invalid/entrar")`,
					)) as boolean;
				}
			assert.ok(asked, "the false link is told before it opens");
			await new Promise((resolve) => setTimeout(resolve, 400));
			await browser.screenshot(join(SHOTS, `${language}-10-enlace-falso.png`));
			await browser.evaluate("history.back()");
			await gone("[role=alertdialog]");

			// Remote pictures come by themselves once it is opened, brought by Pi; an SVG, a private address and one that
			// only tells, never.
			await list();
			assert.equal(out.seen.filter((each) => each.startsWith("tienda")).length, 0);
			await row("Tu resumen de diciembre");
			await has(FRAME);
			await browser.wait(`${q(FRAME)}.src.includes("/all")`);
			await gone("[data-mail-blocked]");
			await new Promise((resolve) => setTimeout(resolve, 600));
			await shot("10b-boletin");
			assert.deepEqual(out.seen.filter((each) => each.startsWith("tienda")).sort(), [
				...["tienda.example/a.png", "tienda.example/a.svg", "tienda.example/lejos.png"],
			]);

			// A conversation, the address it came to, and its file saved under a safe name.
			await list();
			await row("Re: Contrato de soporte: falta tu visto");
			await has("[data-mail-body=text]");
			await browser.wait(`${q("[data-mail-thread]")}.innerText.includes("hola@estudio.example")`);
			assert.equal(await browser.evaluate(`document.querySelectorAll("[data-mail-message]").length`), 2);
			await browser.click("[data-mail-message] button");
			await has("[data-mail-file='contrato-2027.pdf']");
			await browser.wait(
				`document.querySelectorAll("[data-mail-thread^=Contrato] [data-mail-body=text]").length === 2`,
			);
			await shot("11-hilo");
			const saved = join(server.dataDir, "bajados");
			await mkdir(saved, { recursive: true });
			await browser.call("Page.setDownloadBehavior", { behavior: "allow", downloadPath: saved });
			await browser.click("[data-mail-file]");
			for (let tries = 0; tries < 100 && (await readdir(saved)).length === 0; tries += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.deepEqual(await readdir(saved), ["contrato-2027.pdf"]);
			// Opened, it needs nothing more: nobody has to answer.
			await browser.wait(`${q("[data-mail-waits]")}?.innerText === "1"`);
			// Of whom the person wants to be told: said there, and taken back by the same button.
			await has("[data-mail-sender='']");
			await browser.click("[data-mail-thread^='Contrato'] [data-mail-tell=never]");
			await has("[data-mail-sender=never] [data-mail-tell=never][aria-pressed=true]");
			await shot("11b-remitente");
			await browser.click("[data-mail-tell=always]");
			await has("[data-mail-sender=always] [data-mail-tell=never][aria-pressed=false]");
			await browser.click("[data-mail-tell=always]");
			await has("[data-mail-sender='']");

			// Archived by the key and undone; to the trash for good; a label.
			await browser.click("[data-mail-act=archive]");
			await has("[data-mail-undo]");
			await browser.click("[data-mail-undo]");
			await gone("[data-mail-undo]");
			await list();
			await rows(6);
			await browser.evaluate(`${q("[data-mail-row^='[app]']")}.focus()`);
			await browser.evaluate(`${q("[data-mail-row^='[app]']")}.click()`);
			await has("[data-mail-act=sort]");
			await browser.click("[data-mail-act=sort]");
			await has("[data-mail-sorter] input");
			await browser.click("[data-mail-sorter] label:nth-of-type(1) input");
			await browser.wait(`${q("[data-mail-sorter] label:nth-of-type(1) input")}.checked`);
			await browser.settled("[data-mail-sorter]");
			await browser.screenshot(join(SHOTS, `${language}-12-etiquetas.png`));
			await browser.evaluate("history.back()");
			await gone("[data-mail-sorter]");
			await browser.evaluate(`${q("[data-mail-board]")}.focus()`);
			await key("#");
			await has("[data-mail-note=deleted]");
			await shot("13-a-la-papelera");
			await browser.wait(`document.querySelectorAll("[data-mail-row]").length === 5`);
			for (let tries = 0; tries < 300 && gmail.box("[Gmail]/Trash")!.mails.length === 0; tries += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.equal(gmail.box("[Gmail]/Trash")!.mails.length, 1);
			await key("j");
			assert.notEqual(await browser.evaluate("document.activeElement.dataset.mailRow ?? null"), null);

			// New mail comes by itself.
			gmail.arrive(mail("Marta <marta@familia.example>", "Fotos del asado", "¡Salieron buenísimas!"));
			await rows(6);

			// The network goes, and what is here is still read.
			out.offline(true);
			gmail.cutAll();
			icloud.cutAll();
			await has("[data-mail-trouble]");
			await row("Re: Contrato de soporte: falta tu visto");
			await has("[data-mail-body=text]");
			await list();
			await shot("14-sin-red");
			out.offline(false);

			// On a phone.
			await browser.size(PHONE);
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-mail-open]");
			await browser.evaluate(`${q("[data-mail-open]")}.click()`);
			await rows(6);
			assert.ok(await browser.evaluate(fits), "the list fits a phone");
			await shot("15-celular-bandeja");
			await row("Tu resumen de diciembre");
			await browser.wait(`${q(FRAME)}?.src.includes("/all")`);
			await new Promise((resolve) => setTimeout(resolve, 900));
			assert.ok(await browser.evaluate(fits), "a wide mail fits a phone");
			await shot("16b-celular-boletin");
			await browser.click("[data-mail-back]");
			await rows(6);
			await row("Re: Contrato de soporte: falta tu visto");
			await has("[data-mail-body=text]");
			assert.ok(await browser.evaluate(fits), "a conversation fits a phone");
			await shot("16-celular-hilo");
			await browser.click("[data-mail-back]");
			await rows(6);
			await browser.click("[data-mail-accounts]");
			await has("[data-mail-card=Personal]");
			assert.ok(await browser.evaluate(fits), "the accounts fit a phone");
			await shot("17-celular-cuentas");
			await browser.click("[data-mail-add-icloud]");
			await has("[data-mail-sign-in]");
			assert.ok(await browser.evaluate(fits), "signing in fits a phone");
			await shot("18-celular-icloud");
			await browser.click("[data-mail-sign-in] [data-mail-cancel]");
			await browser.click("[data-mail-add-gmail]");
			await has("[data-mail-sign-in=gmail]");
			await browser.click("[data-mail-missing] summary");
			assert.ok(await browser.evaluate(fits), "and to Gmail");
			await shot("19-celular-gmail");
			await browser.click("[data-mail-sign-in] [data-mail-cancel]");
			await has("[data-mail-card=Personal]");
			await browser.click("[data-mail-card=Personal] [data-mail-remove]");
			await agree(/^(Remove|Quitar)$/);
			await gone("[data-mail-card=Personal]");
			assert.equal(out.google.revoked.length, 1, "when the password took its place");
			assert.deepEqual(browser.errors, []);
		} catch (error) {
			await browser.screenshot(join(SHOTS, `${language}-fallo.png`)).catch(() => undefined);
			console.log(out.heard.slice(-3).join("\n"));
			throw error;
		} finally {
			await page.close(context);
			await out.close();
		}
	});

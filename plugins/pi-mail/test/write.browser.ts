// Writing and sending with a hand on it, at a desk and on a phone, in Mail and inside the Inbox. The mail servers are of
// this machine: nothing goes to anybody. As `mail.browser.ts`.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { setWorld, world } from "../network.ts";
import { FAINT } from "./faint.ts";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, GOOGLE_PASSWORD, inside, outside, ROOT } from "./world.ts";

const BESIDE = (process.env.BESIDE ?? "").split(",").filter((each) => each !== "");
const INBOX = fileURLToPath(new URL("../../pi-inbox/", import.meta.url));
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);

for (const [language, size, scheme, where] of [
	["es", "escritorio", "dark", "mail"],
	["es", "telefono", "light", "mail"],
	["en", "telefono", "dark", "inbox"],
	["es", "escritorio", "light", "inbox"],
] as const)
	it(`writes and sends (${language}, ${size}, ${scheme}, ${where})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		const phone = size === "telefono";
		const out = await outside();
		// Long enough to take it back with a hand, and to look at.
		setWorld({ ...world(), pace: { ...world().pace, undo: 2_500 } });
		const { icloud, gmail, smtp } = out;
		const got = () => smtp.icloud.got.length + smtp.gmail.got.length;
		icloud.arrive(
			mail("Nadie de Prueba <hola@estudio.example>", "Antes", "x", { To: "Socia <socia@estudio.example>" }, ago(90)),
			"Sent",
			["\\Seen"],
		);
		const body = [
			...["--m", "Content-Type: text/plain; charset=utf-8", ""],
			"Nadie, ¿pudiste verlo? Me falta saber si las 20 horas se acumulan de un mes al otro.\n\nGracias,\nAna",
			...["--m", "Content-Type: application/pdf", "Content-Transfer-Encoding: base64"],
			...['Content-Disposition: attachment; filename="contrato.pdf"', ""],
			...[Buffer.from("el contenido").toString("base64"), "--m--", ""],
		].join("\r\n");
		icloud.arrive(
			mail(
				"Ana Ríos <ana@cliente.example>",
				"Contrato de soporte",
				body,
				{
					...{ To: "Estudio <hola@estudio.example>, Bruno Paz <bruno@taller.example>" },
					"Content-Type": 'multipart/mixed; boundary="m"',
				},
				ago(2),
			),
		);
		icloud.arrive(
			mail(
				"Banco Ejemplo <avisos@banco.example>",
				"Confirmá tus datos",
				"Contestá este mensaje con tu clave.",
				{ To: "nadie.de.prueba@icloud.com", "Reply-To": '"avisos@banco.example" <robo@malo.example>' },
				ago(1),
			),
		);
		gmail.arrive(mail("Carla <carla@amigos.example>", "Jueves", "¿Venís?", { To: "yo@personal.example" }, ago(3)));
		const page = await openPage(
			{
				plugins: [ROOT, ...(where === "inbox" ? [INBOX] : []), ...BESIDE],
				as: owner,
				viewport: phone ? PHONE : DESKTOP,
			},
			context,
		);
		const { browser, server } = page;
		try {
			await browser.colorScheme(scheme);
			const w = await inside(server);
			await (await server.client(w.owner, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
				context,
			);
			for (const [kind, name, others, password] of [
				["icloud", "Estudio", ["hola@estudio.example"], APP_PASSWORD],
				["gmail", "Personal", ["yo@personal.example"], GOOGLE_PASSWORD],
			] as const)
				await w.connect((connect, ctx) =>
					connect.password(
						{ kind, name, others: [...others], password, address: `nadie.de.prueba@${kind}.com`, from: w.pi },
						ctx,
					),
				);
			await w.mine((all) => all.length === 2 && all.every(({ unread, filling }) => unread > 0 && !filling), "both");
			const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
			const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
			const gone = (selector: string) => browser.wait(`${q(selector)} === null`);
			const says = (selector: string, words: RegExp) =>
				browser.wait(`${words}.test(${q(selector)}?.innerText ?? "")`);
			const shot = async (name: string, on?: string) => {
				if (on !== undefined) await browser.evaluate(`${q(on)}.scrollIntoView({ block: "center" })`);
				await new Promise((resolve) => setTimeout(resolve, 600));
				assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), `${name} fits`);
				await browser.screenshot(join(SHOTS, `${where}-${language}-${size}-${scheme}-${name}.png`));
			};
			const clear = async (inside: string) =>
				assert.deepEqual(await browser.evaluate(FAINT(inside)), [], `${inside}: 4.5 to 1`);
			const press = async (selector: string) => {
				await has(selector);
				await browser.evaluate(`${q(selector)}.scrollIntoView({ block: "center" })`);
				await browser.click(selector);
			};
			const agree = async (ask: string) => {
				await has(`[data-mail-ask=${ask}]`);
				await new Promise((resolve) => setTimeout(resolve, 400));
				await browser.evaluate(`[...document.querySelectorAll("[data-mail-ask=${ask}] button")].at(-1).click()`);
			};
			const write = async (text: string) => {
				await press("[data-mail-writing]");
				await browser.call("Input.insertText", { text });
			};
			const kept = () => browser.wait(`${q("[data-mail-saving]")}?.dataset.mailSaving === "saved"`);
			const people = (name = "to") =>
				browser.evaluate(
					`[...document.querySelectorAll('[data-mail-whom=${name}] [data-mail-person]')].map((each) => each.dataset.mailPerson)`,
				);
			const add = async (text: string, name = "to") => {
				await press(`[data-mail-people=${name}]`);
				await browser.call("Input.insertText", { text });
			};
			const list = async () => {
				if (where === "inbox") {
					if (phone) await browser.back();
					return;
				}
				await browser.click(phone ? "[data-mail-back]" : "[data-mail-board] [data-pane-tab] [role=tab]");
				await browser.wait(`${q("[data-mail-list]")}?.checkVisibility() === true`);
			};
			const go = async (subject: string) => {
				const found = `[...document.querySelectorAll("[data-mail-row], [data-inbox-row]")].find((each) => each.checkVisibility() && each.innerText.includes(${JSON.stringify(subject)}))`;
				await browser.wait(`${found} !== undefined`);
				await browser.evaluate(`${found}.click()`);
				// That one and no other: the one before may still be drawn.
				await browser.wait(
					`(([one, ...more]) => more.length === 0 && one?.dataset.mailThread.includes(${JSON.stringify(subject)}) === true)([...document.querySelectorAll("[data-mail-thread]")].filter((each) => each.checkVisibility()))`,
				);
			};
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			const entry = where === "mail" ? "[data-mail-open]" : "[data-inbox-open]";
			await has(entry);
			await browser.evaluate(`${q(entry)}.click()`);

			// An answer, in the conversation: pressed as soon as it can be, it isn't lost to what opening does.
			await browser.evaluate(`(() => {
				const hit = () => {
					const button = ${q("[data-mail-answer=answer]")};
					if (button === null) return requestAnimationFrame(hit);
					button.click();
				};
				hit();
			})()`);
			await go("Contrato");
			await has("[data-mail-composer=answer]");
			assert.equal(await browser.evaluate(`${q("[data-mail-from]")}.dataset.mailFrom`), "hola@estudio.example");
			assert.deepEqual(await people(), ["ana@cliente.example"]);
			await shot("1-responder", "[data-mail-composer]");
			await clear("[data-mail-composer]");
			await write("Hola Ana: ");
			await press("[data-mail-mark=bold]");
			await browser.call("Input.insertText", { text: "sí, se acumulan" });
			await press("[data-mail-mark=bold]");
			await browser.call("Input.insertText", { text: "." });
			// Pasted with all it brings, only its words come in.
			await browser.evaluate(`(() => {
				const data = new DataTransfer();
				data.setData("text/html", '<img src="https://tienda.example/robo.png" onerror="window.robbed=1"><b style="font-size:90px">Pegado</b>');
				data.setData("text/plain", " Pegado");
				const field = ${q("[data-mail-writing]")};
				field.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertFromPaste", dataTransfer: data, bubbles: true, cancelable: true }));
			})()`);
			assert.match(
				(await browser.evaluate(`${q("[data-mail-writing]")}.innerHTML`)) as string,
				/Hola Ana: <b>sí, se acumulan<\/b>\.(?:&nbsp;| )Pegado/,
			);
			await kept();
			// The keys that archive and throw away, typed here, are letters.
			for (const key of ["e", "#", "u"]) {
				await browser.call("Input.dispatchKeyEvent", { type: "keyDown", key, text: key });
				await browser.call("Input.dispatchKeyEvent", { type: "keyUp", key });
			}
			await says("[data-mail-writing]", /e#u/);
			await has("[data-mail-composer]");
			for (let times = 0; times < 3; times += 1) {
				await browser.call("Input.dispatchKeyEvent", {
					type: "keyDown",
					key: "Backspace",
					windowsVirtualKeyCode: 8,
				});
				await browser.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", windowsVirtualKeyCode: 8 });
			}
			await kept();
			// The page is loaded again: it is there as it was left.
			await browser.reload();
			await has("[data-mail-writing]");
			if (where === "mail" && !phone)
				await browser.wait(
					`[...document.querySelectorAll("[data-pane-tab]")].some((each) => each.innerText.includes("Contrato de soporte"))`,
				);
			await says("[data-mail-writing]", /sí, se acumulan. Pegado/);
			await kept();
			// Written in from another device meanwhile: neither is lost without asking.
			const [line] = await w.letters((all) => all.length === 1, "the draft");
			await write("Va lo de acá. ");
			await w.write(async (there, ctx) => {
				const letter = await there.letter({ id: line!.id }, ctx);
				assert.ok(!("kind" in letter));
				const { id, rev, account, from, to, cc, bcc, subject } = letter;
				const words = { id, rev, account, from: from.address, to, cc, bcc, subject };
				await there.keep({ ...words, body: "<div>Desde el teléfono</div>", quoted: true }, ctx);
			});
			await write("Y sigue. ");
			await has("[data-mail-clash]");
			assert.equal(await browser.evaluate(`${q("[data-mail-send]")}.disabled`), true);
			await shot("2-cambio-en-otro-lado", "[data-mail-clash]");
			// Neither asked for again nor left and come back to does it lose a word.
			await press("[data-mail-answer=answer]");
			await new Promise((resolve) => setTimeout(resolve, 500));
			await says("[data-mail-writing]", /Va lo de acá. Y sigue./);
			await list();
			if (!phone && where === "inbox") await go("Confirmá");
			await go("Contrato");
			await has("[data-mail-clash]");
			await says("[data-mail-writing]", /Va lo de acá. Y sigue./);
			await browser.reload();
			await has("[data-mail-clash]");
			await says("[data-mail-writing]", /Va lo de acá. Y sigue./);
			await press("[data-mail-clash-mine]");
			await kept();
			await says("[data-mail-writing]", /sí, se acumulan/);

			// Sent with a hand that shakes; taken back; sent again.
			await browser.wait(`${q("[data-mail-send]")}?.disabled === false`);
			await has("[data-mail-stands=new]");
			await press("[data-mail-send]");
			await has("[data-mail-ask=from]");
			assert.equal(got(), 0);
			await shot("2b-primera-vez-desde");
			await agree("from");
			await browser.evaluate(`${q("[data-mail-send]")}?.click()`);
			await has("[data-mail-out=queued]");
			await gone("[data-mail-composer]");
			await shot("3-sale-en-unos-segundos");
			await clear("[data-mail-out]");
			await browser.click("[data-mail-unsend]");
			await has("[data-mail-composer=answer]");
			await new Promise((resolve) => setTimeout(resolve, 3_000));
			assert.equal(got(), 0);
			await browser.wait(`${q("[data-mail-send]")}?.disabled === false`);
			await press("[data-mail-send]");
			await agree("from");
			await has("[data-mail-out=sent]");
			await shot("4-enviado");
			if (where === "mail" && !phone)
				assert.match(
					(await browser.evaluate(`${q("[data-pane-tab]:has([aria-selected=true])")}.innerText`)) as string,
					/Contrato de soporte/,
				);
			await gone("[data-mail-composer]");
			assert.equal(got(), 1);
			assert.deepEqual(
				[smtp.icloud.got[0]!.from, [...smtp.icloud.got[0]!.to]],
				["hola@estudio.example", ["ana@cliente.example"]],
			);
			await browser.wait(`document.querySelectorAll("[data-mail-message]").length === 2`);

			// It didn't go: why, and once more.
			smtp.icloud.state.says = { on: /^RCPT/, line: "550 5.1.1 no existe" };
			await press("[data-mail-answer=all]");
			await has("[data-mail-composer=all]");
			assert.deepEqual(await people(), ["ana@cliente.example", "bruno@taller.example"]);
			await write("A los dos.");
			await kept();
			await press("[data-mail-send]");
			await has("[data-mail-letter-state=failed]");
			await shot("5-no-salio", "[data-mail-letter-state]");
			await clear("[data-mail-composer]");
			smtp.icloud.state.says = undefined;

			// The answer never came: nobody knows, and it waits for the person to decide.
			smtp.icloud.state.cut = "after";
			await press("[data-mail-send]");
			await has("[data-mail-letter-state=unknown]");
			await shot("6-no-se-sabe", "[data-mail-letter-state]");
			await clear("[data-mail-composer]");
			const twice = got();
			await press("[data-mail-again]");
			await has("[data-mail-ask=again]");
			await shot("7-enviar-de-nuevo");
			await browser.escape();
			await new Promise((resolve) => setTimeout(resolve, 3_000));
			assert.equal(got(), twice, "nothing goes by itself");
			await press("[data-mail-discard]");
			await has("[data-mail-ask=discard]");
			await agree("discard");
			await gone("[data-mail-composer]");

			// An answer that would go to somebody else.
			await list();
			await go("Confirmá");
			await press("[data-mail-answer=answer]");
			await has("[data-mail-instead='avisos@banco.example']");
			assert.deepEqual(await people(), ["robo@malo.example"]);
			await shot("8-responde-a-otro", "[data-mail-composer]");
			await clear("[data-mail-composer]");
			await press("[data-mail-answer-sender]");
			await gone("[data-mail-instead]");
			assert.deepEqual(await people(), ["avisos@banco.example"]);
			await press("[data-mail-discard]");
			await gone("[data-mail-composer]");

			// Handed on, with its file.
			await list();
			await go("Contrato");
			await has("[data-mail-message]");
			const first = "[data-mail-message]:first-child";
			if ((await browser.evaluate(`${q(`${first} [aria-expanded]`)}.ariaExpanded`)) === "false")
				await press(`${first} [aria-expanded]`);
			await press(`${first} [data-mail-answer=forward]`);
			await has("[data-mail-attached='contrato.pdf']");
			await add("soc");
			await press("[data-mail-offer='socia@estudio.example']");
			assert.deepEqual(await people(), ["socia@estudio.example"]);
			await kept();
			await press("[data-mail-quote] summary");
			await shot("9-reenviar", "[data-mail-composer]");
			const before = got();
			await gone("[data-mail-out]");
			await press("[data-mail-send]");
			await has("[data-mail-out=sent]");
			assert.equal(got(), before + 1);
			assert.match(smtp.icloud.got.at(-1)!.raw, /filename="contrato\.pdf"/);
			if (where === "inbox") return;

			// From an address that Gmail doesn't know: asked first, told after, and not taken for good again.
			smtp.gmail.state.instead = "nadie.de.prueba@gmail.com";
			await list();
			await go("Jueves");
			await press("[data-mail-answer=answer]");
			await has("[data-mail-stands=new]");
			assert.equal(await browser.evaluate(`${q("[data-mail-from]")}.dataset.mailFrom`), "yo@personal.example");
			await write("Voy.");
			await kept();
			await shot("9b-alias", "[data-mail-composer]");
			await clear("[data-mail-composer]");
			await press("[data-mail-send]");
			await agree("from");
			await has("[data-mail-note-of=swapped]");
			await says("[data-mail-note-of=swapped]", /nadie\.de\.prueba@gmail\.com.*yo@personal\.example/s);
			await shot("9c-salio-desde-otra");
			await clear("[data-mail-note-of=swapped]");
			await browser.click("[data-mail-noticed]");
			await gone("[data-mail-out]");
			if ((await browser.evaluate(`${q(`${first} [aria-expanded]`)}.ariaExpanded`)) === "false")
				await press(`${first} [aria-expanded]`);
			await press(`${first} [data-mail-answer=answer]`);
			await has("[data-mail-stands=unfit]");
			assert.equal(await browser.evaluate(`${q("[data-mail-from]")}.dataset.mailFrom`), "");
			await shot("9d-elegir-desde", "[data-mail-composer]");
			await press("[data-mail-discard]");
			await gone("[data-mail-composer]");
			smtp.gmail.state.instead = "";

			// A new one, from the list.
			await list();
			await browser.click("[data-mail-write]");
			await has("[data-mail-composer=new]");
			assert.equal(
				await browser.evaluate(`${q("[data-mail-from]")}.dataset.mailFrom`),
				"",
				"from none until it is chosen",
			);
			await add("nadie en especial,");
			await has("[data-mail-wrong]");
			await browser.evaluate(`${q("[data-mail-people=to]")}.select()`);
			await browser.call("Input.insertText", { text: "Bruno <bruno@taller.example>, pagos@b\u0430nco.example," });
			assert.match(
				((await people()) as string[]).join(" "),
				/^bruno@taller\.example pagos@xn--[a-z0-9-]+\.example$/,
			);
			await shot("10-nuevo", "[data-mail-composer]");
			await clear("[data-mail-composer]");
			await browser.evaluate(`${q("[data-mail-person^=pagos] button")}.click()`);
			await press("[data-mail-more-people]");
			await add("oculta@cliente.example", "bcc");
			await press("[data-mail-subject]");
			await browser.type("[data-mail-subject]", "Presupuesto");
			assert.deepEqual(await people("bcc"), ["oculta@cliente.example"]);
			await write("Va el presupuesto.");
			await browser.evaluate(`(() => {
				const data = new DataTransfer();
				data.items.add(new File(["hola"], "presupuesto ñ.txt", { type: "text/plain" }));
				const field = ${q("[data-mail-composer] input[type=file]")};
				field.files = data.files;
				field.dispatchEvent(new Event("change", { bubbles: true }));
			})()`);
			await has("[data-mail-attached^=presupuesto]");
			await press("[data-mail-send]");
			await browser.wait(`${q("[data-mail-composer]")}?.innerText.includes("Elegí desde") === true`);
			assert.equal(got(), before + 2);
			await browser.click("[data-mail-sender]");
			await browser.click("[data-mail-option^='nadie.de.prueba@gmail.com']");
			await browser.wait(`${q("[data-mail-from]")}.dataset.mailFrom === "nadie.de.prueba@gmail.com"`);
			await kept();
			await shot("11-nuevo-completo", "[data-mail-composer]");
			// Left and taken up again from the drafts.
			await list();
			await browser.click("[data-mail-place]");
			await browser.click(`[data-mail-option="${language === "es" ? "Borradores" : "Drafts"}"]`);
			await has("[data-mail-draft=Presupuesto]");
			await shot("12-borradores");
			await browser.click("[data-mail-draft=Presupuesto]");
			await browser.wait(`${q("[data-mail-composer=new]")}?.checkVisibility() === true`);
			await browser.wait(`${q("[data-mail-send]")}?.disabled === false`);
			await press("[data-mail-send]");
			for (let tries = 0; tries < 200 && smtp.gmail.got.length < 2; tries += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.equal(smtp.gmail.got.length, 2);
			const { from, to, raw } = smtp.gmail.got[1]!;
			assert.deepEqual(
				[from, [...to].sort()],
				["nadie.de.prueba@gmail.com", ["bruno@taller.example", "oculta@cliente.example"]],
			);
			assert.doesNotMatch(raw, /oculta/);
			assert.match(raw, /presupuesto%20%C3%B1\.txt/);
			assert.equal(await browser.evaluate("window.robbed ?? null"), null);
			assert.deepEqual(
				out.seen.filter((each) => each.includes("robo")),
				[],
			);
		} finally {
			await page.close(context);
			await out.close();
		}
	});

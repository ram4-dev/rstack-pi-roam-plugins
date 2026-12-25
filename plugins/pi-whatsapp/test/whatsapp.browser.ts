// The section in a real browser, over an invented WhatsApp: npm run test:browser, with CHROMIUM_BIN; pictures go to
// PI_ROAM_SHOTS. BESIDE: other plugins' folders, comma-separated.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { ANA, GROUP, HISTORY, inside, message, outside, PNG, ROOT } from "./world.ts";

const BESIDE = (process.env.BESIDE ?? "").split(",").filter((each) => each !== "");
const fits = "document.documentElement.scrollWidth <= innerWidth";

for (const [language, scheme] of [
	["es", "dark"],
	["en", "light"],
] as const)
	it(`links, reads, answers and asks (${language})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		const faux = fauxProvider({ provider: "faux" });
		const out = outside({ provider: faux.provider });
		const plugins = [ROOT, TEST_MODEL_PROVIDER, ...BESIDE];
		const page = await openPage({ plugins, as: owner, viewport: DESKTOP }, context);
		const { browser, server } = page;
		try {
			await browser.colorScheme(scheme);
			const w = await inside(server);
			await testModelProvider(server, { workspace: w.pi, by: w.owner }, context);
			await (await server.client(w.owner, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
				context,
			);
			const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
			const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
			const gone = (selector: string) => browser.wait(`${q(selector)} === null`);
			const says = (selector: string, words: string) =>
				browser.wait(`${q(selector)}?.innerText.includes(${JSON.stringify(words)}) === true`);
			const shot = async (name: string) => {
				await browser.settled("[data-wa-board]");
				await browser.screenshot(join(SHOTS, `${language}-${name}.png`));
			};
			const fill = (selector: string, value: string) =>
				browser.evaluate(`(() => {
					const field = ${q(selector)};
					const kind = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
					Object.getOwnPropertyDescriptor(kind.prototype, "value").set.call(field, ${JSON.stringify(value)});
					field.dispatchEvent(new Event("input", { bubbles: true }));
				})()`);
			const enter = async () => {
				const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
				await browser.call("Input.dispatchKeyEvent", { ...key, type: "keyDown", text: "\r" });
				await browser.call("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
			};

			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-wa-open]");
			await browser.click("[data-wa-open]");
			await has("[data-wa-link]");
			const inTree = `${q("[data-coding-places] li:has(> div [data-wa-icon])")}`;
			assert.notEqual(await browser.evaluate(`${inTree}?.checkVisibility()`), true, "once in the bar");
			await shot("01-sin-vincular");
			await browser.click("[data-wa-link]");
			await has("[data-wa-qr]");
			await shot("02-qr");
			await browser.click("[data-wa-by-code]");
			await fill("[data-wa-number]", "15 0000 0000");
			await browser.wait(`${q("[data-wa-will]")}?.dataset.waWill === undefined`);
			await fill("[data-wa-number]", "+54 11 1234 5678");
			await browser.wait(`${q("[data-wa-will]")}?.dataset.waWill === "5491112345678"`);
			await says("[data-wa-will]", "+54 9 11 1234 5678");
			assert.deepEqual(out.state.asked, []);
			// Refused: why it may be, and what tells it apart for who helps.
			out.state.answers = 400;
			await browser.click("[data-wa-get-code]");
			await has("[data-wa-stopped=codeRefused]");
			await browser.click("[data-wa-details] summary");
			await says("[data-wa-details]", "refused 400");
			await shot("03-rechazado");
			out.state.answers = undefined;

			// On the phone that has WhatsApp, the code goes first; it is there again after the page is.
			await browser.size(PHONE);
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-wa-open]");
			await browser.evaluate(`${q("[data-wa-open]")}.click()`);
			await has("[data-wa-number]");
			assert.equal(await browser.evaluate(`${q("[data-wa-link]")}.checkVisibility()`), false);
			await fill("[data-wa-number]", "+54 9 11 1234 5678");
			await shot("03-celular-numero");
			await browser.click("[data-wa-get-code]");
			await says("[data-wa-code]", "ABCD-1232");
			await browser.wait(`Number(${q("[data-wa-left]")}?.dataset.waLeft) > 150`);
			assert.ok(await browser.evaluate(fits), "the code fits a phone");
			await shot("03-celular-codigo");
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-wa-open]");
			await browser.evaluate(`${q("[data-wa-open]")}.click()`);
			await says("[data-wa-code]", "ABCD-1232");
			await browser.click("[data-wa-another]");
			await says("[data-wa-code]", "ABCD-1233");
			await browser.size(DESKTOP);
			await out.scan();
			await out.emit("messaging-history.set", HISTORY());
			await has("[data-wa-row='Ana Ríos']");
			await has("[data-wa-pick]");
			await shot("04-chats");

			// A chat: read by being opened, its picture brought by itself through an address of its own.
			await out.arrive(
				message(ANA, {
					imageMessage: {
						mimetype: "image/png",
						caption: "El patio",
						fileLength: PNG.length,
						width: 4,
						height: 3,
					},
				}),
				message(ANA, {
					audioMessage: { mimetype: "audio/ogg; codecs=opus", ptt: true, seconds: 14, fileLength: 9_000 },
				}),
				message(ANA, "Mirá https://ejemplo.example/plano y decime"),
			);
			assert.deepEqual(out.read, []);
			await browser.click("[data-wa-row='Ana Ríos']");
			await has("[data-wa-chat='Ana Ríos']");
			await browser.wait(`${q("[data-wa-picture]")}?.naturalWidth === 1`);
			// In sight, and nobody was told; the person says it.
			await has("[data-wa-untold]");
			await new Promise((resolve) => setTimeout(resolve, 700));
			assert.deepEqual(out.read, []);
			await shot("05-chat-sin-avisar");
			await browser.click("[data-wa-tell]");
			await gone("[data-wa-untold]");
			for (let tries = 0; tries < 100 && out.read.length === 0; tries += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.equal(out.read.length, 4);
			assert.equal(
				await browser.evaluate(`${q("[data-wa-item] a[href^='https://ejemplo']")}.rel`),
				"noopener noreferrer",
			);
			// The bar and the list say so too.
			await browser.wait(`${q("[data-wa-row='Ana Ríos']")}.dataset.unread === undefined`);
			await says("[data-wa-row='Ana Ríos']", "plano");
			// Read isn't answered: she still waits, until the person says otherwise, or takes it back.
			await browser.wait(`${q("[data-wa-waits]")}?.dataset.waWaits === "1"`);
			await browser.click("[data-wa-act=done]");
			await gone("[data-wa-waits]");
			await out.arrive(message(ANA, "¿Lo viste?"));
			await browser.wait(`${q("[data-wa-waits]")}?.dataset.waWaits === "1"`);
			await browser.click("[data-wa-view=waits]");
			await browser.wait(`document.querySelectorAll("[data-wa-row]").length === 1`);
			await shot("05-te-esperan");
			await browser.click("[data-wa-view=all]");
			await browser.click("[data-wa-act=mute]");
			await has("[data-wa-row='Ana Ríos'][data-muted]");
			assert.deepEqual(out.changed.at(-1), { chat: ANA, what: { mute: -1 } });
			await browser.click("[data-wa-act=unmute]");
			await gone("[data-wa-row='Ana Ríos'][data-muted]");
			await browser.click("[data-wa-act=archive]");
			await gone("[data-wa-row='Ana Ríos']");
			await browser.click("[data-wa-act=unarchive]");
			await has("[data-wa-row='Ana Ríos']");

			// A draft of the AI goes to the box and no further; the person sends it.
			faux.setResponses([
				fauxAssistantMessage(
					"Ana pide el presupuesto de Córdoba y tu opinión sobre el plano.\n- Quedaste en mandarlo mañana.",
				),
				fauxAssistantMessage("¡Buenísimo el patio! Hoy te paso el presupuesto."),
			]);
			await browser.click("[data-wa-ai]");
			await browser.wait(`${q("[data-wa-ask=summary]")}?.disabled === false`);
			await browser.click("[data-wa-ask=summary]");
			await says("[data-wa-answer=summary]", "Córdoba");
			await shot("06-resumen");
			await browser.click("[data-wa-ask=reply]");
			await says("[data-wa-answer=reply]", "presupuesto");
			await browser.click("[data-wa-use]");
			await gone("[data-wa-assistant]");
			assert.match((await browser.evaluate(`${q("[data-wa-write]")}.value`)) as string, /^¡Buenísimo/);
			assert.deepEqual(out.sent, [], "nothing goes by itself");
			await browser.click("[data-wa-reply=ANA1]");
			await has("[data-wa-quoting]");
			await shot("07-borrador");
			await browser.click("[data-wa-write]");
			await enter();
			await gone("[data-wa-quoting]");
			assert.deepEqual(out.sent, [
				{ to: ANA, text: "¡Buenísimo el patio! Hoy te paso el presupuesto.", quoted: "ANA1" },
			]);
			await browser.wait(`${q("[data-wa-write]")}.value === ""`);
			await gone("[data-wa-waits]");
			await gone("[data-wa-untold]");

			// Not sure that it went: said, and the words stay.
			out.state.fails = async () => Promise.reject(new Error("Timed Out"));
			await fill("[data-wa-write]", "¿Te llegó?");
			await browser.click("[data-wa-send]");
			await browser.wait(`/confirm/i.test(${q("[data-wa-chat]")}.innerText)`);
			assert.equal(await browser.evaluate(`${q("[data-wa-write]")}.value`), "¿Te llegó?");
			await shot("08-sin-confirmar");
			out.state.fails = undefined;
			await fill("[data-wa-write]", "");

			// Found by its words, and shown in its chat.
			await fill("[data-wa-search]", "carbon");
			await has("[data-wa-found=G1]");
			await shot("09-buscar");
			await browser.click("[data-wa-found=G1]");
			await has("[data-wa-item=G1][data-sought]");
			await fill("[data-wa-search]", "");
			await shot("10-grupo");
			await out.arrive(message(GROUP, "Yo llevo el pan 🥖", { who: ANA, id: "G3" }));
			await has("[data-wa-item=G3]");
			await browser.click("[data-wa-view=archived]");
			await has("[data-wa-row=Bruno]");
			await browser.click("[data-wa-view=all]");
			await has("[data-wa-row='Ana Ríos']");

			// On a phone.
			await browser.size(PHONE);
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-wa-open]");
			await browser.evaluate(`${q("[data-wa-open]")}.click()`);
			await has("[data-wa-row='Ana Ríos']");
			assert.ok(await browser.evaluate(fits), "the chats fit a phone");
			await shot("11-celular-chats");
			await browser.click("[data-wa-row='Ana Ríos']");
			await has("[data-wa-chat]");
			await new Promise((resolve) => setTimeout(resolve, 500));
			assert.ok(await browser.evaluate(fits), "a chat fits a phone");
			assert.ok(
				await browser.evaluate(`${q("[data-wa-write]")}.getBoundingClientRect().bottom <= innerHeight`),
				"the box to write in is in sight",
			);
			await shot("12-celular-chat");
			await browser.click("[data-wa-ai]");
			await has("[data-wa-assistant]");
			assert.ok(await browser.evaluate(fits), "and the AI");
			await shot("13-celular-ia");
			await browser.click("[data-wa-back]");
			await has("[data-wa-settings]");
			await browser.click("[data-wa-settings]");
			await has("[data-wa-unlink]");
			await shot("14-celular-telefono");
			await browser.click("[data-wa-unlink]");
			const agree = `[...document.querySelectorAll("[role=alertdialog] button, [role=dialog] button")].findLast((each) => each.checkVisibility() && /^(Unlink|Desvincular)$/.test(each.innerText.trim()))`;
			await browser.wait(`${agree} !== undefined`);
			await browser.evaluate(`${agree}.click()`);
			await has("[data-wa-link]");
			assert.equal(out.state.loggedOut, 1);
			assert.deepEqual(browser.errors, []);
		} catch (error) {
			await browser.screenshot(join(SHOTS, `${language}-fallo.png`)).catch(() => undefined);
			console.log(out.heard.slice(-3).join("\n"));
			throw error;
		} finally {
			await page.close(context);
			out.end();
		}
	});

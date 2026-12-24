// Mail and its agents in a real browser, dark, over invented mail: npm run test:browser, with CHROMIUM_BIN; pictures go
// to PI_ROAM_SHOTS. BESIDE: other plugins' folders, comma-separated.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, inside, outside, ROOT } from "./world.ts";

const ACCESS = fileURLToPath(new URL("../../pi-agent-access/", import.meta.url));
const BESIDE = (process.env.BESIDE ?? "").split(",").filter((each) => each !== "");
const T = "tools.ram4__agent_access__access__";
const ANSWER =
	"Hola, Ana:\n\nSí, lo vi. Las 20 horas no se acumulan de un mes al otro; si un mes sobran, las usamos para mejoras.\n\nTe lo devuelvo firmado hoy.\n\nNadie";

for (const [language, size] of [
	["es", "escritorio"],
	["es", "celular"],
	["en", "escritorio"],
] as const)
	it(`hands over, drafts, lets in and cuts (${language}, ${size})`, { skip: BROWSER_SKIP }, async () => {
		await mkdir(SHOTS, { recursive: true });
		const phone = size === "celular";
		const out = await outside();
		const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
		const to = { To: "nadie.de.prueba@icloud.com" };
		out.icloud.arrive(
			mail(
				"Ana Ríos <ana@cliente.example>",
				"Contrato de soporte: falta tu visto",
				"Nadie, ¿pudiste verlo? Me falta saber si las 20 horas se acumulan de un mes al otro.\n\nGracias,\nAna",
				to,
				ago(2),
			),
		);
		out.icloud.arrive(
			mail(
				"Bruno Paz <bruno@taller.example>",
				"Consulta por un presupuesto",
				"Buenas. Quiero una página.",
				to,
				ago(5),
			),
		);
		const page = await openPage(
			{ plugins: [ROOT, ACCESS, TEST_MODEL_PROVIDER, ...BESIDE], as: owner, viewport: phone ? PHONE : DESKTOP },
			context,
		);
		const { browser, server } = page;
		try {
			await browser.colorScheme("dark");
			const w = await inside(server);
			await (await server.client(w.owner, context)).root(
				async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
				context,
			);
			const code = `const [one] = await ${T}list({}); await ${T}read({ source: one.source, scope: one.scope, unread: false, limit: 10 }); return await ${T}draft({ source: one.source, scope: one.scope, text: ${JSON.stringify(ANSWER)} })`;
			const script = [
				callAnswer("codemode", { code }),
				"Ana pregunta si las 20 horas se acumulan. Te dejé un borrador de respuesta.",
			];
			await testModelProvider(server, { workspace: w.pi, by: w.owner, script }, context);
			const done = await w.connect((connect, ctx) =>
				connect.password(
					{
						...{ kind: "icloud", name: "iCloud", address: "nadie.de.prueba@icloud.com", others: [] },
						...{ password: APP_PASSWORD, from: w.pi },
					},
					ctx,
				),
			);
			assert.equal(done.kind, "done");
			const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
			const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
			const gone = (selector: string) => browser.wait(`${q(selector)} === null`);
			const shot = async (name: string) => {
				await new Promise((resolve) => setTimeout(resolve, 700));
				assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), `${name} fits`);
				await browser.screenshot(join(SHOTS, `${language}-${size}-${name}.png`));
			};
			/** With a finger on a phone: there a sheet takes a mouse's press for the start of a drag. */
			const tap = async (selector: string) => {
				if (!phone) return browser.click(selector);
				await browser.evaluate(`${q(selector)}.scrollIntoView({ block: "center" })`);
				const { x, y, width, height } = await browser.box(selector);
				const touchPoints = [{ x: x + width / 2, y: y + height / 2 }];
				await browser.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
				await browser.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
			};
			const list = async () => {
				await browser.click(phone ? "[data-mail-back]" : "[data-mail-board] [data-pane-tab] [role=tab]");
				await browser.wait(`${q("[data-mail-list]")}?.checkVisibility() === true`);
			};
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-mail-open]");
			await browser.evaluate(`${q("[data-mail-open]")}.click()`);
			await has("[data-mail-row^=Contrato]");
			await browser.click("[data-mail-row^=Contrato]");
			await has("[data-mail-body=text]");
			await browser.click("[data-access-hand]");
			await has("[data-access-sheet=conversation]");
			await browser.wait(`${q("[data-access-give]")}?.disabled === false`);
			await shot("1-pasar");
			await tap("[data-access-give]");
			await gone("[data-access-sheet]");
			await has("[data-access-draft=answer]");
			await browser.evaluate(`${q("[data-access-draft]")}.scrollIntoView({ block: "end" })`);
			assert.ok(
				await browser.evaluate(
					`(() => { const text = ${q("[data-access-text]")}; return text.scrollHeight <= text.clientHeight + 2; })()`,
				),
				"the whole draft shows",
			);
			await shot("2-borrador");

			await list();
			await has("[data-mail-list] [data-access-count='1']");
			await shot("3-bandeja");
			await browser.click("[data-mail-agents]");
			await has("[data-access-overview] [data-access-draft]");
			await browser.click("[data-access-let-in]");
			await has("[data-access-sheet=folders] [data-access-scope]");
			await new Promise((resolve) => setTimeout(resolve, 700));
			await tap("[data-access-scope]");
			await has("[data-access-scope][data-checked]");
			await shot("4-dar-acceso");
			await tap("[data-access-give]");
			await gone("[data-access-sheet]");
			await browser.wait(`document.querySelectorAll("[data-access-row]").length === 2`);
			assert.equal(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-coding-places] [data-access-icon]")].some((each) => each.checkVisibility())`,
				),
				false,
				"no entry of its own in the bar",
			);
			await shot("5-agentes");
			await browser.click("[data-access-row] [data-access-cut]");
			await browser.wait(`document.querySelectorAll("[data-access-row]").length === 1`);
			await browser.click("[data-access-discard]");
			await browser.wait(`document.querySelectorAll("[data-access-overview] [data-access-draft]").length === 1`);

			// The reader's own chat, where it answered.
			await browser.click("[data-access-row] [data-access-open]");
			await browser.wait(`document.body.innerText.includes("Te dejé un borrador")`);
			await shot("6-lector");
		} finally {
			await page.close(context);
			await out.close();
		}
	});

// «Reply», pressed as soon as it shows, opens the editor every time: neither what opening a mail does nor its words
// coming in swallow it. As `mail.browser.ts`.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, inside, outside, ROOT } from "./world.ts";

const TIMES = 24;
it("opens the editor at each press", { skip: BROWSER_SKIP }, async () => {
	const out = await outside();
	const to = { To: "nadie.de.prueba@icloud.com" };
	const html = { ...to, "Content-Type": "text/html; charset=utf-8" };
	for (let n = 0; n < TIMES; n += 1)
		out.icloud.arrive(
			n % 2 === 0
				? mail("Ana <ana@x.example>", `Corto ${n}.`, "Dale.", to)
				: mail("Ana <ana@x.example>", `Largo ${n}.`, `<p>${"Muchas palabras. ".repeat(40)}</p>`, html),
		);
	const page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
	const { browser, server } = page;
	try {
		const w = await inside(server);
		await w.connect((connect, ctx) =>
			connect.password(
				{ kind: "icloud", name: "iCloud", address: to.To, others: [], password: APP_PASSWORD, from: w.pi },
				ctx,
			),
		);
		await w.mine((all) => all[0]?.unread === TIMES && !all[0].filling, "the mail");
		await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-mail-open]") !== null`);
		await browser.evaluate(`document.querySelector("[data-mail-open]").click()`);
		const missed: string[] = [];
		for (let n = 0; n < TIMES; n += 1) {
			const subject = `${n % 2 === 0 ? "Corto" : "Largo"} ${n}.`;
			await browser.wait(`document.querySelector('[data-mail-row="${subject}"]')?.checkVisibility() === true`);
			await browser.evaluate(`document.querySelector('[data-mail-row="${subject}"]').click()`);
			// Where it is as it is first seen, and pressed there a moment after, as a hand does.
			const at = `(() => {
				const thread = document.querySelector('[data-mail-thread="${subject}"]');
				const button = thread?.querySelector("[data-mail-answer=answer]");
				if (!button?.checkVisibility({ visibilityProperty: true })) return null;
				const { x, y, width, height } = button.getBoundingClientRect();
				return { x: x + width / 2, y: y + height / 2 };
			})()`;
			await browser.wait(`${at} !== null`);
			const spot = (await browser.evaluate(at)) as { x: number; y: number };
			await new Promise((resolve) => setTimeout(resolve, (n % 5) * 20));
			for (const type of ["mousePressed", "mouseReleased"])
				await browser.call("Input.dispatchMouseEvent", { type, ...spot, button: "left", clickCount: 1 });
			let opened = false;
			for (let tries = 0; tries < 60 && !opened; tries += 1) {
				await new Promise((resolve) => setTimeout(resolve, 50));
				opened = (await browser.evaluate(
					`document.querySelector('[data-mail-thread="${subject}"] [data-mail-composer]') !== null`,
				)) as boolean;
			}
			if (!opened) missed.push(subject);
			await browser.click("[data-mail-board] [data-pane-tab] [role=tab]");
		}
		assert.deepEqual(missed, []);
	} finally {
		await page.close(context);
		await out.close();
	}
});

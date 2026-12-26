// Asking an agent to see to what the Inbox has, in a real browser: `inbox.browser.ts` says what it stands on.
import { it } from "node:test";
import { BROWSER_SKIP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { ALL, during, start } from "./browser-world.ts";

it("the sheet, in a computer and in a phone", { skip: BROWSER_SKIP }, async () => {
	const p = await start(ALL);
	await during(p, async () => {
		await p.link();
		await p.accounts();
		await p.open();
		await p.waits(2);
		await p.press("[data-inbox-row='Contrato: falta tu visto']");
		await p.press("[data-inbox-ask]");
		await p.has("[data-inbox-errand] [data-inbox-given]");
		await p.browser.wait(`document.querySelector("[data-inbox-given]").innerText.includes("pudiste") `);
		await p.shot("pedir-1-computadora", "[data-inbox-errand]");
		await p.browser.size(PHONE);
		await p.shot("pedir-2-celular", "[data-inbox-errand]");
	});
});

// What `source.web.ts` gives, taken by a plugin that isn't this one; and each without the other.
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
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ANA, HISTORY, inside, outside, ROOT } from "./world.ts";

it("another list shows, opens, answers and acts; without WhatsApp, it goes on", { skip: BROWSER_SKIP }, async () => {
	const work = mkdtempSync(join(tmpdir(), "wa-otra-"));
	const other = join(work, "otra");
	cpSync(join(ROOT, "test/otra"), other, { recursive: true });
	const web = join(other, "web.tsx");
	writeFileSync(web, readFileSync(web, "utf8").replace("../../source.web.ts", "./source.web.ts"));
	cpSync(join(ROOT, "source.web.ts"), join(other, "source.web.ts"));
	mkdirSync(join(work, "node_modules"));
	symlinkSync(realpathSync(join(ROOT, "node_modules/@earendil-works")), join(work, "node_modules/@earendil-works"));
	const out = outside();
	try {
		const page = await openPage({ plugins: [ROOT, other], as: owner, viewport: DESKTOP }, context);
		const { browser, server } = page;
		const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
		const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
		const press = (selector: string) => browser.evaluate(`${q(selector)}.click()`);
		try {
			const w = await inside(server);
			await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
			await has("[data-otra=off]");
			const inBar = `[...document.querySelectorAll("[data-coding-rail] [data-wa-icon]")].some((each) => each.checkVisibility())`;
			await browser.wait(`${inBar} === false`);
			await w.connect((connect, ctx) => connect.link({}, ctx));
			await w.mine((line) => line.qr !== undefined, "the QR");
			await out.scan();
			await out.emit("messaging-history.set", HISTORY());
			await has("[data-otra=on][data-otra-waits='1'][data-otra-from='+5491100000000']");
			await has("[data-otra-row='Ana Ríos'][data-waits=true]");
			await has("[data-otra-row='Asado del sábado'][data-waits=false]");
			await press("[data-otra-row='Ana Ríos']");
			await has("[data-wa-chat='Ana Ríos']");
			await has("[data-wa-untold]");
			await has("[data-otra-waits='0']");
			assert.deepEqual(out.read, []);
			await press("[data-otra-act='Ana Ríos mute']");
			await has("[data-otra-act='Ana Ríos unmute']");
			assert.deepEqual(out.changed, [{ chat: ANA, what: { mute: -1 } }]);
			await browser.evaluate(`(() => {
				const field = ${q("[data-wa-write]")};
				Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, "Va");
				field.dispatchEvent(new Event("input", { bubbles: true }));
			})()`);
			await browser.wait(`${q("[data-wa-send]")}.disabled === false`);
			await press("[data-wa-send]");
			await has("[data-otra-waits='0']");
			assert.deepEqual(out.sent, [{ to: ANA, text: "Va" }]);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
		const alone = await openPage({ plugins: [other], as: owner, viewport: DESKTOP }, context);
		try {
			await alone.open(`/?app=${CodingApp}`);
			await alone.browser.wait(`${q("[data-otra=none]")} !== null`);
			assert.deepEqual(alone.browser.errors, []);
		} finally {
			await alone.close(context);
		}
	} finally {
		out.end();
		rmSync(work, { recursive: true, force: true });
	}
});

// A browser as somebody plays with it.
import { join } from "node:path";
import { SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Browser, type PagePerson, PHONE, SHOTS, type TestServer } from "@earendil-works/pi-roam/v1/testing";
import { asServer } from "./world.ts";

export const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
export const fits = "document.documentElement.scrollWidth <= innerWidth";
export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** `browser`, as somebody plays with it. */
export function hands(browser: Browser) {
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const press = async (selector: string) => {
		await browser.wait(
			`${q(selector)} !== null && !${q(selector)}.disabled && ${q(selector)}.ariaDisabled !== 'true'`,
		);
		await browser.evaluate(`${q(selector)}.click()`);
	};
	return {
		...{ browser, has, press },
		gone: (selector: string) => browser.wait(`${q(selector)} === null`),
		text: (selector: string) => browser.evaluate<string>(`${q(selector)}?.innerText ?? ""`),
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		open: async () => {
			await has("[data-battle-open]");
			// Pi may still be choosing what a page just opened shows, over what was pressed meanwhile.
			for (let tries = 0; tries < 10; tries++) {
				await browser.evaluate(`${q("[data-battle-open]")}?.click()`);
				for (let times = 0; times < 20; times++) {
					await pause(100);
					if (await browser.evaluate(`${q("[data-battle-page]")} !== null`)) return;
				}
			}
			await has("[data-battle-page]");
		},
	};
}
export type Hands = ReturnType<typeof hands>;

/** The second person's browser, signed in as openPage signs in the first's. */
export async function another(t: TestServer, who: PagePerson, viewport = PHONE): Promise<Browser> {
	const { person, name } = who;
	const { token } = await asServer(t, async (ctx) =>
		(await ctx.get(SignIns, {})).issue(
			{ person, name, provider: "test", subject: person, label: "browser test", kind: "browser" },
			ctx,
		),
	);
	const browser = await Browser.start();
	await browser.size(viewport);
	await browser.open(`http://127.0.0.1:${t.port}/_pi-roam/signed-in`);
	await browser.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
	return browser;
}

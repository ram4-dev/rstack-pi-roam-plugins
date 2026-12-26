// The glass look on a real Pi: it reads on every screen, nothing in it is out of reach, it wins over RAM4's look and it
// leaves without a trace. PI_ROAM_SHOTS: where the pictures go. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { it } from "node:test";
import { BROWSER_SKIP, type Browser } from "@earendil-works/pi-roam/v1/testing";
import { DIM_TEXTS, LOOK_OF_PAGE, PRESSABLE } from "./page-checks.ts";
import { at, dressed, GLASS, LOOK, PHONE, sharp, WIDE } from "./world.ts";

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
const WORN = `document.documentElement.getAttribute("data-glass")`;
const APPS = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail")];

/** The system's own answers to a page that asks. */
const asks = (browser: Browser, features: Readonly<Record<string, string>>) =>
	browser.call("Emulation.setEmulatedMedia", {
		features: Object.entries(features).map(([name, value]) => ({ name, value })),
	});

/** Reads the screen in both themes, and leaves a picture of each. */
async function reads(p: Awaited<ReturnType<typeof dressed>>, name: string, faults: string[]) {
	for (const scheme of ["dark", "light"] as const) {
		await p.browser.colorScheme(scheme);
		await rest(700);
		await p.shot(`${name}-${scheme}`);
		faults.push(...(await p.browser.evaluate<string[]>(DIM_TEXTS)).map((each) => `${name} ${scheme}: ${each}`));
	}
	const pressed = await p.browser.evaluate<Record<string, boolean>>(PRESSABLE);
	faults.push(
		...Object.entries(pressed)
			.filter(([, reached]) => !reached)
			.map(([each]) => `${name}: ${each} is covered`),
	);
}

const leave = async (browser: Browser) => {
	for (const type of ["keyDown", "keyUp"])
		await browser.call("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
};

it("every screen reads and answers, on a desktop", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ viewport: WIDE });
	const { browser, press, has } = p;
	const faults: string[] = [];
	try {
		await sharp(browser, WIDE);
		await p.collie();
		await browser.wait(`${WORN} === "lens"`);
		await reads(p, "collie", faults);
		await press("[data-captain-crew] [data-coding-more], [data-coding-more]");
		await has("[role=menu]");
		await reads(p, "menu", faults);
		await leave(browser);
		await p.talk(2);
		await reads(p, "chat", faults);
		await p.inbox();
		await reads(p, "inbox", faults);
		await press("[data-inbox-row^='Contrato']");
		await has("[data-mail-thread]");
		await reads(p, "mail", faults);
		await press("[data-command-menu-button]");
		await has("[role=dialog]");
		await reads(p, "buscar", faults);
		await leave(browser);
		await press("[data-account]");
		await press("[data-me-section='preferences']");
		await has("[data-preference-choice='ram4.glass.amount']");
		await reads(p, "preferencias", faults);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

it("every screen reads and answers, on a phone", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ viewport: PHONE });
	const faults: string[] = [];
	try {
		await sharp(p.browser, PHONE);
		await p.collie();
		await reads(p, "cel-collie", faults);
		await p.press("[data-coding-rail-open]");
		await p.has("[data-coding-drawer]");
		await reads(p, "cel-barra", faults);
		await leave(p.browser);
		await p.talk(1);
		await reads(p, "cel-chat", faults);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

for (const [name, beside] of [
	["RAM4's look", [LOOK]],
	["Pi's own look", []],
] as const)
	it(`on it wins over ${name}, off it leaves no trace, and nothing loads again`, { skip: BROWSER_SKIP }, async () => {
		const p = await dressed({ plugins: [...APPS, ...beside], post: false, flock: [] });
		const { browser, turn } = p;
		try {
			const look = () => browser.evaluate(LOOK_OF_PAGE);
			const settle = async (worn: boolean) => {
				await browser.wait(`(${WORN} !== null) === ${worn}`);
				await rest(1500);
			};
			await p.install();
			await p.talk(1);
			await rest(3000);
			await settle(false);
			const before = await look();
			await browser.evaluate(`window.stays = true`);
			await turn(true);
			await settle(true);
			assert.equal(
				await browser.evaluate(
					`getComputedStyle(document.body).getPropertyValue("--semantic-color-background-canvas")`,
				),
				await browser.evaluate(`getComputedStyle(document.body).getPropertyValue("--glass-ground")`),
			);
			assert.notDeepEqual(await look(), before);
			await turn(false);
			await settle(false);
			assert.deepEqual(await look(), before);
			assert.equal(await browser.evaluate(`window.stays`), true, "the same page all along");
		} finally {
			await p.end();
		}
	});

it("follows the person's setting and the system's", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ plugins: [GLASS], post: false, flock: [] });
	const { browser } = p;
	const behind = `getComputedStyle(document.querySelector("[data-composer]")).backdropFilter`;
	const window = `getComputedStyle(document.querySelector("[role=dialog]")).backdropFilter`;
	try {
		await p.talk(1);
		// Automatic may have gone down a step already: the machine that tests is a slow one.
		await p.glass(1);
		await browser.wait(`${WORN} === "lens" && ${behind}.includes("url(")`);
		for (const [name, value] of [
			["prefers-reduced-transparency", "reduce"],
			["prefers-contrast", "more"],
		] as const) {
			await asks(browser, { [name]: value });
			await browser.wait(`${WORN} === "solid" && ${behind} === "none"`);
			await asks(browser, {});
			await browser.wait(`${WORN} === "lens"`);
		}
		await browser.wait(`${window}.includes("url(")`);
		await p.glass(2);
		await browser.wait(`${window} === "none"`);
		await browser.wait(`${WORN} === "solid"`);
	} finally {
		await p.end();
	}
});

it(
	"Automatic gives way where scrolling stays slow, not for a jerk, and comes back",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await dressed({ plugins: [GLASS], post: false, flock: [] });
		const { browser } = p;
		/** Short flicks, as a hand does, with a rest after each: up and down the chat, for so many frames. */
		const flicks = async (times: number) => {
			for (let n = 0; n < times; n += 1) {
				await browser.evaluate(`new Promise((done) => {
				const chat = document.querySelector("[data-transcript-scroller]");
				const until = performance.now() + 420;
				let way = -24;
				const step = () => {
					const was = chat.scrollTop;
					chat.scrollTop += way;
					if (chat.scrollTop === was) way = -way;
					performance.now() < until ? requestAnimationFrame(step) : done(true);
				};
				step();
			})`);
				await rest(900);
			}
		};
		try {
			await p.talk(3);
			await browser.wait(`${WORN} === "lens"`);
			await browser.evaluate(`void (() => {
			const busy = (ms) => { for (const end = performance.now() + ms; performance.now() < end; ); };
			window.jerk = 0;
			window.slow = false;
			document.addEventListener("scroll", () => {
				if (window.jerk > 0) busy(window.jerk);
				window.jerk = 0;
				if (window.slow && ${WORN} !== "still") busy(80);
			}, { capture: true });
		})()`);
			await browser.evaluate(`void (window.jerk = 400)`);
			await flicks(2);
			assert.equal(await browser.evaluate(WORN), "lens");
			await browser.evaluate(`void (window.slow = true)`);
			await flicks(9);
			assert.equal(await browser.evaluate(WORN), "still");
			await browser.evaluate(`void (window.slow = false)`);
			await rest(21_000);
			assert.notEqual(await browser.evaluate(WORN), "still");
		} finally {
			await p.end();
		}
	},
);

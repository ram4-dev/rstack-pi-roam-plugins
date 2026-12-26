// The air between things, measured on a real Pi full of them: no control against its neighbor, nothing lit against the
// edge of its piece, and on a phone a finger's zone each. At every width, and at 125 %. Run: npm run test:browser.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BROWSER_SKIP } from "@earendil-works/pi-roam/v1/testing";
import { crowded } from "./page-checks.ts";
import { at, dressed, GLASS, LOOK, PHONE } from "./world.ts";

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
const LEAST = { beside: 4, between: 2, edge: 4, words: 8 };
const FULL = [
	...["pi-inbox", "pi-whatsapp", "pi-mail", "pi-working-sessions", "pi-workspaces", "pi-automations"].map(at),
	...[at("pi-side-fullscreen"), at("pi-github-prs"), LOOK, GLASS],
];

type Page = Awaited<ReturnType<typeof dressed>>;

/** Measures the screen as it is, once it is still. */
async function measures(p: Page, name: string, faults: string[], touch = 0) {
	await rest(900);
	const found = await p.browser.evaluate<string[]>(crowded({ ...LEAST, touch }));
	faults.push(...found.map((each) => `${name}: ${each}`));
}

const leave = async ({ browser }: Page) => {
	for (const type of ["keyDown", "keyUp"])
		await browser.call("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
	await rest(400);
};

it("nothing is crowded, on a desktop", { skip: BROWSER_SKIP, timeout: 240_000 }, async () => {
	const p = await dressed({ plugins: FULL, crowded: true });
	const { browser, press, has } = p;
	const faults: string[] = [];
	const opened = async (name: string, opener: string, open: string) => {
		await press(opener);
		await has(open);
		await measures(p, name, faults);
		await leave(p);
	};
	try {
		await p.collie();
		await has("[data-machine]");
		await measures(p, "collie", faults);
		await opened("menu", "[data-captain-crew] [data-coding-more]", "[role=menu]");
		await opened("limits", "[data-limits-bar]", "[data-limits-panel]");
		await opened("machine", "[data-machine]", "[data-machine-detail]");
		await p.talk(1);
		await measures(p, "chat", faults);
		await opened("models", "[data-providers-model-trigger]", "[data-providers-models]");
		// Two views beside the chat: bands of tabs next to each other and one over the other.
		for (const view of ["pi.files.pane", "pi.terminals.pane"]) {
			await press("[data-pane-group-end] button");
			await press(`[data-coding-add-item='${view}']`);
			await has(`[data-pane-tab^='side:${view}']`);
		}
		await measures(p, "tabs", faults);
		for (const [name, width, scale] of [
			["tabs at 125 %", 1152, 1.25],
			["tabs at 1024", 1024, 1],
			["tabs at 768", 768, 1],
		] as const) {
			await browser.call("Emulation.setDeviceMetricsOverride", {
				...{ width, height: 800, deviceScaleFactor: scale, mobile: false },
			});
			await measures(p, name, faults);
		}
		for (const width of [768, 1024, 1200]) {
			await browser.size({ width, height: 800, phone: false });
			await p.collie();
			await measures(p, `collie at ${width}`, faults);
		}
		await browser.size({ width: 768, height: 800, phone: false });
		await press("[data-captains-lobby]");
		await has("[data-lobby=ready]");
		await measures(p, "lobby at 768", faults);
		await browser.size({ width: 1440, height: 900, phone: false });
		await p.inbox();
		await measures(p, "inbox", faults);
		await press("[data-inbox-row^='Contrato']");
		await has("[data-mail-thread]");
		await measures(p, "mail", faults);
		await press("[data-captains-lobby]");
		await has("[data-lobby=ready]");
		await measures(p, "lobby", faults);
		await press("[data-coding-pi-settings]");
		await measures(p, "settings", faults);
		await press("[data-account]");
		await opened("preferences", "[data-me-section='preferences']", "[data-preference-choice]");
		await p.page.open("/?app=pi.chrome.plugins");
		await has("a[data-chrome-plugin]");
		await measures(p, "plugins", faults);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

it("nothing is crowded, and all is as large as a finger, on a phone", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ viewport: PHONE, plugins: FULL, crowded: true });
	const { press, has } = p;
	const faults: string[] = [];
	try {
		await p.collie();
		await measures(p, "collie", faults, 44);
		await press("[data-coding-rail-open]");
		await has("[data-coding-drawer][data-open] [data-machine]");
		await measures(p, "rail", faults, 44);
		await p.talk(1);
		await measures(p, "chat", faults, 44);
		await p.inbox();
		await measures(p, "inbox", faults, 44);
		await press("[data-account]");
		await press("[data-me-section='preferences']");
		await has("[data-preference-choice]");
		await measures(p, "preferences", faults, 44);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

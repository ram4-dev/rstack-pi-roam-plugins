// Dictating in a real browser: the page's own microphone code, over a sound made there. PI_ROAM_SHOTS: where the
// pictures go.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Static, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import { MyPreferences, type PreferenceKey } from "@earendil-works/pi-roam/v1/preferences";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Setup } from "../contract.ts";
import { askedOfHex, installHex, removeHex, tellHex } from "./apart.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const MIC = "[data-dictate]";
const LINE = "[data-dictation-line]";
const FIELD = "[data-message][contenteditable], [data-message] [contenteditable]";
/** A voice of the page's own, in place of a microphone; with one there the person is never asked. */
const VOICE = `navigator.mediaDevices.getUserMedia = async () => {
	const audio = new AudioContext();
	const voice = new OscillatorNode(audio, { frequency: 220 });
	const loud = new GainNode(audio, { gain: 0.25 });
	const to = audio.createMediaStreamDestination();
	voice.connect(loud).connect(to);
	voice.start();
	void audio.resume();
	addEventListener("pointerup", () => audio.resume());
	window.tracks = [...(window.tracks ?? []), ...to.stream.getTracks()];
	return to.stream;
};`;

async function start(
	viewport: Viewport,
	{ language = "es", scheme = "dark" as "dark" | "light", machine = true } = {},
) {
	await mkdir(SHOTS, { recursive: true });
	installHex();
	tellHex({
		says: "Eh, fijate si el worker quedó colgado y, y mergeá la pi ar del Inbox, no la de Mail.",
		takes: 300,
	});
	const page = await openPage({ plugins: [ROOT, LOOK], as: owner, viewport, colorScheme: scheme }, context);
	const { server: t, browser } = page;
	const as = <T>(fn: Parameters<typeof t.host.root<T>>[0]) => t.host.root(fn, context, { principal: page.as });
	const prefer = (key: string, value: unknown) =>
		as(async (ctx) => {
			const mine = await ctx.get(MyPreferences, { key: key as Static<typeof PreferenceKey> });
			return mine.set({ version: 1, value: value as never }, ctx);
		});
	const pi: WorkspaceId = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const here = await as(async (ctx): Promise<MachineId> => {
		const ref = await ctx.get(Machines, { workspace: pi });
		return (await until(ref.machines, ({ rows }) => rows.length > 0, within("a machine", ctx))).rows[0]!.machine;
	});
	await prefer("pi.chrome.language", language);
	if (machine) await prefer(Setup.name, { ...Setup.default, machine: here });
	const session = await t.host.root(async (ctx) => {
		const by = { kind: "person", person: page.as.person } as const;
		const given = { workspace: pi, name: "Migración a Postgres", input: { shared: true }, by };
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, given as never, ctx)).workspace;
	}, context);
	await page.open(`/at/w/${session}?app=${CodingApp}`);
	await browser.wait(`document.querySelector(${JSON.stringify(MIC)})?.disabled === false`);
	// What loads late moves the composer: a press goes where its button is.
	let last = "";
	for (let same = 0; same < 4; await rest(250)) {
		const at = await browser.evaluate<string>(
			`JSON.stringify(document.querySelector("${MIC}").getBoundingClientRect())`,
		);
		same = at === last ? same + 1 : 0;
		last = at;
	}
	await browser.evaluate(VOICE);
	// A real press: a browser lets sound start only then.
	const point = async (type: "pointerdown" | "pointerup") => {
		const { x, y } = await browser.evaluate<{ x: number; y: number }>(`(() => {
			const { x, y, width, height } = document.querySelector("${MIC}").getBoundingClientRect();
			return { x: x + width / 2, y: y + height / 2 };
		})()`);
		const down = type === "pointerdown";
		if (viewport.phone)
			await browser.call("Input.dispatchTouchEvent", {
				type: down ? "touchStart" : "touchEnd",
				touchPoints: down ? [{ x, y }] : [],
			});
		else
			await browser.call("Input.dispatchMouseEvent", {
				...{
					type: down ? "mousePressed" : "mouseReleased",
					x,
					y,
					button: "left",
					buttons: down ? 1 : 0,
					clickCount: 1,
				},
			});
	};
	return {
		...{ page, browser },
		text: () => browser.evaluate<string>(`document.querySelector(${JSON.stringify(FIELD)})?.textContent ?? ""`),
		phase: (kind: string) => browser.wait(`document.querySelector("${MIC}").dataset.dictate === "${kind}"`),
		tap: async () => {
			await point("pointerdown");
			await point("pointerup");
		},
		point,
		key: (key: string, more = "") =>
			browser.evaluate(
				`(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "${key}", bubbles: true, cancelable: true${more} }))`,
			),
		press: (selector: string) => browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`),
		shot: async (name: string) => {
			await rest(500);
			await browser.screenshot(join(SHOTS, `${name}.png`));
		},
		close: () => page.close(context),
	};
}
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

it("a computer: tapped, spoken, written at the caret and never sent", { skip: BROWSER_SKIP }, async () => {
	const { browser, text, phase, tap, key, press, shot, close } = await start(DESKTOP);
	try {
		await browser.evaluate(`document.querySelector(${JSON.stringify(FIELD)}).focus()`);
		await browser.call("Input.insertText", { text: "Antes. Después." });
		// The caret goes between the two sentences.
		for (let i = 0; i < 9; i++)
			await browser.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "ArrowLeft",
				code: "ArrowLeft",
				windowsVirtualKeyCode: 37,
			});
		await tap();
		await phase("listening");
		await browser.wait(
			`Number(getComputedStyle(document.querySelector("${MIC}")).getPropertyValue("--level")) > 0.3`,
		);
		await rest(1_600);
		await shot("escuchando");
		await tap();
		await phase("written");
		const clean = "Fijate si el worker quedó colgado y mergeá la PR del Inbox, no la de Mail.";
		assert.equal(await text(), `Antes. ${clean} Después.`);
		assert.match(await browser.evaluate<string>(`document.querySelector("${LINE}").textContent`), /Saqué: «eh», «y»/);
		assert.equal(await browser.evaluate(`window.tracks.every((each) => each.readyState === "ended")`), true);
		await shot("escrito");
		await press("[data-dictation-swap]");
		const raw = "Eh, fijate si el worker quedó colgado y, y mergeá la PR del Inbox, no la de Mail.";
		assert.equal(await text(), `Antes. ${raw} Después.`);
		await press("[data-dictation-swap]");
		assert.equal(await text(), `Antes. ${clean} Después.`);
		// Nothing was sent.
		assert.equal(await browser.evaluate(`document.querySelectorAll("[data-transcript] [data-row]").length`), 0);
		const [asked] = askedOfHex();
		assert.ok(asked!.bytes! > 1.4 * 32_000 && asked!.bytes! < 6 * 32_000, String(asked!.bytes));
		// Escape throws it away, and it is nobody else's Escape.
		await tap();
		await phase("listening");
		await rest(600);
		await key("Escape");
		await phase("idle");
		assert.equal(await text(), `Antes. ${clean} Después.`);
		assert.equal(askedOfHex().length, 1);
	} finally {
		await close();
	}
});

it("held down, it listens while it is held; the keys do it too", { skip: BROWSER_SKIP }, async () => {
	const { browser, text, phase, point, key, close } = await start(DESKTOP, { language: "en" });
	try {
		tellHex({ says: "listo" });
		await point("pointerdown");
		await phase("listening");
		await rest(900);
		await point("pointerup");
		await browser.wait(`document.querySelector(${JSON.stringify(FIELD)}).textContent.includes("listo")`);
		const mod = `, code: "KeyV", altKey: true, ctrlKey: true`;
		await key("v", mod);
		await phase("listening");
		await rest(700);
		await key("v", mod);
		await browser.wait(`document.querySelector(${JSON.stringify(FIELD)}).textContent === "listo listo"`);
		assert.equal((await text()).trim(), "listo listo");
	} finally {
		await close();
	}
});

it(
	"a machine that can't: said while talking, and the recording waits for the person",
	{ skip: BROWSER_SKIP },
	async () => {
		const { browser, text, phase, tap, press, shot, close } = await start(DESKTOP, { scheme: "light" });
		try {
			removeHex();
			await tap();
			await phase("listening");
			await browser.wait(`document.querySelector("${LINE}").textContent.includes("This device no tiene Hex")`);
			await rest(900);
			await tap();
			await phase("kept");
			assert.equal(await text(), "");
			await shot("guardada");
			// Still not there: still kept.
			await press("[data-dictation-retry]");
			await phase("kept");
			installHex();
			await press("[data-dictation-retry]");
			await phase("written");
			assert.match(await text(), /^Fijate si el worker/);
		} finally {
			await close();
		}
	},
);

it("a phone: the same, with room for a finger, and nothing out of the screen", { skip: BROWSER_SKIP }, async () => {
	const { browser, phase, tap, shot, close } = await start(PHONE);
	try {
		await tap();
		await phase("listening");
		await rest(1_200);
		await shot("celular-escuchando");
		await tap();
		await phase("written");
		await shot("celular-escrito");
		const { wide, button } = await browser.evaluate<{ wide: boolean; button: number }>(`(() => ({
			wide: document.documentElement.scrollWidth > innerWidth,
			button: document.querySelector("${MIC}").getBoundingClientRect().height,
		}))()`);
		assert.equal(wide, false);
		assert.ok(button >= 40, String(button));
	} finally {
		await close();
	}
});

it("with no machine chosen it leads to the setup, where the words are too", { skip: BROWSER_SKIP }, async () => {
	const { browser, phase, tap, press, shot, close } = await start({ ...DESKTOP, height: 1100 }, { machine: false });
	try {
		await tap();
		await phase("noMachine");
		await shot("sin-maquina");
		await press("[data-dictation-setup]");
		await browser.wait(`document.querySelector("[data-dictation-setup-form]") !== null`);
		// The machine chosen there says which models it has.
		const pick = async (row: string, option: string) => {
			const press = (words: string, among: string) =>
				`[...document.querySelectorAll("${among}")].filter((each) => each.textContent.includes("${words}")).at(-1)`;
			const form = "[data-dictation-setup-form] button";
			await browser.evaluate(`${press(row, form)}.click()`);
			const choice = press(option, "[role=menuitemradio], [role=option], [role=radio], [role=menuitem]");
			await browser.wait(`${choice} !== undefined`);
			await browser.evaluate(`${choice}.click()`);
			await browser.wait(`${press(option, form)} !== undefined`);
		};
		await pick("Máquina que escucha", "This device");
		await rest(800);
		await pick("Modelo de voz", "Whisper large-v3-turbo");
		await shot("ajustes");
	} finally {
		await close();
	}
});

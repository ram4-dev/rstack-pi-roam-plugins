// What a flock of 30 costs the sidebar: how much the page asks for, and what is drawn again when one session changes.
// COST=1 prints the numbers. It names nothing of the sheep but at its end, so it measures a version before them too.
// And that the Lobby costs it nothing while it is closed: neither before it is opened nor after.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";
import { makeCollie } from "./more-collies.ts";

const MANY = 30;
const ROWS = `[...document.querySelectorAll("[data-captains] [data-captain-crew]")]`;
/** What the page asked for by name with this flock in 0.14.0, before there was a Lobby, on Pi Roam 1.11.0. */
const BEFORE_LOBBY = {
	"pi.things.selection-list": 4,
	"pi.things.things-list": 5,
	"pi.things.managed-things-list": 3,
	"ram4.captains.captains": 1,
	"ram4.captains.sessions": 2,
	"ram4.captains.logbook": 2,
	"ram4.captains.flock-facts": 1,
	"ram4.captains.rail": 2,
	"ram4.captains.lobby": 0,
};
/** Counts what the page sends, by the object a frame names, and the crew rows whose drawing changes. */
const PROBE = `
	window.sent = [];
	const send = WebSocket.prototype.send;
	WebSocket.prototype.send = function (data) { sent.push(typeof data === "string" ? data : new TextDecoder().decode(data)); return send.call(this, data); };
	window.redrawn = new Map();
	window.watchRows = () => new MutationObserver((all) => {
		for (const { target } of all) {
			const row = (target.nodeType === 1 ? target : target.parentElement)?.closest("[data-captain-crew]");
			if (row) redrawn.set(row.dataset.captainCrew, (redrawn.get(row.dataset.captainCrew) ?? 0) + 1);
		}
	}).observe(document.querySelector("[data-captains]"), { subtree: true, childList: true, attributes: true, characterData: true });
`;

it("asks once for a flock of 30, and draws again only the session that changes", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage({ ...DESKTOP, height: 1500 }, ["ok"]);
	const { browser } = page;
	const metrics = async () => {
		const { metrics } = (await browser.call("Performance.getMetrics")) as {
			metrics: { name: string; value: number }[];
		};
		const of = (name: string) => metrics.find((each) => each.name === name)?.value ?? 0;
		return {
			script: Math.round(of("ScriptDuration") * 1000),
			style: Math.round(of("RecalcStyleDuration") * 1000),
			layout: Math.round(of("LayoutDuration") * 1000),
		};
	};
	const sent = () => browser.evaluate<string[]>("sent");
	try {
		await page.limit(50);
		for (let at = 0; at < MANY; at++) {
			const made = { name: `Oveja ${at}`, brief: "Work.", call: `cost-${at}`, role: "worker" } as const;
			await page.lead((book, ctx) => book.start(made, ctx));
		}
		await page.bookWhen(({ reports }) => reports.length === MANY);
		await browser.call("Performance.enable");
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: PROBE });
		await page.show();
		await browser.wait(`document.querySelector("[data-captains] [data-coding-fold]") !== null`);
		const fold = "[data-captains] [data-coding-fold][aria-expanded=false]";
		if (await browser.evaluate<boolean>(`document.querySelector("${fold}") !== null`)) await browser.click(fold);
		await browser.wait(
			`${ROWS}.length === ${MANY} && ${ROWS}.every((row) => row.querySelector("[data-coding-row]"))`,
		);
		await browser.wait(
			`${ROWS}.every((row) => !row.querySelector("[data-flock-sheep]") || row.dataset.captainSheep)`,
		);
		// Until it is quiet.
		await browser.evaluate(
			"(async () => { for (let before = -1; before !== sent.length; ) { before = sent.length; await new Promise((done) => setTimeout(done, 1500)); } })()",
		);
		const opened = await sent();
		const loaded = await metrics();

		// One of them works, and answers.
		const [one] = await page.lead((book, ctx) => book.listCrew({}, ctx));
		await browser.evaluate("(sent.length = 0, redrawn.clear(), watchRows())");
		const reports = (await page.bookWhen(() => true)).reports.find((each) => each.session === one!.session)!.at;
		await page.lead((book, ctx) => book.tell({ session: one!.session, message: "Again.", call: "cost-again" }, ctx));
		await page.bookWhen((book) => book.reports.find((each) => each.session === one!.session)!.at > reports);
		await browser.evaluate("new Promise((done) => setTimeout(done, 2000))");
		const redrawn = await browser.evaluate<[string, number][]>("[...redrawn]");
		const after = await sent();
		const names = (frames: string[], name: string) => frames.filter((each) => each.includes(name)).length;
		if (process.env.COST !== undefined)
			console.log(
				JSON.stringify({
					opening: {
						frames: opened.length,
						bytes: opened.join("").length,
						facts: names(opened, "flock-facts"),
						...loaded,
					},
					change: { frames: after.length, rows: redrawn.length, mutations: redrawn.map(([, count]) => count) },
				}),
			);
		assert.deepEqual(
			redrawn.map(([session]) => session),
			[one!.session],
		);
		assert.equal(names(opened, "flock-facts"), 1);
		assert.ok(names(opened, "actionablePage") <= 3, "asked by page, never by row");
		assert.deepEqual(
			Object.fromEntries(Object.keys(BEFORE_LOBBY).map((name) => [name, names(opened, name)])),
			BEFORE_LOBBY,
		);
	} finally {
		await page.close(context);
	}
});

it("holds nothing of the Lobby once it is left", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, ["ok"]);
	const { browser, server } = page;
	const quiet = () =>
		browser.evaluate(
			"(async () => { for (let before = -1; before !== sent.length; ) { before = sent.length; await new Promise((done) => setTimeout(done, 1500)); } })()",
		);
	const sent = () => browser.evaluate<string[]>("sent");
	try {
		await makeCollie(page, { name: "Correo", sessions: [{ name: "Rebotes", does: "answers" }] });
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: PROBE });
		await page.open(`/at/w/${pi}?app=${CodingApp}`);
		await browser.wait(`document.querySelectorAll("[data-captains] [data-captain]").length === 2`);
		await quiet();
		assert.deepEqual(
			(await sent()).filter((each) => each.includes("lobby")),
			[],
		);
		await browser.evaluate("(sent.length = 0)");
		await browser.click("[data-captains-lobby]");
		await browser.wait(`document.querySelector("[data-lobby=ready] canvas") !== null`);
		await quiet();
		// A frame of Chord's that holds an object starts with a 1 and the object's number; the one that lets go of it,
		// with a 2. The list of collies and one of each flock's sessions, beside the page's own thing: nothing else, as
		// all the rest the sidebar had.
		const held = (await sent()).filter((each) => each.startsWith("\u0001") && !each.includes("pi.things.locate"));
		assert.deepEqual(held.map((each) => /"selection":"([^"]+)"/.exec(each)?.[1] ?? "the page").sort(), [
			"ram4.captains.captains",
			"ram4.captains.sessions",
			"ram4.captains.sessions",
			"the page",
		]);
		await browser.evaluate("(sent.length = 0)");
		await browser.back();
		await browser.wait(`document.querySelector("[data-lobby]") === null`);
		// Pi keeps what a page held for half a minute, so Back finds it.
		await new Promise((done) => setTimeout(done, 32_000));
		const left = await sent();
		for (const each of held) assert.ok(left.includes(`\u0002${each[1]}`), `still held: ${each}`);
	} finally {
		await page.close(context);
	}
});

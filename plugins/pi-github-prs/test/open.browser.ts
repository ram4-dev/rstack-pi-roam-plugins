// Opening a pull request from everywhere a page names one, in a real browser on a Pi of its own: a common session, a
// view with no session area (`captain-view.tsx`) and, with CAPTAINS set to the Captains plugin's folder, a real captain.
// Run: npm run test:browser; PI_ROAM_SHOTS says where the pictures go, PLUGINS_BESIDE what else runs.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { GithubError } from "../github.ts";
import { say } from "../messages.ts";
import { BESIDE, CAPTAINS, makeCaptain } from "./captain-kit.ts";
import { CAPTAIN_APP, captainStandIn } from "./captain-stand-in.ts";
import { fakeGh, fakeGithub, REF, refusal } from "./fake-github.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PR = `https://github.com/${REF.owner}/${REF.repo}/pull/${REF.number}`;
const NAME = `${REF.owner}/${REF.repo}#${REF.number}`;
const LONG = Array.from({ length: 80 }, (_, at) => `Párrafo ${at} con algo para leer.`).join("\n\n");
const ANSWER = `Lista: ${PR} o [esta](${PR}/files) y ${NAME}.\n\n${LONG}\n\nAl final: [otra vez](${PR}).`;
const WIDE: Viewport = { width: 1720, height: 900, phone: false };

async function start(viewport: Viewport, plugins: readonly string[] = [], locale?: string) {
	await mkdir(SHOTS, { recursive: true });
	const github = fakeGithub();
	const restore = await fakeGh(github);
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER, ...plugins, ...BESIDE], as: owner, viewport },
		context,
	);
	const { browser } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(fn, context);
	if (locale !== undefined) {
		const userAgent = await browser.evaluate<string>("navigator.userAgent");
		await browser.call("Emulation.setUserAgentOverride", { userAgent, acceptLanguage: locale });
	}
	/** Where the characters of `words` show under `selector`: a press there is a press on that text. */
	const spot = (selector: string, words: string) =>
		browser.evaluate<{ x: number; y: number }>(`(() => {
			for (const root of document.querySelectorAll(${JSON.stringify(selector)})) {
				const walker = document.createTreeWalker(root, 4);
				while (walker.nextNode()) {
					const at = walker.currentNode.data.indexOf(${JSON.stringify(words)});
					if (at === -1) continue;
					const range = document.createRange();
					range.setStart(walker.currentNode, at + 3);
					range.setEnd(walker.currentNode, at + 4);
					range.startContainer.parentElement.scrollIntoView({ block: "center" });
					const box = range.getBoundingClientRect();
					return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
				}
			}
			throw new Error("no text " + ${JSON.stringify(words)});
		})()`);
	return {
		...page,
		github,
		asServer,
		async close() {
			try {
				await page.close(context);
			} finally {
				await restore();
			}
		},
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		shows: (words: string, selector = "body") =>
			browser.wait(
				`[...document.querySelectorAll(${JSON.stringify(selector)})].some((each) => each.innerText.includes(${JSON.stringify(words)}))`,
			),
		gone: (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) === null`),
		async pressText(selector: string, words: string, modifiers = 0) {
			await browser.wait(
				`[...document.querySelectorAll(${JSON.stringify(selector)})].some((each) => each.textContent.includes(${JSON.stringify(words)}))`,
			);
			const at = { ...(await spot(selector, words)), button: "left", clickCount: 1, modifiers };
			await browser.call("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
			await browser.call("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
		},
		box: (selector: string) => browser.box(selector),
	};
}
type Page = Awaited<ReturnType<typeof start>>;

/** A session that answered with `ANSWER` to a person's message that names the PR too. */
async function session(page: Page): Promise<SessionId> {
	const made = await page.asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script: [ANSWER] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: page.as.person } as const;
		return (await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "PRs", input: { model }, by }, ctx))
			.workspace as unknown as SessionId;
	});
	await page.asServer(async (ctx) =>
		(await ctx.get(SessionControl, { session: made })).send(
			{
				text: `Mirá ${PR}, o sea ${NAME}`,
				author: { kind: "person", person: page.as.person, name: page.as.name },
				requestId: uuidv7(),
			},
			ctx,
		),
	);
	return made;
}

const LINK = `[data-transcript-markdown] a[href="${PR}"]`;
const TITLE = "Knock three times";
const PANEL = "[data-github-prs] section[aria-labelledby]";
const SIDE = "[data-coding-area] [data-github-prs]";
const DOCK = '[data-pr-dock="beside"]';
const COVER = '[data-pr-dock="cover"]';

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(
		`in a session (${name}): links and names open beside the chat, in every place`,
		{ skip: BROWSER_SKIP },
		async () => {
			const page = await start(viewport);
			const { browser, shows, shot, pressText, gone } = page;
			const back = async () => {
				await browser.back();
				await browser.wait(`!document.querySelector(${JSON.stringify(PANEL)})?.checkVisibility()`);
			};
			try {
				const id = await session(page);
				await page.open(`/at/w/${id}?app=${CodingApp}`);
				await shows("Al final:");
				// The start of a long answer, which the transcript draws only near the reader, and its end.
				await browser.click(LINK);
				await shows(TITLE, SIDE);
				await shot(`${name}-sesion-enlace`);
				await browser.reload();
				await shows(TITLE, SIDE);
				await gone("[data-pr-dock]");
				await browser.back();
				if (viewport.phone) {
					await browser.wait(`!document.querySelector(${JSON.stringify(PANEL)})?.checkVisibility()`);
					await pressText("[data-transcript-markdown]", NAME);
					await shows(TITLE, SIDE);
					await back();
					await pressText("[data-transcript-user]", PR);
					await shows(TITLE, SIDE);
					await back();
				} else {
					await browser.wait(`document.querySelector("[data-pr-other]") !== null`);
					for (const [where, words] of [
						["[data-transcript-markdown]", NAME],
						["[data-transcript-user]", PR],
						["[data-transcript-user]", NAME],
					] as const) {
						await browser.click("[data-pr-other]");
						await page.shows("Open a pull request", "[data-pr-start]");
						await pressText(where, words);
						await shows(TITLE, SIDE);
					}
					// Ctrl keeps what the browser does with a link.
					await browser.click("[data-pr-other]");
					await page.shows("Open a pull request", "[data-pr-start]");
					const kept = await browser.evaluate<boolean>(`(() => {
					let went = false;
					const page = (event) => { went = !event.defaultPrevented; event.preventDefault(); };
					addEventListener("click", page);
					document.querySelector(${JSON.stringify(LINK)}).dispatchEvent(
						new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
					removeEventListener("click", page);
					return went;
				})()`);
					assert.equal(kept, true);
					assert.ok(await browser.evaluate(`document.querySelector("[data-pr-start]") !== null`));
				}
				assert.deepEqual(browser.errors, []);
			} finally {
				await page.close();
			}
		},
	);

it(
	"full screen and back keep the panel as it was, and one is opened without a link",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await start(DESKTOP);
		const { browser, shows, shot, gone } = page;
		const press = async (label: string) => {
			const found = `[...document.querySelectorAll("button")].find((each) => each.innerText.trim() === ${JSON.stringify(label)} || each.ariaLabel === ${JSON.stringify(label)})`;
			await browser.wait(`${found} !== undefined`);
			await browser.evaluate(`${found}.click()`);
		};
		try {
			const id = await session(page);
			await page.open(`/at/w/${id}?app=${CodingApp}`);
			await shows("Al final:");
			await browser.click("[data-open-pr]");
			await shows("Open a pull request", "[data-pr-start]");
			await browser.wait(`document.querySelector('[data-open-prs="ready"]') !== null`);
			await shot("escritorio-abrir-sin-enlace");
			await browser.type("[data-pr-start] input", "esto no es");
			await browser.enter();
			await shows("That is not a pull request.");
			await browser.evaluate(`document.querySelector("[data-pr-start] input").select()`);
			await browser.call("Input.insertText", { text: NAME });
			await browser.enter();
			await shows(TITLE, `${PANEL}:not([data-pr-start])`);

			await press("Files\n2");
			await press("Comment on new line 2 of src/knock.ts");
			await browser.type("[data-github-prs] textarea", "Sin terminar");
			const loads = page.github.at.loads;
			await browser.click("[data-pr-full]");
			await browser.wait(`document.querySelector("[data-github-prs][data-full]") !== null`);
			const { x, y, width } = await browser.box("[data-github-prs][data-full]");
			const { x: start } = await browser.box("[data-coding-area]");
			assert.deepEqual([x, y, width], [start, 0, DESKTOP.width - start], "all but the sidebar");
			const written = `document.querySelector("[data-github-prs] textarea").value`;
			assert.equal(await browser.evaluate(written), "Sin terminar");
			await shot("escritorio-pantalla-completa");
			// A sheet over it is over it, and Escape closes one at a time.
			await press("Finish review…");
			await browser.settled("[data-finish-review]");
			await browser.click("[data-finish-review] textarea");
			await browser.escape();
			await gone("[data-finish-review]");
			assert.ok(await browser.evaluate(`document.querySelector("[data-github-prs][data-full]") !== null`));
			await browser.evaluate(`document.querySelector("[data-github-prs] textarea").focus()`);
			await browser.escape();
			await gone("[data-github-prs][data-full]");
			await browser.click("[data-pr-full]");
			await browser.wait(`document.querySelector("[data-github-prs][data-full]") !== null`);
			await browser.back();
			await gone("[data-github-prs][data-full]");
			assert.equal(await browser.evaluate(written), "Sin terminar");
			assert.equal(page.github.at.loads, loads, "nothing is read again");

			// Back at the start, it is among the ones seen; so is the open one GitHub lists.
			await browser.click("[data-pr-other]");
			await shows("Seen lately");
			await browser.click(`[data-open-prs] [data-pr="octocat/other#9"]`);
			await shows("GitHub has no pull request octocat/other#9", '[role="alert"]');
			await shot("escritorio-no-existe");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close();
		}
	},
);

it("says what failed and tries again; a slow one can be stopped", { skip: BROWSER_SKIP }, async () => {
	const page = await start(PHONE, [], "es-AR");
	const { browser, shows, shot, github } = page;
	const press = async (label: string) => {
		const found = `[...document.querySelectorAll("[data-github-prs] button")].find((each) => each.innerText.trim() === ${JSON.stringify(label)})`;
		await browser.wait(`${found} !== undefined`);
		await browser.evaluate(`${found}.click()`);
	};
	try {
		const id = await session(page);
		await page.open(`/at/w/${id}?app=${CodingApp}`);
		await shows("Al final:");
		github.at.fail = refusal(403, "API rate limit exceeded for user ID 1.");
		await browser.click(LINK);
		await shows("Se agotó el límite de pedidos a GitHub", PANEL);
		await shot("celular-error-reintentar");
		github.at.fail = new GithubError(say("ghFailed"), { status: 502 });
		await press("Reintentar");
		await shows("GitHub está con problemas", PANEL);
		github.at.fail = undefined;
		github.at.hang = true;
		await press("Reintentar");
		await shows("Cargando la pull request…", PANEL);
		await shows("GitHub está tardando más de lo normal.", PANEL);
		await shot("celular-tarda");
		await press("Cancelar");
		await shows("La frenaste antes de que cargara.", PANEL);
		github.at.hang = false;
		await press("Reintentar");
		await shows(TITLE, PANEL);
		await shows("Descripción", PANEL);
		await shot("celular-espanol");
		// Everything the plugin draws is in one language; GitHub's own words aside.
		const drawn = await browser.evaluate<string>(`document.querySelector(${JSON.stringify(PANEL)}).innerText`);
		assert.doesNotMatch(drawn, /\b(Refresh|Overview|Files|Comments|Updated|Open|pending|Add note|Resolved|by)\b/);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close();
	}
});

it("over a view with no session area: a dock, also from a sheet and a log", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP, [await captainStandIn()]);
	const { browser, shows, shot, pressText, gone } = page;
	try {
		const id = await session(page);
		await page.open(`/at/w/${id}?app=${CAPTAIN_APP}`);
		await shows("Al final:");
		await browser.click(LINK);
		await shows(TITLE, DOCK);
		await browser.click("[data-pr-close]");
		await gone(DOCK);
		for (const [where, words] of [
			["[data-log-text]", NAME],
			["[data-log-code]", PR],
			["[data-log] a", "PR lista"],
		] as const) {
			await pressText(where, words);
			await shows(TITLE, DOCK);
			await browser.click("[data-pr-back]");
			await gone(DOCK);
		}
		await browser.click("[data-log-issue]");
		await browser.wait(`document.querySelector("[data-issue-link]") !== null`);
		await browser.settled("[data-issue-link]");
		await browser.click("[data-issue-link]");
		await shows(TITLE, DOCK);
		await shot("escritorio-desde-hoja");
		await browser.click("[data-pr-close]");
		await gone(DOCK);
		await browser.escape();
		await gone('[role="dialog"]');
		await pressText("[data-log] a", "PR lista");
		await shows(TITLE, DOCK);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close();
	}
});

const NO_CAPTAINS = BROWSER_SKIP || (CAPTAINS === undefined && "CAPTAINS names no folder");
for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["ancho", WIDE],
	["celular", PHONE],
] as const)
	it(
		`in a captain (${name}): beside its chat, with room, and back to its logbook`,
		{ skip: NO_CAPTAINS },
		async () => {
			const page = await start(viewport, [CAPTAINS!], "es-AR");
			const { browser, shows, shot, pressText, gone } = page;
			const panel = viewport.phone ? COVER : DOCK;
			try {
				const home = await makeCaptain(page, [ANSWER]);
				await page.open(`/at/w/${home}?app=${CodingApp}`);
				await shows("Al final:");
				await browser.type("[data-composer-field] [contenteditable]", "Un borrador");
				await browser.click(LINK);
				await shows(TITLE, panel);
				await browser.settled(panel);
				await shot(`${name}-captain`);
				const { width } = await browser.box(panel);
				if (viewport.phone) assert.equal(width, viewport.width);
				else {
					assert.ok(width >= 384, `the panel has ${width} px`);
					const chat = await browser.box("[data-coding-session]");
					assert.ok(chat.width >= 352, `the chat has ${chat.width} px`);
					assert.ok(chat.x + chat.width <= viewport.width - width + 1, "the chat is not under it");
				}
				if (viewport === WIDE) {
					const logbook = await browser.box("[data-captain-logbook]");
					assert.ok(logbook.x + logbook.width <= viewport.width - width + 1, "the logbook stays in sight");
				}
				// It belongs to this place: a reload keeps it.
				await browser.reload();
				await shows(TITLE, panel);
				if (viewport.phone) await browser.back();
				else await browser.click("[data-pr-back]");
				await gone("[data-pr-dock]");
				assert.ok(
					await browser.evaluate(`location.pathname.endsWith(${JSON.stringify(home)})`),
					"still the captain's",
				);
				await shows("Un borrador");
				// Its mission, in the logbook, and the captain's own words.
				if (viewport.phone) {
					await browser.click("[data-captain-panel=plan]");
					await browser.wait(`document.querySelector("[data-captain-logbook]") !== null`);
				} else {
					await pressText("[data-transcript-markdown]", NAME);
					await shows(TITLE, panel);
					await browser.click("[data-pr-full]");
					await browser.wait(`document.querySelector("[data-github-prs][data-full]") !== null`);
					await browser.settled("[data-github-prs][data-full]");
					await shot(`${name}-captain-completa`);
					const { x: start } = await browser.box("[data-captain-screen]");
					assert.equal((await browser.box("[data-github-prs][data-full]")).x, start, "all but the sidebar");
					await browser.escape();
					await gone("[data-github-prs][data-full]");
					await browser.click("[data-pr-close]");
					await gone("[data-pr-dock]");
				}
				await browser.click("[data-open-pr]");
				await shows("Abrir una pull request", panel);
				await browser.wait(`document.querySelector('[data-open-prs="ready"]') !== null`);
				await shot(`${name}-captain-abrir`);
				// A warning of Captains' own, not of this plugin.
				assert.deepEqual(
					browser.errors.filter((each) => !each.includes('reads "tracker"')),
					[],
				);
			} finally {
				await page.close();
			}
		},
	);

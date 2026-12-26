// The Lobby in a real browser, over a flock with a session in each state: each is what the sidebar says it is, live, and
// links to itself; and with the keyboard, on a phone, and for who asked for less motion. SHEEP_LOOK as in sheep.browser.ts.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import {
	BROWSER_SKIP,
	type Browser,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	person,
	SHOTS,
	TEST_MODEL_PROVIDER,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { APP, BESIDE, FLOCK, flockGithub, startFlock } from "./flock.ts";
import { captainPage } from "./issue-page.ts";
import { BROKEN, makeCollie } from "./more-collies.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SPACES = fileURLToPath(new URL("../../pi-workspaces/", import.meta.url));
const NO_SPACES = BROWSER_SKIP || (existsSync(join(SPACES, "plugin.json")) ? false : "no Workspaces beside");
const LOOK = BESIDE.length === 0 ? "pi" : "ram4";
/** The frames a page asks for, and what it loads: to tell that nothing goes on once the Lobby is left. */
const WATCH = `
	window.frames = 0;
	const next = window.requestAnimationFrame;
	window.requestAnimationFrame = (call) => { frames++; return next.call(window, call); };
	window.sheets = () => performance.getEntriesByType("resource").filter(({ name }) => /(ovejas|cosas)-[^/]*webp/.test(name)).length;
`;
const READY = `document.querySelector("[data-lobby=ready] canvas") !== null`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** The red of what waits, in the drawing: how many of its pixels. */
const RED = `(() => {
	const canvas = document.querySelector("[data-lobby-field] canvas");
	const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
	let red = 0;
	for (let at = 0; at < data.length; at += 4) if (data[at] === 0xe5 && data[at + 1] === 0x26 && data[at + 2] === 0x3c) red++;
	return red;
})()`;
const CARD = "[data-lobby-card]";
const LISTED = `[...document.querySelectorAll("${CARD} [data-lobby-sheep]")].map((row) => [row.querySelector("a").innerText, row.dataset.lobbySheep, document.getElementById(row.querySelector("a").getAttribute("aria-describedby")).innerText]).sort()`;

async function piOf(server: { host: Parameters<typeof owner>[0]["host"] }): Promise<WorkspaceId> {
	return server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
}
async function key(browser: Browser, name: string, code = name): Promise<void> {
	const text = name === "Enter" ? "\r" : undefined;
	const windowsVirtualKeyCode = { Enter: 13, Escape: 27, Tab: 9 }[name];
	for (const type of ["keyDown", "keyUp"])
		await browser.call("Input.dispatchKeyEvent", {
			type,
			key: name,
			code,
			windowsVirtualKeyCode,
			...(text ? { text } : {}),
		});
}
/** Shows `id` in the Lobby that is open, by its address. */
async function choose(browser: Browser, id: string): Promise<void> {
	await browser.open(
		await browser.evaluate<string>(
			`location.origin + /^.*\\/t\\/[^/]+/.exec(location.pathname)[0] + "/-/${id}" + location.search`,
		),
	);
	await browser.wait(`${READY} && document.querySelector("${CARD} dl") !== null`);
}
const errors = (browser: Browser) => browser.errors.filter((each) => !each.includes('reads "tracker"'));

it("says of each session what the sidebar does, live, and links to it", { skip: BROWSER_SKIP }, async () => {
	const github = flockGithub();
	const page = await captainPage(DESKTOP, ["ok"], { repos: [APP], icon: "collie:gorra:4da363" }, BESIDE);
	const { browser, server } = page;
	const shot = (name: string) => browser.screenshot(join(SHOTS, `lobby-${LOOK}-${name}.png`));
	try {
		await startFlock(page);
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
		await page.open(`/at/w/${await piOf(server)}?app=${CodingApp}`);
		// Its button, and no row of its own in the tree. Its drawings are asked for by nobody yet.
		await browser.wait(`document.querySelector("a[data-captains-lobby]") !== null`);
		assert.equal(await browser.evaluate("sheets()"), 0);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captains-lobby]").ariaCurrent`), null);
		assert.ok(
			await browser.evaluate(
				`[...document.querySelectorAll("[data-coding-places] li")].every((row) => !row.innerText.includes("Lobby") || !row.checkVisibility())`,
			),
		);
		await browser.click("[data-captains] [data-coding-fold][aria-expanded=false]");
		const rail = `[...document.querySelectorAll("[data-captains] [data-captain-crew]")].map((row) => [row.querySelector("[data-coding-row-name]").innerText, row.dataset.captainSheep, row.querySelector("[data-flock-sheep]")?.getAttribute("aria-label")]).sort()`;
		await browser.wait(`${rail}.length === ${FLOCK.length} && ${rail}.every((row) => row[2])`);

		await browser.click("[data-captains-lobby]");
		await browser.wait(READY);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captains-lobby]").ariaCurrent`), "page");
		await browser.wait("sheets() === 2");
		// The one that waits is in red, and in words in the row of collies.
		await browser.wait(`${RED} > 20`);
		const chip = `document.querySelector("[data-lobby-collie]")`;
		assert.match(
			await browser.evaluate<string>(`${chip}.innerText`),
			/^Mobile\n1 (sheep waits for you|oveja te espera)$/,
		);
		await shot("desktop-light");

		await browser.click("[data-lobby-collie]");
		await browser.wait(`document.querySelectorAll("${CARD} [data-lobby-sheep]").length === ${FLOCK.length}`);
		await browser.wait(`JSON.stringify(${LISTED}) === JSON.stringify(${rail})`).catch(async (error) => {
			throw new Error(JSON.stringify([await browser.evaluate(LISTED), await browser.evaluate(rail)]), {
				cause: error,
			});
		});
		const listed = await browser.evaluate<[string, string, string][]>(LISTED);
		for (const { name, sheep, says } of FLOCK) {
			const row = listed.find((each) => each[0] === name)!;
			assert.equal(row[1], sheep, name);
			assert.match(sheep === "negra" ? row[2].split(":")[0]! : row[2], says, name);
		}
		// Why it failed too.
		assert.match(listed.find((each) => each[1] === "negra")![2], /: ./);
		await shot("desktop-card");

		// Its issue left at a question, one more waits: by itself, here and in the sidebar.
		const texts = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) => /portada/.test(name))!;
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: texts.session }, ctx));
		await browser.wait(`/^2 /.test(${chip}.innerText.split("\\n")[1])`);
		await browser.wait(`JSON.stringify(${LISTED}) === JSON.stringify(${rail})`);
		await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: null }, ctx));
		await browser.wait(`/^1 /.test(${chip}.innerText.split("\\n")[1])`);

		// The link opens that session; Back, the Lobby with its card.
		const [link] = await browser.evaluate<string[]>(
			`[...document.querySelectorAll("${CARD} a")].filter((each) => each.innerText === "Buscador").map((each) => { each.setAttribute("data-probe", ""); return each.pathname; })`,
		);
		const session = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) => name === "Buscador")!;
		assert.ok(link!.endsWith(session.session), link);
		await browser.click("[data-probe]");
		await browser.wait(
			`location.pathname.includes("${session.session}") && document.querySelector("[data-lobby]") === null`,
		);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captains-lobby]").ariaCurrent`), null);
		// Nothing of the field goes on.
		await pause(1_000);
		await browser.evaluate("(frames = 0)");
		await pause(1_000);
		assert.ok((await browser.evaluate<number>("frames")) < 10, `${await browser.evaluate("frames")} frames`);
		await browser.back();
		await browser.wait(`${READY} && document.querySelector("${CARD}") !== null`);

		for (const scheme of ["dark", "light"] as const) {
			await browser.colorScheme(scheme);
			await pause(400);
			if (scheme === "dark") await shot("desktop-dark");
			// By night what waits is in the same red.
			await browser.wait(`${RED} > 20`);
		}
		// With the sidebar away Pi writes the page's title in that row: it isn't there twice, nor over the button.
		await browser.click("[data-coding-rail-collapse]");
		await browser.wait(`document.querySelector("[data-title-bar-title]")?.innerText.includes("Lobby")`);
		assert.ok(await browser.evaluate(`document.querySelector("[data-lobby] h2").offsetWidth <= 1`));
		// The field has another width then, and who is chosen another place: its card goes to the other side of it.
		await pause(1_000);
		const beside = `(() => {
			const [card, name] = ["${CARD}", "[data-lobby-name]"].map((each) => document.querySelector(each).getBoundingClientRect());
			return name.right <= card.left || name.left >= card.right;
		})()`;
		await browser.wait(beside);
		await browser.click("[data-lobby-pause]");
		await browser.wait(`document.querySelector("[data-lobby-pause=paused]") !== null`);
		assert.deepEqual(errors(browser), []);
		assert.deepEqual(github.writes(), []);
	} finally {
		await page.close(context);
		github.close();
	}
});

it(
	"tells a sheep's role, issue and last report, from a press on it or with the keyboard",
	{ skip: BROWSER_SKIP },
	async () => {
		const github = flockGithub();
		const page = await captainPage(DESKTOP, ["ok"], { repos: [APP] }, BESIDE);
		const { browser, server } = page;
		const card = () => browser.evaluate<string>(`document.querySelector("${CARD}").innerText`);
		try {
			await startFlock(page);
			await page.open(`/at/w/${await piOf(server)}?app=${CodingApp}`);
			await browser.click("[data-captains-lobby]");
			await browser.wait(READY);
			await browser.wait(`${RED} > 20`);
			// Under its red mark is the one that waits.
			const at = await browser.evaluate<{ x: number; y: number }>(`(() => {
			const canvas = document.querySelector("[data-lobby-field] canvas");
			const { data, width } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
			const box = canvas.getBoundingClientRect(), scale = box.width / width;
			for (let at = 0; at < data.length; at += 4) if (data[at] === 0xe5 && data[at + 1] === 0x26 && data[at + 2] === 0x3c)
				return { x: box.left + (((at / 4) % width) + 4) * scale, y: box.top + (Math.floor(at / 4 / width) + 38) * scale };
		})()`);
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-lobby-field] canvas").title`),
				"Pago con tarjeta",
			);
			for (const type of ["mousePressed", "mouseReleased"])
				await browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1 });
			await browser.wait(`document.querySelector("${CARD} h3")?.innerText === "Pago con tarjeta"`);
			assert.match(await card(), /Waits for you|Te espera/);
			// Its address has it: a reload shows it again.
			await browser.reload();
			await browser.wait(`document.querySelector("${CARD} h3")?.innerText === "Pago con tarjeta"`);

			const crew = await page.lead((book, ctx) => book.listCrew({}, ctx));
			const open = async (name: string) => {
				await choose(browser, crew.find((each) => each.name === name)!.session);
				assert.equal(await browser.evaluate(`document.querySelector("${CARD} h3").innerText`), name);
				return card();
			};
			const cart = await open("Carrito nuevo");
			assert.match(cart, /(Role|Rol)\nWorker/);
			assert.match(cart, /Issue\n#12/);
			assert.match(cart, /None yet|Todavía ninguno/);
			assert.match(
				await browser.evaluate<string>(`document.querySelector("[data-lobby-issue]").pathname`),
				/\/issue\/octocat\/tienda\/12$/,
			);
			const search = await open("Buscador");
			assert.match(search, /Issue\n#7/);
			assert.doesNotMatch(search, /None yet|Todavía ninguno/);

			// With the keyboard: from a collie's button into its card, and back to that button.
			await browser.evaluate(`document.querySelector("[data-lobby-close]").click()`);
			await browser.wait(`document.querySelector("${CARD}") === null`);
			await browser.evaluate(`document.querySelector("[data-lobby-collie]").focus()`);
			await key(browser, "Enter");
			await browser.wait(
				`document.querySelector("${CARD}") !== null && document.activeElement === document.querySelector("${CARD}")`,
			);
			await key(browser, "Tab");
			assert.ok(
				await browser.evaluate(`document.activeElement.closest("${CARD}") !== null`),
				"the next one is in the card",
			);
			await key(browser, "Escape");
			await browser.wait(
				`document.querySelector("${CARD}") === null && document.activeElement === document.querySelector("[data-lobby-collie]")`,
			);
			assert.deepEqual(errors(browser), []);
		} finally {
			await page.close(context);
			github.close();
		}
	},
);

it(
	"moves only where it is asked to: paused, unseen, or with less motion it stands",
	{ skip: BROWSER_SKIP },
	async () => {
		const github = flockGithub();
		const page = await captainPage(DESKTOP, ["ok"], { repos: [APP] }, BESIDE);
		const { browser, server } = page;
		const drawn = () =>
			browser.evaluate<string>(
				`document.querySelector("[data-lobby-field] canvas").toDataURL().slice(-4000) + document.querySelector("[data-lobby-field] canvas").toDataURL().length`,
			);
		/** How many frames it asks for in a second, and whether what is drawn changes. */
		const goes = async () => {
			const before = await drawn();
			await browser.evaluate("(frames = 0)");
			await pause(1_000);
			return { frames: await browser.evaluate<number>("frames"), changes: (await drawn()) !== before };
		};
		const stands = async (why: string) => {
			await pause(300);
			const { frames, changes } = await goes();
			assert.ok(frames < 10 && !changes, `${why}: ${frames} frames, ${changes ? "it changes" : ""}`);
		};
		try {
			await startFlock(page);
			await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
			await page.open(`/at/w/${await piOf(server)}?app=${CodingApp}`);
			await browser.click("[data-captains-lobby]");
			await browser.wait(READY);
			const free = await goes();
			assert.ok(free.frames > 10 && free.changes, `${free.frames} frames`);

			await browser.click("[data-lobby-pause]");
			await stands("paused");
			// Kept over a reload, until it goes on.
			await browser.reload();
			await browser.wait(READY);
			await stands("paused before");
			await browser.click("[data-lobby-pause]");
			assert.ok((await goes()).changes);

			// Another tab in front of it.
			const hide = (state: string) =>
				browser.evaluate(
					`(Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "${state}" }), document.dispatchEvent(new Event("visibilitychange")))`,
				);
			await hide("hidden");
			await stands("hidden");
			await hide("visible");
			assert.ok((await goes()).changes);

			await browser.call("Emulation.setEmulatedMedia", {
				features: [{ name: "prefers-reduced-motion", value: "reduce" }],
			});
			await browser.wait(`document.querySelector("[data-lobby-pause]") === null`);
			await stands("less motion");
			// It is drawn again as something changes, each one at its new place at once.
			const [before, red] = [await drawn(), await browser.evaluate<number>(RED)];
			const texts = (await page.lead((book, ctx) => book.listCrew({}, ctx))).find(({ name }) =>
				/portada/.test(name),
			)!;
			await page.lead((book, ctx) => book.assign({ ref: `${APP}#9`, session: texts.session }, ctx));
			await browser.wait(`${RED} > ${red * 1.6}`);
			assert.notEqual(await drawn(), before);
			await stands("after a change");
			assert.deepEqual(errors(browser), []);
		} finally {
			await page.close(context);
			github.close();
		}
	},
);

it("fills a phone, and its card comes up from the foot beside who it is about", { skip: BROWSER_SKIP }, async () => {
	const github = flockGithub();
	const page = await captainPage(PHONE, ["ok"], { repos: [APP] }, BESIDE);
	const { browser, server } = page;
	const shot = (name: string) => browser.screenshot(join(SHOTS, `lobby-${LOOK}-${name}.png`));
	try {
		await startFlock(page);
		await makeCollie(page, {
			name: "Correo",
			icon: "collie:auris:3a62c4",
			sessions: [{ name: "Rebotes", does: "works" }],
		});
		await makeCollie(page, { name: "Datos", mission: "Go.", script: [BROKEN] });
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "es-AR",
		});
		await page.open(`/at/w/${await piOf(server)}?app=${CodingApp}`);
		await browser.click("[data-coding-rail-open]");
		// The drawer slides in: pressed on its way, it would be something else.
		await browser.wait(`document.querySelector("[data-captains-lobby]")?.getBoundingClientRect().left > 0`);
		await pause(1_000);
		await browser.click("[data-captains-lobby]");
		await browser.wait(`${READY} && ${RED} > 20`);
		await pause(800);
		const box = await browser.box("[data-lobby-field]");
		assert.ok(box.width >= PHONE.width && box.height > PHONE.height * 0.8, JSON.stringify(box));
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"));
		await shot("phone-light");
		// The one that waits, at the field's foot, is above the card about it.
		const mobile = `[...document.querySelectorAll("[data-lobby-collie]")].find((each) => each.innerText.startsWith("Mobile"))`;
		assert.match(await browser.evaluate<string>(`${mobile}.innerText`), /\n1 oveja te espera$/);
		// A collie that failed says why, and has a sign in the field too.
		const failed = `[...document.querySelectorAll("[data-lobby-name]")].filter((each) => each.querySelector("[data-lobby-failed]")).map((each) => each.innerText.replace(/\\s+/g, " "))`;
		await browser.wait(`${failed}.length === 1`);
		assert.deepEqual(await browser.evaluate(failed), ["✕ Datos"]);
		assert.match(
			await browser.evaluate<string>(
				`[...document.querySelectorAll("[data-lobby-collie]")].find((each) => each.innerText.startsWith("Datos")).innerText`,
			),
			/\nFalló: ./,
		);
		const crew = await page.lead((book, ctx) => book.listCrew({}, ctx));
		const { session } = crew.find(({ name }) => name === "Pago con tarjeta")!;
		await choose(browser, session);
		await browser.settled(CARD);
		await pause(800);
		const [card, mark] = await browser.evaluate<[number, number]>(`(() => {
			const canvas = document.querySelector("[data-lobby-field] canvas");
			const { data, width } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
			const box = canvas.getBoundingClientRect();
			let last = 0;
			for (let at = 0; at < data.length; at += 4) if (data[at] === 0xe5 && data[at + 1] === 0x26 && data[at + 2] === 0x3c) last = Math.floor(at / 4 / width);
			return [document.querySelector("${CARD}").getBoundingClientRect().top, box.top + (last + 40) * (box.width / width)];
		})()`);
		assert.ok(mark < card + 4 && card > PHONE.height * 0.35, `mark ${mark}, card ${card}`);
		await shot("phone-card");
		await browser.click("[data-lobby-close]");
		await browser.colorScheme("dark");
		await pause(500);
		await shot("phone-dark");
		assert.deepEqual(errors(browser), []);
	} finally {
		await page.close(context);
		github.close();
	}
});

it("shows nobody a collie they can't see, nor how many sheep it has", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, ["ok"]);
	const { browser, server } = page;
	try {
		await makeCollie(page, { name: "Correo", sessions: [{ name: "Rebotes", does: "asks" }] });
		const shut = await makeCollie(page, { name: "Cerrado", sessions: [{ name: "Tarea", does: "works" }] });
		const secret = await makeCollie(page, {
			name: "Secreto",
			sessions: [
				{ name: "Escondida", does: "asks" },
				{ name: "Tapada", does: "works" },
			],
		});
		const pi = await piOf(server);
		const store = await thingsStore(server.host, context);
		await store.setPrivate({ workspace: secret.home, private: true }, context);
		const ana = await person(server, { name: "Ana", in: [pi], role: "viewer" }, context);
		// Of this one she sees the sessions, and may not read the logbook: what each one does isn't known.
		const party = { kind: "person", person: ana.person } as const;
		const [source, by] = [{ kind: "manual" }, { kind: "person", person: page.as.person }] as const;
		const none = { workspace: shut.home, thing: shut.logbook, party, role: "none", source, by } as const;
		await store.setRole(none, context);
		const seen = async (who: typeof ana) => {
			const { person, name } = who;
			const asked = {
				person,
				name,
				provider: "test",
				subject: person,
				label: "browser test",
				kind: "browser",
			} as const;
			const { token } = await server.host.root(
				async (ctx) => (await ctx.get(SignIns, {})).issue(asked, ctx),
				context,
			);
			await browser.open(`${page.origin}/_pi-roam/signed-in`);
			await browser.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await browser.click("[data-captains-lobby]");
			await browser.wait(READY);
			await pause(1_500);
			return browser.evaluate<{ collies: string[]; field: string; page: string }>(`({
				collies: [...document.querySelectorAll("[data-lobby-collie]")].map((each) => each.innerText.split("\\n")[0]).sort(),
				field: document.querySelector("[data-lobby-field] canvas").ariaLabel,
				page: document.documentElement.outerHTML,
			})`);
		};
		const hers = await seen(ana);
		assert.deepEqual(hers.collies, ["Cerrado", "Correo", "Mobile"]);
		assert.match(hers.field, /3 collies/);
		assert.match(hers.field, /2 (sheep|ovejas)/);
		const chip = `[...document.querySelectorAll("[data-lobby-collie]")].find((each) => each.innerText.startsWith("Cerrado"))`;
		assert.match(await browser.evaluate<string>(`${chip}.innerText`), /State not available|Estado no disponible/);
		await browser.evaluate(`${chip}.click()`);
		await browser.wait(`document.querySelector("${CARD}") !== null`);
		const [task, ...others] = await browser.evaluate<[string, string, string][]>(LISTED);
		assert.deepEqual([task!.slice(0, 2), others], [["Tarea", "unknown"], []]);
		assert.match(task![2], /^(State not available|Estado no disponible)$/);
		for (const name of ["Secreto", "Escondida", "Tapada", secret.home]) assert.ok(!hers.page.includes(name), name);
		const own = await seen(page.as);
		assert.deepEqual(own.collies, ["Cerrado", "Correo", "Mobile", "Secreto"]);
		assert.match(own.field, /4 (sheep|ovejas)/);
	} finally {
		await page.close(context);
	}
});

it("shows every collie of Pi from its root, and in a workspace that one's own", { skip: NO_SPACES }, async () => {
	const page = await captainPage(DESKTOP, ["ok"], {}, [SPACES]);
	const { browser, server } = page;
	try {
		const { Spaces } = (await import(pathToFileURL(join(SPACES, "contract.ts")).href)) as {
			Spaces: typeof import("../../pi-workspaces/contract.ts").Spaces;
		};
		const { space } = await server.host.root(
			async (ctx) => (await ctx.get(Spaces, {})).create({ name: "Casa", icon: "home", color: "blue" }, ctx),
			context,
			{ principal: page.as },
		);
		await makeCollie(page, { name: "Correo", parent: space, sessions: [{ name: "Rebotes", does: "works" }] });
		const seen = async (place: WorkspaceId) => {
			await page.open(`/at/w/${place}?app=${CodingApp}`);
			await browser.click("[data-captains-lobby]");
			await browser.wait(READY);
			await pause(1_500);
			assert.equal(await browser.evaluate(`document.querySelector("[data-captains-lobby]").ariaCurrent`), "page");
			return browser.evaluate<string[]>(
				`[...document.querySelectorAll("[data-lobby-collie]")].map((each) => each.innerText.split("\\n")[0]).sort()`,
			);
		};
		// The sidebar leaves out there those of the other workspaces: the Lobby is of all of Pi.
		assert.deepEqual(await seen(await piOf(server)), ["Correo", "Mobile"]);
		assert.deepEqual(await seen(space), ["Correo"]);
		assert.deepEqual(errors(browser), []);
	} finally {
		await page.close(context);
	}
});

it("says so where there are no collies, and offers the first to who may make it", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const { browser, server } = page;
	try {
		await page.open(`/at/w/${await piOf(server)}?app=${CodingApp}`);
		await browser.click("[data-captains-lobby]");
		await browser.wait(`document.querySelector("[data-lobby] [data-lobby-new]") !== null`);
		assert.match(
			await browser.evaluate<string>(`document.querySelector("[data-lobby]").innerText`),
			/There are no collies yet|Todavía no hay collies/,
		);
		// With no things in the tree, its list isn't there to have the Lobby from: the button looks for it as it is pressed.
		await browser.back();
		await browser.wait(`document.querySelector("[data-lobby]") === null`);
		for (const shows of ["all", "none"]) {
			await browser.click("[data-coding-things-switch]");
			await browser.wait(`document.querySelector("[data-coding-things-switch=${shows}]") !== null`);
		}
		await browser.click("button[data-captains-lobby]");
		await browser.wait(`document.querySelector("[data-lobby] [data-lobby-new]") !== null`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-captains-lobby]").ariaCurrent`), "page");
		await browser.click("[data-lobby-new]");
		await browser.wait(`document.querySelector("[data-captain-make]") !== null`);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});

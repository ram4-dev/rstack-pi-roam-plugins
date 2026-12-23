// A page on a Pi with the real plugins, for the tests in a browser. PI_ROAM_SHOTS says where the pictures go.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, type EpochMs, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	openPage,
	owner,
	type PagePerson,
	SHOTS,
	TEST_MODEL_PROVIDER,
	type TestServer,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { pi, ROOT, realPlugins } from "./real.ts";

type World = Awaited<ReturnType<typeof pi>>;
export type Ready<T> = { readonly made: T; readonly as?: PagePerson };

/** Opens a page once `prepare` made what it needs; signed in as the owner, or as the person it answers. */
export async function start<T>(
	viewport: Viewport,
	prepare: (w: World, server: TestServer) => Promise<Ready<T>>,
	colorScheme: "light" | "dark" = "light",
	/** This plugin among the tested ones; left out by a test that installs it itself. */
	own: readonly string[] = [ROOT],
) {
	await mkdir(SHOTS, { recursive: true });
	const real = await realPlugins();
	let world: World | undefined;
	let made: T | undefined;
	const page = await openPage(
		{
			plugins: [...own, real.captains, real.working, ...real.side, TEST_MODEL_PROVIDER],
			as: async (server) => {
				const me = await owner(server, context);
				world = await pi(() => server, me, context);
				const ready = await prepare(world, server);
				made = ready.made;
				return ready.as ?? me;
			},
			viewport,
			colorScheme,
		},
		context,
	);
	const { browser } = page;
	await browser.call("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 Chrome/140", acceptLanguage: "es" });
	const one = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
	const app = `app=${CodingApp}`;
	const rail = () => browser.evaluate<string>(`${one("[data-coding-rail]")}?.innerText ?? ""`);
	const wide = async (selector: string) =>
		browser.evaluate<boolean>(`(() => { const e = ${one(selector)}; return e.scrollWidth <= e.clientWidth + 1; })()`);
	return {
		...page,
		w: world!,
		made: made!,
		/** What the page reported, but what the real plugins themselves warn of. */
		errors: () => browser.errors.filter((error) => !error.includes('reads "tracker" but never uses it')),
		real,
		/** Rama's Pi: rows take controls, and a collapsed sidebar hides whole and slides back over the page. */
		changed: real.whole,
		rail,
		wide,
		/** Waits for the element to show. */
		has: (selector: string) => browser.wait(`${one(selector)}?.checkVisibility() === true`),
		gone: (selector: string) => browser.wait(`${one(selector)} === null`),
		says: (words: string) => browser.wait(`document.body.innerText.includes(${JSON.stringify(words)})`),
		inRail: (words: string) =>
			browser.wait(`${one("[data-coding-rail]")}.innerText.includes(${JSON.stringify(words)})`),
		notInRail: (words: string) =>
			browser.wait(`!${one("[data-coding-rail]")}.innerText.includes(${JSON.stringify(words)})`),
		/** The space whose icon says it is the current one. */
		current: () => browser.evaluate<string | null>(`${one("[data-space][aria-current]")}?.dataset.space ?? null`),
		hover: async (selector: string) => {
			const box = await browser.box(selector);
			const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
		},
		isAt: (space: WorkspaceId) => browser.wait(`${one("[data-space][aria-current]")}?.dataset.space === "${space}"`),
		act: async (id: string) => {
			await browser.click("[data-spaces-menu]");
			await browser.click(`[data-spaces-act="${id}"]`);
		},
		/** Opens a rail row's ⋯ and picks its action. */
		rowAct: async (row: string, action: string) => {
			const line = `document.querySelector('${row}').closest("li")`;
			await browser.wait(`${line}.querySelector("[data-coding-more]") !== null`);
			await browser.evaluate(
				`document.querySelectorAll("[data-more-now]").forEach((e) => e.removeAttribute("data-more-now")); ${line}.querySelector("[data-coding-more]").setAttribute("data-more-now", "")`,
			);
			await browser.click("[data-more-now]");
			await browser.click(`[data-coding-action="${action}"]`);
		},
		/** Writes `words` in place of what the field says. */
		retype: async (selector: string, words: string) => {
			await browser.evaluate(`(() => { const e = ${one(selector)}; e.focus(); e.select(); })()`);
			await browser.call("Input.insertText", { text: words });
		},
		openAt: (workspace: WorkspaceId) => page.open(`/at/w/${workspace}?${app}`),
		openCoding: () => page.open(`/?${app}`),
		openRail: async () => {
			if (!viewport.phone) return;
			await browser.click("[data-coding-rail-open]");
			// Pi takes no press while the drawer slides in.
			await new Promise((done) => setTimeout(done, 1_000));
		},
		shot: async (name: string) => {
			await new Promise((done) => setTimeout(done, 700));
			await browser.screenshot(join(SHOTS, `${name}.png`));
		},
		end: async () => {
			await page.close(context);
			await real.remove();
		},
	};
}

/** Shows a session as at work, failed or idle, as its own reports would. */
export const facts = (w: World, row: WorkspaceId, attention: "none" | "working" | "failed") =>
	w.asServer(async (ctx) =>
		setRowFacts(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{ row, attention, touchedAt: Date.now() as EpochMs },
			ctx,
		),
	);

/** Three spaces with captains and sessions in them, some asking for something. */
export async function three(w: World) {
	const casa = await w.space("Casa", "home", "green");
	const trabajo = await w.space("Trabajo", "code", "violet");
	const estudio = await w.space("Estudio", "book", "amber");
	const plot = await w.captain(trabajo, "Plot Manager");
	const crew = await w.session(plot.home, "Worker #57");
	const deploy = await w.session(trabajo, "Revisar el deploy");
	const hogar = await w.captain(casa, "Hogar");
	const compras = await w.session(hogar.home, "Compras");
	const pan = await w.session(casa, "Receta de pan");
	const papers = await w.session(estudio, "Resumen de papers");
	await facts(w, deploy, "working");
	await facts(w, crew, "failed");
	await facts(w, compras, "working");
	await facts(w, papers, "failed");
	const hub = (await w.path(casa))[1]!;
	return { hub, casa, trabajo, estudio, plot, crew, deploy, hogar, compras, pan, papers };
}

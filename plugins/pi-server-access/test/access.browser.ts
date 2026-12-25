// The page in a real browser, on a computer and on a phone, in Spanish and English, dark and light, over real agents:
// npm run test:browser, with CHROMIUM_BIN; pictures go to PI_ROAM_SHOTS. PLUGINS: others to load beside, by folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	LocaleChoice,
	type PiRoamPrincipal,
	sessionOf,
	Workspace,
	withTicks,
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
} from "@earendil-works/pi-roam/v1/testing";
import { bash, copyPlugin, eventually, pause, ROOT, script } from "./world.ts";

const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const FITS = "document.documentElement.scrollWidth <= innerWidth";
const LOOK = join(ROOT, "../pi-ram4-look");

async function start(viewport: typeof DESKTOP, language: "es" | "en", colorScheme: "dark" | "light", look: boolean) {
	await mkdir(SHOTS, { recursive: true });
	const folder = await realpath(await mkdtemp(join(tmpdir(), "sw-")));
	const own = join(folder, "p", "pi-server-access");
	await copyPlugin(ROOT, own);
	const others = [...(process.env.PLUGINS ?? "").split(":").filter((each) => each !== ""), ...(look ? [LOOK] : [])];
	const copies = await Promise.all(
		others.map(async (from, n) => {
			const to = join(folder, `o${n}`, from.split("/").at(-1)!);
			await copyPlugin(from, to);
			return to;
		}),
	);
	const page = await openPage(
		{ plugins: [own, ...copies, TEST_MODEL_PROVIDER], as: owner, viewport, colorScheme },
		context,
	);
	const { browser, server } = page;
	// What the page says went wrong, in words.
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source:
			"const e=console.error;console.error=(...a)=>e(...a.map((x)=>x?.error?[x.kind,x.error.code,x.error.message??x.error,x.error.details?JSON.stringify(x.error.details):'',x.object??'',x.plugin??''].join(' '):x))",
	});
	const by = { kind: "person", person: page.as.person } as const;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await (await server.client(page.as, context)).root(
		async (ctx) => (await ctx.get(LocaleChoice, {})).choose(language, ctx),
		context,
	);
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	return {
		...{ browser, folder, pi, has },
		loop: (name: string) => `while :; do printf x >> ${join(folder, name)}; sleep 0.2; done`,
		size: (name: string) => (existsSync(join(folder, name)) ? statSync(join(folder, name)).size : 0),
		session: async (name: string, answers: string[] = ["ok"]) => {
			const provider = await testModelProvider(
				server,
				{ workspace: pi, by: page.as, script: answers, name: `M ${name}` },
				context,
			);
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
			return asServer(async (ctx) => {
				const made = { workspace: pi, name, input, by } as never;
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
			});
		},
		say: (session: string) =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session: session as never })).send(
					{ text: "Seguí.", author: { ...by, name: page.as.name }, requestId: `s${Math.random()}` } as never,
					ctx,
				),
			),
		admin: (session: string) =>
			server.host.root(
				async (ctx) =>
					withTicks(await ctx.get(Workspace, { workspace: pi }), "share")!.setRole(
						{ party: { kind: "agent", session: session as never }, role: "admin" },
						ctx,
					),
				context,
				{ principal: page.as },
			),
		open: async () => {
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await has("[data-server-access-open]");
			await browser.evaluate(`${q("[data-server-access-open]")}.click()`);
			await has("[data-server-access-cut-all]");
		},
		press: async (selector: string) => {
			await has(selector);
			await browser.wait(`${q(selector)}.getAttribute("aria-disabled") !== "true" && !${q(selector)}.disabled`);
			await browser.evaluate(`${q(selector)}.click()`);
		},
		/** The question's own button, not its way out. */
		confirm: async (kind: "cut" | "cutAll" | "lend" | "restore") => {
			await has(`[data-server-access-question=${kind}]`);
			const words = {
				cut: /^(Cortar|Take it back)$/,
				cutAll: /^(Cortar todo ahora|Take it from everyone now)$/,
				restore: /^(Devolver a todos|Give it back to everyone)$/,
				lend: /^(Por una hora|For one hour)$/,
			}[kind];
			await browser.evaluate(`(() => {
				const dialog = ${q(`[data-server-access-question=${kind}]`)}.closest("[role=dialog], [role=alertdialog]") ?? ${q(`[data-server-access-question=${kind}]`)};
				[...dialog.querySelectorAll("button")].find((each) => ${words}.test(each.textContent.trim())).click();
			})()`);
			await browser.wait(`${q(`[data-server-access-question=${kind}]`)} === null`);
		},
		words: () => browser.evaluate<string>(`${q("[data-server-access]")}.innerText`),
		shot: async (name: string, over = "[data-server-access] h1") => {
			await browser.evaluate("document.activeElement?.blur()");
			await browser.settled(over);
			assert.equal(await browser.evaluate(FITS), true, `${name}: wider than the screen`);
			await browser.screenshot(join(SHOTS, `${name}.png`));
		},
		close: async () => {
			await page.close(context);
			spawnSync("pkill", ["-9", "-f", `^sh -c .*${folder}/`]);
			await rm(folder, { recursive: true, force: true });
		},
	};
}

for (const [name, viewport, language, scheme, look] of [
	["computer-es-dark-look", { ...DESKTOP, width: 1280 }, "es", "dark", true],
	["phone-es-dark-look", PHONE, "es", "dark", true],
	["phone-en-light", PHONE, "en", "light", false],
	["computer-en-light", DESKTOP, "en", "light", false],
] as const)
	it(`sees, takes back and gives, on ${name}`, { skip: BROWSER_SKIP }, async () => {
		const w = await start(viewport as typeof DESKTOP, language, scheme, look);
		try {
			const es = language === "es";
			const one = await w.session(es ? "Arreglar el buscador" : "Fix the search", [
				bash(`setsid nohup sh -c '${w.loop("loose")}' >/dev/null 2>&1 &`),
				script(
					`return await tools.pi__terminals__tools__open({ name: "dev", command: ${JSON.stringify(w.loop("terminal"))}, wait: "none" });`,
				),
				bash(`cd /; env -u RAM4_PI_SESSION setsid nohup sh -c '${w.loop("stray")}' >/dev/null 2>&1 &`),
				bash(w.loop("front")),
				"ok",
			]);
			// More than a page of Pi's, as in a Pi that is used.
			if (name.startsWith("phone-es"))
				await Promise.all(Array.from({ length: 60 }, (_none, n) => w.session(`Sesión ${n + 1}`)));
			const boss = await w.session(es ? "Collie principal" : "Main collie");
			await w.session(es ? "Revisar facturas" : "Check invoices");
			await w.admin(boss);
			await w.say(one);
			await eventually("it runs", () => w.size("loose") && w.size("terminal") && w.size("front"));
			await w.open();
			await w.has(`[data-server-access-agent="${boss}"] [data-server-access-admin]`);
			await w.shot(`${name}-1`);

			await w.press(`[data-server-access-agent="${one}"] [data-server-access-cut]`);
			await w.has("[data-server-access-question=cut]");
			await w.shot(`${name}-2-question`, "[data-server-access-question=cut]");
			await w.confirm("cut");
			await w.has(`[data-server-access-without] [data-server-access-agent="${one}"]`);
			await w.browser.wait(
				`${es ? "/no puede empezar nada nuevo en este equipo/" : "/can't start anything new/"}.test(${q(`[data-server-access-agent="${one}"]`)}.innerText)`,
			);
			const before = w.size("front") + w.size("terminal") + w.size("loose");
			await pause(900);
			assert.equal(w.size("front") + w.size("terminal") + w.size("loose"), before);

			await w.press("[data-server-access-cut-all]");
			await w.has("[data-server-access-question=cutAll] [data-server-access-lower]");
			await w.shot(`${name}-3-everyone`, "[data-server-access-question=cutAll]");
			await w.confirm("cutAll");
			await w.has("[data-server-access-nobody]");
			await w.has("[data-server-access-everyone]");
			await w.browser.wait(
				`${es ? "/Cortado para todos/" : "/Taken from everyone/"}.test(${q("[data-server-access-everyone]")}.innerText)`,
			);
			assert.match(
				await w.words(),
				es ? /Cortado para todos desde las? \d\d:\d\d\n/ : /Taken from everyone since \d\d:\d\d\n/,
			);
			await w.has("[data-server-access-loose] [data-server-access-live=program]");
			await w.shot(`${name}-4-after`);

			if (name.startsWith("phone-es")) await w.press("[data-server-access-show-all]");
			await w.press(`[data-server-access-agent="${one}"] [data-server-access-lend]`);
			await w.confirm("lend");
			await w.has(`[data-server-access-may] [data-server-access-agent="${one}"]`);
			assert.match(await w.words(), es ? /le quedan 60 min/ : /60 min left/);
			assert.match(await w.words(), es ? /menos 1 que ahora puede usarlo/ : /but 1 may use it now/);
			await w.press("[data-server-access-restore]");
			await w.has("[data-server-access-question=restore]");
			await w.shot(`${name}-6-restore`, "[data-server-access-question=restore]");
			await w.confirm("restore");
			await w.browser.wait(`${q("[data-server-access-everyone]")} === null`);
			await w.has(`[data-server-access-agent="${boss}"] [data-server-access-admin]`);
			await w.has("[data-server-access-new=all]");
			await w.browser.evaluate(`${q("[data-server-access-log]")}.scrollIntoView({ block: "end" })`);
			await w.shot(`${name}-5-log`, "[data-server-access-log]");
			if ((process.env.PLUGINS ?? "") === "") assert.deepEqual(w.browser.errors, []);
		} finally {
			await w.close();
		}
	});

// Asking an agent to see to what the Inbox has, in a real browser: `browser-world.ts` says what it stands on. The agent
// is Pi's own, with a model's machine here in its place.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { idOf, ThingsList, until, Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, within } from "@earendil-works/pi-roam/v1/testing";
import { setWorld } from "../world.ts";
import { ALL, ANA, during, fits, message, PLUGINS, q, type Started, start, WIDE } from "./browser-world.ts";
import { deepseek, endpoint, MODEL } from "./deepseek.ts";

const SAYS = "Lo leí.\n\n<draft>Hola Lucía:\n\nLo miro hoy y te digo.</draft>";
/** Every session there is made with a model that says `SAYS`, after as long as its `state.late`. */
async function answering(p: Started, says: () => string = () => SAYS) {
	const ai = await deepseek(says, String);
	const refuse = { why: "" };
	setWorld({ every: 300, settle: 0, refuse: () => refuse.why, heard: (error) => console.log("HEARD", error) });
	const provider = await endpoint(p.server, p.pi, p.page.as, ai.host);
	await p.asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: p.pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const at = { workspace: p.pi, thing: idOf(SessionDefaultsKind, rows[0]!)! };
		const model = { provider, model: MODEL, thinking: "off" } as never;
		await withTicks(await ctx.get(SessionDefaultsKind.contract, at), "edit")!.setFields({ model }, ctx);
	});
	return Object.assign(ai, { refuse });
}
const sessions = (p: Started) =>
	p.asServer(async (ctx) => {
		const { children } = await ctx.get(Workspace, { workspace: p.pi as WorkspaceId });
		const { rows } = await until(children, () => true, ctx);
		return rows.filter(({ kind }) => kind === SessionWorkspace.name).map(({ name }) => name);
	});
const given = `(${q("[data-inbox-given]")}?.innerText ?? "")`;
const MAIL_ROW = "[data-inbox-row='Contrato: falta tu visto']";
const key = (p: Started, on: string, name: string, more = "") =>
	p.browser.evaluate(
		`${on}.dispatchEvent(new KeyboardEvent("keydown", { key: "${name}", bubbles: true, cancelable: true, ${more} }))`,
	);
const menu = (p: Started, row: string) =>
	p.browser.evaluate(`${q(row)}.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))`);
/** Each text in `within` under 4.5 to 1 with what is behind it (WCAG 2.2), and each thing to press under 24 px. */
const FAINT = (within: string) => `(() => {
	const paint = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
	const over = (color, under) => {
		paint.fillStyle = \`rgb(\${under.join(" ")})\`; paint.fillRect(0, 0, 1, 1);
		paint.fillStyle = color; paint.fillRect(0, 0, 1, 1);
		return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
	const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
	const ground = (element) => { const all = []; for (let at = element; at !== null; at = at.parentElement) all.unshift(getComputedStyle(at).backgroundColor); return all.reduce((under, color) => over(color, under), matchMedia("(prefers-color-scheme: dark)").matches ? [20, 20, 25] : [255, 255, 255]); };
	const root = document.querySelector(${JSON.stringify(within)});
	// Pi's own buttons, as a look paints them: that look answers for them.
	const painted = (e) => { const b = e.closest("button"); return b !== null && getComputedStyle(b).backgroundImage !== "none"; };
	const texts = [...root.querySelectorAll("*")].filter((e) => e.checkVisibility() && !e.closest(":disabled") && !painted(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim() !== ""));
	const faint = texts.flatMap((e) => { const c = contrast(over(getComputedStyle(e).color, ground(e)), ground(e)); return c < 4.5 ? [e.textContent.slice(0, 40) + " " + c.toFixed(2)] : []; });
	const small = [...root.querySelectorAll("button, a, textarea")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < (e.tagName === "A" ? 16 : 24)).map((e) => "small " + e.textContent);
	return [...faint, ...small];
})()`;
const readable = async (p: Started, within: string) => {
	await p.browser.settled(within);
	assert.deepEqual(await p.browser.evaluate(FAINT(within)), []);
	assert.ok(await p.browser.evaluate(fits), "it fits");
};

it(
	"a mail given to a new session comes back with a draft, which only the person sends",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await start(ALL);
		const ai = await answering(p);
		try {
			await during(p, async () => {
				await p.link();
				await p.accounts();
				await p.open();
				await p.waits(2);
				await p.press(MAIL_ROW);
				await p.press("[data-inbox-ask]");
				await p.browser.wait(`${given}.includes("pudiste")`);
				await readable(p, "[data-inbox-errand]");
				await p.shot("pedir-1-computadora", "[data-inbox-errand]");
				const before = await sessions(p);
				ai.state.late = 5_000;
				// Pressed twice, it is one.
				await p.browser.evaluate(`{ const b = ${q("[data-inbox-send]")}; b.click(); b.click(); }`);
				await p.gone("[data-inbox-errand]");
				// While it works, it asks for nothing, and says who has it.
				await p.has("[data-inbox-errand-state=working]");
				await p.has(`${MAIL_ROW}:not([data-waits])`);
				await p.waits(1);
				await p.browser.wait(`${q(MAIL_ROW)}.innerText.includes("Lo tiene una sesión nueva")`);
				await readable(p, "[data-inbox-errand-state]");
				await p.shot("pedir-2-lo-tiene");
				await p.has("[data-inbox-errand-state=answered] [data-inbox-errand-answer]");
				const now = await sessions(p);
				assert.deepEqual(
					now.filter((name) => !before.includes(name)),
					["Lucía Paz: Contrato: falta tu visto"],
				);
				assert.equal(ai.got.length, 1);
				await p.waits(2);
				await p.has(`${MAIL_ROW}[data-waits]`);
				await p.browser.wait(`${q("[data-inbox-errand-answer]")}.innerText.includes("Lo miro hoy")`);
				await readable(p, "[data-inbox-errand-state]");
				await p.shot("pedir-3-contesto");
				const out = p.letters.icloud.boxes.find(({ use }: { use: string }) => use === "\\Sent").mails?.length;
				await p.press("[data-inbox-errand-draft]");
				await p.browser.wait(
					`[...document.querySelectorAll("[data-inbox-conversation=mail] [contenteditable]")].some((each) => each.innerText.includes("Lo miro hoy"))`,
				);
				await p.shot("pedir-4-borrador");
				assert.equal(
					p.letters.icloud.boxes.find(({ use }: { use: string }) => use === "\\Sent").mails?.length,
					out,
					"nothing went",
				);
				// In its session, what was given is folded under what the person wanted.
				await p.press("[data-inbox-errand-session]");
				await p.has("[data-inbox-errand-entry]");
				await p.browser.wait(`${q("[data-inbox-errand-entry]")}.innerText.includes("Preparame una respuesta")`);
			});
		} finally {
			ai.close();
		}
	},
);

it(
	"a chat, by keyboard and in a phone: a code is warned of, what fails is said with nothing lost, and the draft waits in its box",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await start(ALL);
		const ai = await answering(p, () => "<draft>Dale, el lunes.</draft>");
		try {
			await during(p, async () => {
				await p.link();
				await p.out.arrive(message(ANA, "te paso el código del portón: 4821", { id: "COD", ago: -2 }));
				await p.open();
				const row = "[data-inbox-row='Ana Ríos']";
				await p.browser.wait(`${q(row)}?.innerText.includes("portón")`);
				// `a`, at a row.
				await p.browser.evaluate(`${q(row)}.focus()`);
				await key(p, "document.activeElement", "a");
				await p.browser.wait(`${given}.includes("4821")`);
				await p.has("[data-inbox-secret]");
				// The whole of it, only if it is asked for.
				assert.equal(await p.browser.evaluate(`${given}.includes("presupuesto")`), false);
				await p.press("[data-inbox-whole]");
				await p.browser.wait(`${given}.includes("presupuesto")`);
				await p.press("[data-inbox-who='Collie Web']");
				await p.fill("[data-inbox-wants]", "Decile que el lunes puedo.");
				ai.refuse.why = "están llenas";
				await key(p, q("[data-inbox-wants]"), "Enter", "ctrlKey: true");
				await p.browser.wait(`${q("[data-inbox-errand]")}.innerText.includes("están llenas")`);
				assert.equal(await p.browser.evaluate(`${q("[data-inbox-wants]")}.value`), "Decile que el lunes puedo.");
				ai.refuse.why = "";
				await p.browser.size(PHONE);
				await readable(p, "[data-inbox-errand]");
				await p.shot("pedir-5-celular", "[data-inbox-errand]");
				// Chosen before, it has a model that says only «ok».
				await p.press("[data-inbox-who=new]");
				await p.press("[data-inbox-send]");
				await p.gone("[data-inbox-errand]");
				await p.browser.wait(`${q(row)}?.innerText.includes("La sesión te contestó")`);
				await p.shot("pedir-6-celular-lista", "[data-inbox-search]");
				await p.press(row);
				await p.has("[data-inbox-errand-state=answered] [data-inbox-errand-draft]");
				await p.press("[data-inbox-errand-draft]");
				await p.browser.wait(`${q("[data-inbox-conversation=whatsapp] textarea")}?.value === "Dale, el lunes."`);
				await readable(p, "[data-inbox-errand-state]");
				await p.shot("pedir-7-celular-chat");
				// Done with, it asks for nothing more; and the same one is offered the next time.
				await p.press("[data-inbox-back]");
				await p.press(`li:has(> ${row}) [data-inbox-act=done]`);
				await p.browser.wait(`!(${q(row)}?.innerText ?? "").includes("te contestó")`);
				await menu(p, row);
				await p.press("[data-inbox-choice=ask]");
				await p.has("[data-inbox-who=new][aria-pressed=true]");
				// Escape leaves it.
				await key(p, "document.activeElement", "Escape");
				await p.gone("[data-inbox-errand]");
			});
		} finally {
			ai.close();
		}
	},
);

for (const [look, language, extra] of [
	["glass", "en", ["pi-glass-look"]],
	["ram4", "en", ["pi-ram4-look"]],
	["pi", "es", []],
] as const)
	it(
		`a session that failed is asked about, and one that fails comes back, in ${look} (${language})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const p = await start(
				["pi-inbox", "pi-whatsapp", "pi-mail", ...extra].map((name) => join(PLUGINS, name)),
				language,
			);
			const ai = await answering(p);
			try {
				await during(p, async () => {
					ai.state.status = 402;
					await p.home();
					const made = await p.asServer(async (ctx) => {
						const { makeWorkspace, Things } = await import("@earendil-works/pi-roam/v1/server");
						const { SessionControl } = await import("@earendil-works/pi-roam/v1/sessions");
						const by = { kind: "person", person: p.page.as.person } as const;
						const things = await ctx.get(Things, {});
						const one = { workspace: p.pi, name: "Deploy", input: {}, by } as never;
						const { workspace } = await makeWorkspace(things, SessionWorkspace, one, ctx);
						const author = { kind: "plugin", plugin: "ram4.test", name: "Test" } as never;
						await (await ctx.get(SessionControl, { session: workspace as never })).send(
							{ text: "Go", author, requestId: "1" },
							ctx,
						);
						return workspace;
					});
					assert.ok(made);
					await p.open();
					const row = `[data-inbox-row='${language === "es" ? "Falló" : "It failed"}']`;
					await p.has(`${row}[data-waits]`);
					ai.state.status = 200;
					for (const scheme of ["dark", "light"] as const) {
						await p.browser.call("Emulation.setEmulatedMedia", {
							features: [{ name: "prefers-color-scheme", value: scheme }],
						});
						await menu(p, row);
						await p.press("[data-inbox-choice=ask]");
						await p.has("[data-inbox-idea=why][aria-pressed=true]");
						await p.browser.wait(`${given}.includes("Deploy") && ${given}.includes("/w/")`);
						await readable(p, "[data-inbox-errand]");
						await p.browser.size(PHONE);
						await readable(p, "[data-inbox-errand]");
						await p.browser.size(WIDE);
						await p.shot(`pedir-8-${look}-${scheme}`, "[data-inbox-errand]");
						if (scheme === "dark") {
							await key(p, "document.activeElement", "Escape");
							await p.gone("[data-inbox-errand]");
						}
					}
					await p.press("[data-inbox-send]");
					await p.gone("[data-inbox-errand]");
					const back = "[data-inbox-row][data-source=sessions][data-waits]";
					await p.browser.wait(
						`${q(back)}?.innerText.includes("${language === "es" ? "te contestó" : "answered you"}")`,
					);
					// Read right here, though what it is about is elsewhere.
					await p.press(back);
					await p.has("[data-inbox-errand-state=answered] [data-inbox-errand-answer]");
					await readable(p, "[data-inbox-errand-state]");
					await p.shot(`pedir-9-${look}-contesto`);
					// Asked again, and this time it fails.
					ai.state.status = 402;
					await p.press("[data-inbox-errand-again]");
					await p.press("[data-inbox-send]");
					await p.gone("[data-inbox-errand]");
					await p.has("[data-inbox-errand-state=failed]");
					await readable(p, "[data-inbox-errand-state]");
				});
			} finally {
				ai.close();
			}
		},
	);

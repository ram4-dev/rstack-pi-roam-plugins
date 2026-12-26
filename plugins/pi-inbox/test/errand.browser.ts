// Asking an agent to see to what the Inbox has, in a real browser: `browser-world.ts` says what it stands on.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, ids, PHONE, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";
import { setWorld } from "../world.ts";
import { ALL, during, fits, mail, q, type Started, start } from "./browser-world.ts";

setWorld({ every: 500, heard: (error) => console.log("HEARD", error) });
/** Every session there answers with `script`, unless it was made with another model. */
async function answering(p: Started, script: string[]) {
	const provider = await testModelProvider(
		p.server,
		{ workspace: p.pi, by: p.page.as, script, name: "Otro" },
		context,
	);
	await p.asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: p.pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const at = { workspace: p.pi, thing: idOf(SessionDefaultsKind, rows[0]!)! };
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		await withTicks(await ctx.get(SessionDefaultsKind.contract, at), "edit")!.setFields({ model }, ctx);
	});
}
const sessions = (p: Started) =>
	p.asServer(async (ctx) => {
		const { children } = await ctx.get(Workspace, { workspace: p.pi as WorkspaceId });
		const { rows } = await until(children, () => true, ctx);
		return rows.filter(({ kind }) => kind === SessionWorkspace.name).map(({ name }) => name);
	});
const given = `(${q("[data-inbox-given]")}?.innerText ?? "")`;
const MAIL_ROW = "[data-inbox-row='Contrato: falta tu visto']";

it(
	"a mail given to a new session comes back with a draft, which only the person sends",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await start(ALL);
		await during(p, async () => {
			await p.link();
			await p.accounts();
			await answering(p, ["Lo leí.\n\n<draft>Hola Lucía:\n\nLo miro hoy y te digo.</draft>"]);
			await p.open();
			await p.waits(2);
			await p.press(MAIL_ROW);
			await p.press("[data-inbox-ask]");
			await p.browser.wait(`${given}.includes("pudiste")`);
			await p.shot("pedir-1-computadora", "[data-inbox-errand]");
			const before = await sessions(p);
			// Pressed twice, it is one.
			await p.browser.evaluate(`{ const b = ${q("[data-inbox-send]")}; b.click(); b.click(); }`);
			await p.gone("[data-inbox-errand]");
			await p.has("[data-inbox-errand-state]");
			await p.has("[data-inbox-errand-state=answered] [data-inbox-errand-answer]");
			const now = await sessions(p);
			assert.deepEqual(
				[now.length, now.filter((name) => !before.includes(name))],
				[before.length + 1, ["Lucía Paz: Contrato: falta tu visto"]],
			);
			await p.waits(2);
			await p.has(`${MAIL_ROW}[data-waits]`);
			await p.browser.wait(`${q("[data-inbox-errand-answer]")}.innerText.includes("Lo miro hoy")`);
			await p.shot("pedir-3-contesto");
			await p.press("[data-inbox-errand-draft]");
			await p.browser.wait(`${q("[data-inbox-conversation=mail]")}.innerText.includes("para que lo mires")`);
			await p.browser.wait(
				`[...document.querySelectorAll("[data-inbox-conversation=mail] [contenteditable]")].some((each) => each.innerText.includes("Lo miro hoy"))`,
			);
			await p.shot("pedir-4-borrador");
			assert.ok(await p.browser.evaluate(fits));
		});
	},
);
void PHONE;
void mail;

// The clock itself, its minute a fifth of a second: it tells a collie again with nobody asking it to, goes on after a
// restart, and is still once nothing waits.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { LogbookKind } from "../contract.ts";
import { as, asServer, close, one, open, owner, restart, t } from "./world.ts";

const MINUTE = 200;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How often the collie was told again. */
const again = async () => {
	const { items } = await t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session: one.captain, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: owner },
	);
	return items.filter((item) => JSON.stringify(item).includes("of your flock waits for you to see to it")).length;
};
const toldWhen = async (many: number) => {
	for (let tries = 0; (await again()) < many; tries++) {
		assert.ok(tries < 300, `told ${await again()} times, not ${many}`);
		await pause(100);
	}
};

it("tells again by itself, across a restart, until it is seen to", async () => {
	process.env.RAM4_COLLIES_MINUTE_MS = String(MINUTE);
	await open();
	try {
		const session = await asServer(async (ctx) => {
			const by = { kind: "person", person: owner.person } as const;
			const made = { workspace: one.home, name: "A", input: {}, by };
			return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
		});
		await t.host.root(
			async (ctx) =>
				withTicks(await ctx.get(LogbookKind.contract, { workspace: session, thing: one.logbook }), "work")!.report(
					{ run: "1", outcome: "answered", text: "Done." },
					ctx,
				),
			context,
			{ principal: { kind: "worker", session } },
		);
		await toldWhen(1);
		await restart();
		await toldWhen(2);
		await as(one, (book, ctx) => book.attend({ reports: [{ session, state: "done", note: "ok" }] }, ctx));
		const told = await again();
		await pause(70 * MINUTE);
		assert.equal(await again(), told, "still");
	} finally {
		await close();
		delete process.env.RAM4_COLLIES_MINUTE_MS;
	}
});

// What Pi's own Inbox does with a mail put there as a request: why the Inbox shows Pi's requests, and Pi's doesn't
// show mails. If one of these stops being so, the choice in DESIGN.md is worth another look.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	Question,
	Request,
	RequestInbox,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { ids, owner, type PagePerson, person, testServer } from "@earendil-works/pi-roam/v1/testing";

const WORDS = "palabras-de-un-mail-privado";
const holds = (folder: string): boolean =>
	readdirSync(folder, { recursive: true, withFileTypes: true }).some(
		(each) => each.isFile() && readFileSync(join(each.parentPath, each.name)).includes(WORDS),
	);

it("a mail as a request is copied into Pi's data, stays after it is closed, and can only be answered or declined", async () => {
	const server = await testServer({ plugins: [] }, context);
	try {
		const me = await owner(server, context);
		const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
		const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		const other = await person(server, { name: "Otra", in: [pi], role: "admin" }, context);
		const by = { kind: "plugin" as const, plugin: ids.plugin("ram4.mail") };
		const raise = (key: string, question: string) =>
			asServer(async (ctx) =>
				raiseAsServer(
					await ctx.get(Things, {}),
					Question,
					{ workspace: pi, input: { question }, why: "Mail", by, key, to: [me.person] },
					ctx,
				),
			);
		const { request } = await raise("thread-1", WORDS);
		const inbox = async (who: PagePerson, closed: boolean) =>
			(await server.client(who, context)).root(async (ctx) => {
				const held = await ctx.get(RequestInbox, {});
				try {
					return { count: await held.count({}, ctx), rows: (await held.page({ closed, limit: 100 }, ctx)).rows };
				} finally {
					held.release();
				}
			}, context);
		assert.equal((await inbox(me, false)).count, 1);
		// Whom it isn't for: another Admin sees nothing of it.
		assert.deepEqual(await inbox(other, false), { count: 0, rows: [] });
		// The next mail of the conversation isn't there: the same key is the same request, as it was.
		assert.equal((await raise("thread-1", "el mail siguiente")).request, request);
		assert.match((await inbox(me, false)).rows[0]!.description, new RegExp(WORDS));
		assert.equal(holds(server.dataDir), true, "its words are in Pi's data, which its backup takes");
		await (await server.client(me, context)).root(async (ctx) => {
			const held = await ctx.get(Request, { request });
			try {
				await held.decline!({}, ctx);
			} finally {
				held.release();
			}
		}, context);
		const after = await inbox(me, true);
		assert.equal(after.count, 0);
		assert.match(JSON.stringify(after.rows[0]!.input), new RegExp(WORDS), "still in its History");
	} finally {
		await server.close(context);
	}
});

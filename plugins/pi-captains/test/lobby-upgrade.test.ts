// The update from 0.14.0, applied on a Pi with a collie: it gets the Lobby, one, and loses nothing; and agents, who
// have nothing to do there, don't find it. Needs this repository's history; skipped without it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, LogbookKind } from "../contract.ts";
import { LobbyKind } from "../lobby-contract.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "52f1c71";
it(
	"gives a Pi of 0.14.0 the Lobby, and loses nothing",
	{ skip: hasCommit(OLD) ? false : `no commit ${OLD}` },
	async () => {
		const work = mkdtempSync(join(resolve(tmpdir()), "captains-lobby-"));
		const { folder, contract, putOld, putNew } = pluginFolder(work);
		putOld(OLD);
		const old = await contract();
		const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
		const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
		try {
			const owner = await machineOwner(t, context);
			const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
			const home = await asServer(async (ctx) => {
				const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["Listo."] }, context);
				const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
				const by = { kind: "person", person: owner.person } as const;
				const input = { mission: "Go.", model, icon: "collie:mate:4da363" };
				const things = await ctx.get(Things, {});
				return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
			});
			/** The Lobbies `who` finds in `at` and above it. */
			const found = (who: PiRoamPrincipal = owner, at: WorkspaceId = home) =>
				t.host.root(
					async (ctx) => {
						const { list } = await ctx.get(ThingsList, { workspace: at, kind: LobbyKind.name, from: "" });
						return (await until(list, () => true, ctx)).rows.map((row) => row.thing);
					},
					context,
					{ principal: who },
				);
			const thing = await asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
				return idOf(LogbookKind, (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!)!;
			});
			const bookOf = (kind: typeof LogbookKind, ready: (book: Book) => boolean) =>
				asServer(async (ctx) => {
					const held = withTicks(await ctx.get(kind.contract, { workspace: home, thing }), "read")!;
					return until(held.book, ready, within("the logbook", ctx));
				});
			const captain = (await bookOf(old.LogbookKind, (book) => book.captain !== null)).captain as SessionId;
			await t.host.root(
				async (ctx) => {
					const book = withTicks(await ctx.get(old.LogbookKind.contract, { workspace: captain, thing }), "work")!;
					await book.issue({ title: "Antes" }, ctx);
					await book.write({ file: "rules", text: "Como siempre." }, ctx);
					await book.start({ name: "De antes", brief: "Go.", role: "worker", call: "1" }, ctx);
				},
				context,
				{ principal: { kind: "worker", session: captain } },
			);
			const before = await bookOf(old.LogbookKind, ({ reports }) => reports.length === 1);

			putNew();
			await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
			const { steps } = await t.apply(context);
			assert.deepEqual(
				steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
				[],
			);
			const lobby = await asServer(async (ctx) =>
				until(
					(await ctx.get(OneThing, { kind: LobbyKind.name })).thing,
					(id) => id !== "",
					within("the Lobby", ctx),
				),
			);
			assert.deepEqual(await found(), [lobby]);
			const after = await bookOf(LogbookKind, () => true);
			assert.deepEqual(after, before);
			assert.equal(after.rules, "Como siempre.");
			const icon = await asServer(async (ctx) => {
				const held = withTicks(await ctx.get(LogbookKind.contract, { workspace: home, thing }), "read")!;
				return until(held.icon, () => true, ctx);
			});
			assert.equal(icon?.name, "collie:mate:4da363");
			assert.deepEqual(await found({ kind: "worker", session: captain }, captain), []);
			// Applied again, it is still the one.
			await t.apply(context);
			assert.deepEqual(await found(), [lobby]);
		} finally {
			await t.close(context);
			rmSync(work, { recursive: true, force: true });
		}
	},
);

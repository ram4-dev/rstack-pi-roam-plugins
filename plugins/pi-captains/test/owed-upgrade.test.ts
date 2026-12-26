// The update from 0.15.0, which kept no report as pending, and the way back: what was told before the update is told to
// nobody again, what comes from then on waits, and the older version works beside what it doesn't know. Needs this
// repository's history; skipped without it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { OwedDesk } from "../owed-contract.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "c13893a";
it("goes on from 0.15.0, back to it, and on again", { skip: hasCommit(OLD) ? false : `no commit ${OLD}` }, async () => {
	const work = mkdtempSync(join(resolve(tmpdir()), "captains-owed-"));
	const { folder, contract, putOld, putNew } = pluginFolder(work);
	putOld(OLD);
	const old = await contract();
	const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
	try {
		const owner = await machineOwner(t, context);
		const by = { kind: "person", person: owner.person } as const;
		const home = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["ok"] }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const input = { mission: "", model };
			return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
		});
		const thing = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			return idOf(LogbookKind, (await until(list.list, (all) => all.rows.length > 0, ctx)).rows[0]!)!;
		});
		type Kind = typeof LogbookKind;
		const readBook = <T>(
			kind: Kind,
			fn: (book: Awaited<ReturnType<typeof reading>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
		) => asServer(async (ctx) => fn(await reading(kind, ctx), ctx));
		const reading = async (kind: Kind, ctx: Ctx<PiRoamPrincipal>) =>
			withTicks(await ctx.get(kind.contract, { workspace: home, thing }), "read")!;
		await readBook(old.LogbookKind, (book, ctx) =>
			until(book.book, ({ captain }) => captain !== null, within("the captain", ctx)),
		);
		const [a, b] = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const make = async (name: string) =>
				sessionOf(
					(await makeWorkspace(things, SessionWorkspace, { workspace: home, name, input: {}, by }, ctx)).workspace,
				);
			return [await make("A"), await make("B")] as const;
		});
		const report = (kind: Kind, session: SessionId, run: string) =>
			t.host.root(
				async (ctx) => {
					const book = await ctx.get(kind.contract, { workspace: session, thing });
					await withTicks(book, "work")!.report({ run, outcome: "answered", text: `Report ${run}.` }, ctx);
				},
				context,
				{ principal: { kind: "worker", session } },
			);
		const apply = async (put: () => void) => {
			put();
			await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
			const { steps } = await t.apply(context);
			assert.deepEqual(
				steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
				[],
			);
		};
		const waiting = () =>
			readBook(LogbookKind, async (book, ctx) =>
				(await until(book.owed, () => true, ctx)).rows.map(({ run }) => run).toSorted(),
			);
		const look = (minutes: number) =>
			asServer(async (ctx) =>
				(await ctx.get(OwedDesk, { thing })).look({ home, now: epochPlus(epochNow(), minutes * 60_000) }, ctx),
			);

		await report(old.LogbookKind, a, "before");
		await apply(putNew);
		assert.deepEqual(await waiting(), []);
		assert.equal(await look(600), null, "what came before is told to nobody again");
		// A collie still on the older code lists its flock as it knew it, without what came since.
		const captain = await readBook(
			LogbookKind,
			async (book, ctx) => (await until(book.book, () => true, ctx)).captain!,
		);
		const listed = await t.host.root(
			async (ctx) => {
				const book = await ctx.get(old.LogbookKind.contract, { workspace: captain, thing });
				return withTicks(book, "work")!.listCrew({}, ctx);
			},
			context,
			{ principal: { kind: "worker", session: captain } },
		);
		assert.deepEqual(
			listed.map((row) => "lastEntryAt" in row),
			[false, false],
		);
		// Sessions still on the older code report as they did.
		await report(old.LogbookKind, a, "after-a");
		await report(LogbookKind, b, "after-b");
		assert.deepEqual(await waiting(), ["after-a", "after-b"]);

		await apply(() => putOld(OLD));
		await report(old.LogbookKind, a, "back");
		const { reports } = await readBook(old.LogbookKind, (book, ctx) => until(book.book, () => true, ctx));
		assert.equal(reports.find(({ session }) => session === a)?.text, "Report back.");

		await apply(putNew);
		assert.deepEqual(await waiting(), ["after-a", "after-b"], "nothing lost");
		await look(1);
		assert.deepEqual(await waiting(), ["after-b"], "the older version sent on a newer one of that session itself");
	} finally {
		await t.close(context);
		rmSync(work, { recursive: true, force: true });
	}
});

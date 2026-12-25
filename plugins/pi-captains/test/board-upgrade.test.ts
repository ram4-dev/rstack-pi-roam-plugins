// The update from 0.13.0, whose logbook had no board, under a captain at work: whoever holds the one before goes on
// with it, and the board is on. Needs this repository's history; skipped without it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { BoardClock, BoardDesk } from "../board-contract.ts";
import { LogbookKind } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "2cf0031";
const APP = "octocat/tienda";
it("goes on from 0.13.0 with a board", { skip: hasCommit(OLD) ? false : `no commit ${OLD}` }, async () => {
	const work = mkdtempSync(join(resolve(tmpdir()), "captains-board-"));
	const { folder, contract, putOld, putNew } = pluginFolder(work);
	putOld(OLD);
	const old = await contract();
	const github = fakeGithub({
		[APP]: {
			issues: [fakeIssue(APP, 7), fakeIssue(APP, 8)],
			// From before there was a board: no news.
			pulls: [{ number: 30, state: "MERGED", mergedAt: new Date(Date.now() - 60_000).toISOString(), closes: [8] }],
		},
	});
	const wait = `touch "${work}/began"; while [ ! -e "${work}/go" ]; do sleep 0.2; done`;
	// In the run that went through the update: its own command is heard of, on the new code.
	const script = [
		callAnswer("bash", { command: `[ -e "${work}/began" ] && exit 0; ${wait}` }),
		callAnswer("bash", { command: "gh() { :; }; gh pr merge 40 --squash" }),
		"Done.",
	];
	const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
	try {
		const owner = await machineOwner(t, context);
		const home = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const by = { kind: "person", person: owner.person } as const;
			const input = { mission: "Go.", model, repos: [APP] };
			return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
		});
		const thing = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
			return idOf(LogbookKind, rows[0]!)!;
		});
		while (!existsSync(join(work, "began"))) await new Promise((resolve) => setTimeout(resolve, 100));
		const captain = await asServer(async (ctx) => {
			const held = withTicks(await ctx.get(old.LogbookKind.contract, { workspace: home, thing }), "read")!;
			return (await until(held.book, (book) => book.captain !== null, within("the captain", ctx))).captain!;
		});
		type Kind = typeof LogbookKind;
		const lead = <T>(
			kind: Kind,
			fn: (book: Awaited<ReturnType<typeof workOf>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
		) =>
			t.host.root(async (ctx) => fn(await workOf(kind, ctx), ctx), context, {
				principal: { kind: "worker", session: captain },
			});
		const workOf = async (kind: Kind, ctx: Ctx<PiRoamPrincipal>) =>
			withTicks(await ctx.get(kind.contract, { workspace: captain, thing }), "work")!;

		putNew();
		await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
		const { steps } = await t.apply(context);
		assert.deepEqual(
			steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
			[],
		);
		// The version before still leads.
		const { id } = await lead(old.LogbookKind, (book, ctx) => book.track({ id: `${APP}#7`, call: "1" }, ctx));
		assert.equal(id, `${APP}#7`);
		const board = await lead(LogbookKind, (book, ctx) => until(book.board, () => true, ctx));
		assert.deepEqual(board, { on: true });
		const look = () => asServer(async (ctx) => (await ctx.get(BoardClock, {})).look({ settled: true }, ctx));
		await look();
		github.change((state) => {
			state.repos[APP]!.pulls.push({ number: 40, state: "MERGED", mergedAt: new Date().toISOString(), closes: [7] });
		});
		writeFileSync(join(work, "go"), "");
		await look();
		assert.deepEqual(
			github.repo(APP).issues.map(({ state }) => state),
			["CLOSED", "OPEN"],
		);
		const facts = () => asServer(async (ctx) => (await ctx.get(BoardDesk, { thing })).facts({}, ctx));
		for (let tries = 0; (await facts()).merges.length === 0 && tries < 200; tries++)
			await new Promise((resolve) => setTimeout(resolve, 100));
		const { repos, merges } = await facts();
		assert.deepEqual(
			merges.map(({ number }) => number),
			[40],
		);
		assert.deepEqual(
			repos[0]?.seen.map(({ number }) => number),
			[40],
		);
	} finally {
		await t.close(context);
		github.close();
		rmSync(work, { recursive: true, force: true });
	}
});

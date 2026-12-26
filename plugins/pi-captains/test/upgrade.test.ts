// The update from 0.4.0, as a Pi with captains at work takes it: applied while two crew sessions run, one reporting in
// the middle of it and one after. Needs this repository's history (0.4.0's code); skipped without it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { inspect } from "node:util";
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
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, LogbookKind } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "ae573f8";
const APP = "ram4-dev/app";
it(
	"is applied under captains at work, and loses nothing",
	{ skip: hasCommit(OLD) ? false : `no commit ${OLD}` },
	async () => {
		const work = mkdtempSync(join(resolve(tmpdir()), "captains-upgrade-"));
		const { folder, contract, putOld, putNew } = pluginFolder(work);
		putOld(OLD);
		const old = await contract();
		const github = fakeGithub({ [APP]: { issues: [fakeIssue(APP, 1), fakeIssue(APP, 2)] } });
		// Each session's first step waits for its sign: a crew session ends in the middle of the update, the captain and the
		// other one after it. Then the captain, in that same run, starts one with what the update brought.
		const claims = [
			["captain", "after"],
			["first", "during"],
			["second", "after"],
		] as const;
		const sign = (name: "during" | "after") => writeFileSync(join(work, `sign-${name}`), "");
		const turn = claims
			.map(
				([name, when]) =>
					`{ mkdir "${work}/${name}" && while [ ! -e "${work}/sign-${when}" ]; do sleep 0.2; done; }`,
			)
			.join(" || ");
		const TOOLS = "tools.ram4__captains__logbook__";
		const code =
			`if (typeof ${TOOLS}start !== "function") return "crew";` +
			`const { session } = await ${TOOLS}start({ name: "New", brief: "Go.", role: "worker", issue: "${APP}#2" });` +
			`await ${TOOLS}write({ file: "rules", text: JSON.stringify(await ${TOOLS}list_crew({})) }); return session;`;
		const script = [
			callAnswer("bash", { command: `(${turn}) 2>/dev/null || true` }),
			callAnswer("codemode", { code }),
			"All done.",
		];
		const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
		const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
		try {
			const owner = await machineOwner(t, context);
			const home: WorkspaceId = await asServer(async (ctx) => {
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
			type Kind = typeof LogbookKind;
			const holding = <T>(
				kind: Kind,
				who: SessionId,
				fn: (book: Awaited<ReturnType<typeof workOf>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
			) =>
				t.host.root(async (ctx) => fn(await workOf(kind, who, ctx), ctx), context, {
					principal: { kind: "worker", session: who },
				});
			const workOf = async (kind: Kind, who: SessionId, ctx: Ctx<PiRoamPrincipal>) =>
				withTicks(await ctx.get(kind.contract, { workspace: who, thing }), "work")!;
			const bookOf = (kind: Kind, ready: (book: Book) => boolean = () => true) =>
				asServer(async (ctx) =>
					until(
						withTicks(await ctx.get(kind.contract, { workspace: home, thing }), "read")!.book,
						ready as never,
						ctx,
					),
				);

			const captain = (await bookOf(old.LogbookKind, (book) => book.captain !== null)).captain!;
			const lead = <T>(fn: Parameters<typeof holding<T>>[2]) => holding(old.LogbookKind, captain, fn);
			const claimed = async (name: string) => {
				while (!existsSync(join(work, name))) await new Promise((resolve) => setTimeout(resolve, 100));
			};
			await claimed("captain");
			await lead((book, ctx) => book.issue({ title: "Local" }, ctx));
			await lead((book, ctx) => book.write({ file: "notes", text: "Remember this." }, ctx));
			const first = (await lead((book, ctx) => book.start({ name: "Soon", brief: "Go.", issue: 1, call: "1" }, ctx)))
				.session;
			await claimed("first");
			const second = (await lead((book, ctx) => book.start({ name: "Late", brief: "Go.", call: "2" }, ctx))).session;
			await lead((book, ctx) => book.assign({ ref: `${APP}#1`, session: second }, ctx));
			await lead((book, ctx) => book.refresh({}, ctx));
			await claimed("second");
			assert.equal((await bookOf(old.LogbookKind)).reports.length, 0, "both are at work");

			// The new code in the same folder, applied as `pi-roam apply` does.
			putNew();
			await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
			const from = Date.now();
			const applying = t.apply(context);
			sign("during");
			const { steps } = await applying;
			const to = Date.now();
			assert.deepEqual(
				steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
				[],
			);
			sign("after");

			const book = await bookOf(LogbookKind, ({ reports }) => reports.length === 3);
			const crew = await holding(LogbookKind, captain, (held, ctx) => held.listCrew({}, ctx));
			const third = crew.find(({ name }) => name === "New")!.session;
			assert.deepEqual(new Set(book.reports.map(({ session }) => session)), new Set([first, second, third]));
			for (const { outcome, text } of book.reports)
				assert.deepEqual({ outcome, text }, { outcome: "answered", text: "All done." });
			const { at } = book.reports.find(({ session }) => session === first)!;
			console.log(`applied in ${to - from} ms; the report in the middle came ${at - from} ms into it`);
			assert.ok(at >= from && at <= to, "one report came while the update was applied");
			assert.deepEqual(book.issues, [{ id: 1, title: "Local", status: "doing", session: first }]);
			assert.equal(book.notes, "Remember this.");
			// What the captain itself saw, in the run that went through the update.
			const seen = JSON.parse(book.rules) as { session: string; role: string | null }[];
			assert.deepEqual(
				new Map(seen.map(({ session, role }) => [session as string, role])),
				new Map([
					[first as string, null],
					[second as string, null],
					[third as string, "worker"],
				]),
			);
			const { repos, work: on } = await holding(LogbookKind, captain, (held, ctx) =>
				held.refresh({ force: true }, ctx),
			);
			assert.deepEqual([repos[0]?.repo, repos[0]?.issues.length, repos[0]?.problem], [APP, 2, null]);
			assert.deepEqual(on, [
				{ ref: `${APP}#1`, session: second },
				{ ref: `${APP}#2`, session: third },
			]);
			// Code of before still leads.
			assert.equal((await lead((held, ctx) => held.listCrew({}, ctx))).length, 3);
			assert.deepEqual(github.writes(), []);
			// Pi Roam 1.10.0 can't tell its list of kinds to those connected when a kind takes more versions than before
			// (`implements: undefined` in `ThingKindsView`): its own error, which stops nothing above. Any other fails.
			assert.deepEqual(
				t.errors.filter(
					(error) =>
						// Nor are Automations and Agent access here to read what they are offered.
						!/jsonCost[\s\S]*Derive\.deliver|ram4\.(automations\.hosts|agent-access\.captains|balancer\.waiters)/.test(
							inspect(error, { depth: 5 }),
						),
				),
				[],
			);
		} finally {
			await t.close(context);
			github.close();
			rmSync(work, { recursive: true, force: true });
		}
	},
);

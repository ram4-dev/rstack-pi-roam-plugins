// With Captains beside it: what a verifier of the crew reports reaches GitHub and its captain, and nobody else's does.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { VerdictsKind } from "../contract.ts";
import { APP, fakeApp, PAIR } from "./fake-app.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CAPTAINS = process.env.CAPTAINS_DIR ?? fileURLToPath(new URL("../../pi-captains/", import.meta.url));
const REPO = "ram4-dev/app";
const [A, B] = ["a".repeat(40), "b".repeat(40)];

it(
	"publishes a verifier's verdict, not a worker's",
	{ skip: existsSync(CAPTAINS) ? false : "no Captains" },
	async () => {
		const { Captain, LogbookKind } = (await import(
			`${CAPTAINS}/contract.ts`
		)) as typeof import("../../pi-captains/contract.ts");
		const { fakeGithub } = (await import(
			`${CAPTAINS}/test/fake-github.ts`
		)) as typeof import("../../pi-captains/test/fake-github.ts");
		const cli = fakeGithub({ [REPO]: {} });
		const github = await fakeApp({ [REPO]: { commits: [A, B], pulls: { 7: B } } });
		const t = await testServer({ plugins: [ROOT, CAPTAINS, TEST_MODEL_PROVIDER] }, context);
		const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
		try {
			const owner = await machineOwner(t, context);
			const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
			const seeded = (kind: typeof VerdictsKind.name | typeof FileVaultKind.name) =>
				asServer(async (ctx) =>
					until((await ctx.get(OneThing, { kind })).thing, (id) => id !== "", within(kind, ctx)),
				);
			const thing = (await seeded(VerdictsKind.name)) as IdOf<typeof VerdictsKind>;
			// The vault takes a key once it is there.
			await seeded(FileVaultKind.name);
			const check = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(VerdictsKind.contract, { workspace: pi, thing });
			const edits = async (ctx: Ctx<PiRoamPrincipal>) => withTicks(await check(ctx), "edit")!;
			const asOwner = <T>(fn: (held: Awaited<ReturnType<typeof edits>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				t.host.root(async (ctx) => fn(await edits(ctx), ctx), context, { principal: owner });
			await assert.rejects(
				asOwner((held, ctx) => held.connect({ app: APP, key: "x".repeat(200) }, ctx)),
				/no private key/,
			);
			await assert.rejects(
				asOwner((held, ctx) => held.connect({ app: 1, key: PAIR.privateKey }, ctx)),
				/401/,
			);
			await asOwner((held, ctx) => held.connect({ app: APP, key: PAIR.privateKey }, ctx));

			const script = [`Done.\n\nVEREDICTO: PASS\nHEAD: ${A}`];
			const { home, logbook, captain } = await asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
				const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
				const by = { kind: "person", person: owner.person } as const;
				const { workspace } = await makeWorkspace(
					things,
					Captain,
					{ workspace: pi, name: "Mobile", input: { model, repos: [REPO] }, by },
					ctx,
				);
				const list = await ctx.get(ThingsList, { workspace, kind: LogbookKind.name, from: "" });
				const { rows } = await until(list.list, (all) => all.rows.length > 0, within("the logbook", ctx));
				const book = idOf(LogbookKind, rows[0]!)!;
				const held = withTicks(await ctx.get(LogbookKind.contract, { workspace, thing: book }), "read")!;
				const { captain } = await until(held.book, (now) => now.captain !== null, within("the captain", ctx));
				return { home: workspace, logbook: book, captain: captain as SessionId };
			});
			const start = (role: "worker" | "verifier") =>
				t.host.root(
					async (ctx) => {
						const held = withTicks(
							await ctx.get(LogbookKind.contract, { workspace: captain, thing: logbook }),
							"work",
						)!;
						return (await held.start({ name: role, brief: "Go.", call: role, role }, ctx)).session;
					},
					context,
					{ principal: { kind: "worker", session: captain } },
				);
			const reported = (session: SessionId) =>
				asServer(async (ctx) => {
					const held = withTicks(
						await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook }),
						"read",
					)!;
					await until(
						held.book,
						(now) => now.reports.some((each) => each.session === session),
						within("its report", ctx),
					);
				});
			const told = async (words: RegExp) => {
				for (let tries = 0; tries < 100; tries++) {
					const { inputs } = await asServer(async (ctx) => {
						const { answers } = await (await ctx.get(SessionControl, { session: captain })).answer(
							{ entries: 50 },
							ctx,
						);
						return { inputs: JSON.stringify(answers) };
					});
					if (words.test(inputs) || github.runs.length > 0) return;
					await new Promise((resolve) => setTimeout(resolve, 100));
				}
			};
			await reported(await start("worker"));
			await new Promise((resolve) => setTimeout(resolve, 1_000));
			assert.deepEqual(github.runs, [], "a worker gives no verdict, whatever it says");
			await reported(await start("verifier"));
			await told(/never/);
			assert.deepEqual(github.said(), ["a:success"]);

			// A person's own word, said as such.
			assert.equal((await asOwner((held, ctx) => held.waive({ pull: `${REPO}#7` }, ctx))).result, "waived");
			assert.deepEqual(github.said(), ["a:success", "b:neutral"]);
			await assert.rejects(
				asOwner((held, ctx) => held.waive({ pull: `${REPO}#8` }, ctx)),
				/not there/,
			);
			const recent = await asServer(async (ctx) => {
				const { status } = withTicks(await check(ctx), "read")!;
				const now = await until(status, (all) => all.recent.length === 2, within("the latest", ctx));
				assert.ok(!JSON.stringify(now).includes("PRIVATE KEY"));
				return now.recent.map(({ result }) => result);
			});
			assert.deepEqual(recent, ["waived", "passed"]);
		} finally {
			await t.close(context);
			await github.close();
			cli.close();
		}
	},
);

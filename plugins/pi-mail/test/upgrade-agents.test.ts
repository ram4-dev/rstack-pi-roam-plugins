// Mail 0.3.2 and Captains 0.8.0 with an account of each kind and agents at work, updated in place as `pi-roam apply`
// does while Agent access comes in: nobody's run is cut, no page loses its mail, and the first reader works. Needs this
// repository's history; skipped without it.
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspect } from "node:util";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { model as asModel, calls, results, says } from "../../pi-agent-access/test/world.ts";
import { setWorld } from "../../pi-agent-access/world.ts";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, GOOGLE_PASSWORD, inside, outside, ROOT, type Root } from "./world.ts";

const OLD = "428bcec";
const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const known = () => {
	try {
		execFileSync("git", ["-C", ROOT, "cat-file", "-e", `${OLD}^{commit}`], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
};

it(
	"updates under accounts and agents at work",
	{ skip: known() ? false : `no commit ${OLD}`, timeout: 160_000 },
	async () => {
		const work = mkdtempSync(join(tmpdir(), "mail-agents-upgrade-"));
		const at = (name: string) => join(work, "plugins", name);
		const put = (name: string, to = at(name)) => {
			mkdirSync(to, { recursive: true });
			const from = join(PLUGINS, name);
			execSync(
				`git -C "${from}" ls-files -co --exclude-standard -z | tar c -C "${from}" --null -T - | tar x -C "${to}"`,
			);
		};
		for (const name of ["pi-mail", "pi-captains"]) {
			mkdirSync(at(name), { recursive: true });
			execSync(`git -C "${join(PLUGINS, name)}" archive ${OLD} | tar x -C "${at(name)}"`);
		}
		symlinkSync(join(ROOT, "node_modules"), join(work, "node_modules"));
		const out = await outside();
		const plugins = [at("pi-mail"), at("pi-captains"), TEST_MODEL_PROVIDER];
		const server = await testServer({ plugins, bases: "installed" }, context);
		try {
			out.icloud.arrive(mail("Ana <ana@x.example>", "Uno"));
			out.gmail.arrive(mail("Ana <ana@x.example>", "Dos"));
			const w = await inside(server);
			const { DeskKind } = await import(pathToFileURL(join(at("pi-mail"), "contract.ts")).href);
			const { Captain } = await import(pathToFileURL(join(at("pi-captains"), "contract.ts")).href);
			type Page = {
				readonly mine: { readonly value: { readonly accounts: readonly { readonly unread: number }[] } };
				list(args: object, ctx: object): Promise<{ readonly rows: readonly unknown[] }>;
				password(args: object, ctx: object): Promise<{ readonly kind: string }>;
			};
			// A page open on the old code, which stays open through the update.
			const client = await server.client(w.owner, context);
			const LIST = { account: "", place: "inbox", got: "", words: "", limit: 9 };
			await client.root(async (ctx) => {
				const held = await ctx.get(DeskKind.contract, { workspace: w.pi, thing: w.desk } as never);
				const connect = withTicks(held as never, "connect" as never) as never as Page;
				for (const [kind, address, password] of [
					["icloud", "nadie.de.prueba@icloud.com", APP_PASSWORD],
					["gmail", "nadie.de.prueba@gmail.com", GOOGLE_PASSWORD],
				])
					assert.equal(
						(await connect.password({ kind, name: kind, address, others: [], from: w.pi, password }, ctx)).kind,
						"done",
					);
				const page = withTicks(held as never, "read" as never) as never as Page;
				await until(
					page.mine as never,
					({ accounts }: Page["mine"]["value"]) =>
						accounts.length === 2 && accounts.every(({ unread }) => unread === 1),
					within("both accounts", ctx),
				);

				// A session and a captain, each in the middle of a call that ends once the update is in.
				const by = { kind: "person", person: w.owner.person } as const;
				const signed = join(work, "sign");
				const model = async (...script: string[]) => {
					const provider = await testModelProvider(server, { workspace: w.pi, by: w.owner, script }, context);
					return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
				};
				const waits = (name: string) =>
					callAnswer("bash", {
						command: `touch "${work}/${name}"; while [ ! -e "${signed}" ]; do sleep 0.2; done; echo ${name} >> "${work}/ended"`,
					});
				const plainOn = await model(waits("sesion"), "Terminé.", "Sigo.");
				const chiefOn = await model(waits("captain"), "Terminé.", "Sigo.");
				const [plain, chief] = await w.asServer(async (root) => {
					const things = await root.get(Things, {});
					const made = await makeWorkspace(
						things,
						SessionWorkspace,
						{ workspace: w.pi, name: "Abierta", input: { model: plainOn }, by },
						root,
					);
					const { workspace } = await makeWorkspace(
						things,
						Captain,
						{ workspace: w.pi, name: "Principal", input: { model: chiefOn }, by } as never,
						root,
					);
					const { children } = await root.get(Workspace, { workspace });
					const { rows } = await until(children, (now) => now.rows.length > 0, within("the captain", root));
					return [made.workspace as SessionId, rows[0]!.workspace as SessionId];
				});
				const say = (to: SessionId) =>
					w.asServer(async (root) => {
						const author = { kind: "person", person: w.owner.person, name: "Nadie" } as const;
						const said = { text: "Seguí.", author, requestId: crypto.randomUUID() };
						await (await root.get(SessionControl, { session: to })).send(said, root);
					});
				const answers = (of: SessionId, count: number) =>
					w.asServer(async (root) => {
						for (let tries = 0; tries < 300; tries++) {
							const read = await (await root.get(SessionControl, { session: of })).answer({ entries: 50 }, root);
							if (read.state === "idle" && read.answers.length >= count)
								return read.answers.map(({ text }) => text);
							await new Promise((resolve) => setTimeout(resolve, 100));
						}
						throw new Error(`no ${count} answers of ${of}`);
					});
				for (const session of [plain, chief]) await say(session);
				while (!["sesion", "captain"].every((name) => existsSync(join(work, name))))
					await new Promise((resolve) => setTimeout(resolve, 100));

				put("pi-mail");
				put("pi-captains");
				put("pi-agent-access", join(server.userRoot, "pi-agent-access"));
				// Off until its person turns it on: here, on.
				const manifest = join(server.userRoot, "pi-agent-access", "plugin.json");
				writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/\s*"default": "off",/, ""));
				await until(server.plugins, ({ dirty }) => dirty.length >= 2, within("the new code", ctx));
				const { steps } = await server.apply(context);
				assert.deepEqual(
					steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
					[],
					"no session was cut",
				);
				writeFileSync(signed, "");
				for (const session of [plain, chief]) assert.deepEqual(await answers(session, 1), ["Terminé."]);

				// The page of before still has its mail, with the accounts it had and no sign-in asked.
				await until(
					page.mine as never,
					({ accounts }: { accounts: readonly { state: string; unread: number }[] }) =>
						accounts.length === 2 && accounts.every(({ state, unread }) => state === "on" && unread === 1),
					within("both accounts, after", ctx),
				);
				assert.equal((await page.list(LIST, ctx)).rows.length, 2);

				// What came in works, and those of before go on.
				const { AccessKind } = (await import(
					`${PLUGINS}pi-agent-access/contract.ts`
				)) as typeof import("../../pi-agent-access/contract.ts");
				const things = await ctx.get(ThingsList, { workspace: w.pi, kind: AccessKind.name, from: "" });
				const { rows } = await until(things.list, (now) => now.rows.length > 0, within("the access", ctx));
				const access = await ctx.get(AccessKind.contract, { workspace: w.pi, thing: idOf(AccessKind, rows[0]!)! });
				const own = withTicks(access, "own")!;
				const scopes = await own.scopes({}, ctx);
				assert.deepEqual([...new Set(scopes.map(({ account }) => account))].sort(), ["gmail", "icloud"]);
				for (const account of ["icloud", "gmail"]) {
					const { source, scope } = scopes.find((each) => each.account === account && each.name === "Bandeja")!;
					const faux = asModel(
						calls(["read", { source, scope, unread: true, limit: 5 }]),
						(asked) =>
							calls(["draft", { source, scope, text: JSON.parse(results(asked).read!).messages[0].text }]),
						says("Listo."),
					);
					setWorld({ provider: faux.provider as never });
					await own.start(
						{
							...{ captain: "", scopes: [{ source, scope }], once: false, days: 0, daily: null, ask: "Leé." },
							model: await model("ok"),
						},
						ctx as Root,
					);
					const { drafts } = await until(
						own.desk,
						(now) => now.drafts.some((each) => each.scope?.scope === scope),
						within(`a draft of ${account}`, ctx),
					);
					assert.match(
						drafts.find((each) => each.scope?.scope === scope)!.text,
						account === "icloud" ? /^Uno/ : /^Dos/,
					);
				}
				for (const session of [plain, chief]) {
					await say(session);
					assert.equal((await answers(session, 2)).at(-1), "Sigo.");
				}
			}, context);
			// Automations and the Inbox aren't here to read what they are offered; nor is Agent access until it is.
			assert.deepEqual(
				server.errors.filter(
					(error) =>
						!/jsonCost[\s\S]*Derive\.deliver|ram4\.(automations\.hosts|inbox\.incoming|agent-access\.)/.test(
							inspect(error, { depth: 5 }),
						),
				),
				[],
			);
		} finally {
			await server.close(context);
			await out.close();
			rmSync(work, { recursive: true, force: true });
		}
	},
);

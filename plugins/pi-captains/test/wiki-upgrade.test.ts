// The update from versions whose notes were one text, while a captain is in the middle of a run; then back to the old
// one and to this one again. Needs this repository's history; skipped without it.
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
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
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, LogbookKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** 0.8.0, and 0.9.0, whose logbook had a version more. */
const OLDS = { "0.8.0": "2c7fe77", "0.9.0": "a357f06" };
const read = (name: string) => readFileSync(new URL(`./memory/${name}.md`, import.meta.url), "utf8");
const known = (commit: string) => {
	try {
		execFileSync("git", ["-C", ROOT, "cat-file", "-e", `${commit}^{commit}`], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
};

for (const [version, commit] of Object.entries(OLDS))
	it(
		`takes the notes of a captain at work on ${version}, and gives them back`,
		{ skip: known(commit) ? false : `no commit ${commit}` },
		() => upgrade(commit),
	);

async function upgrade(commit: string) {
	const NOTES = read("notes");
	const RULES = read("rules");
	const work = mkdtempSync(join(tmpdir(), "captains-wiki-"));
	const folder = join(work, "plugins", "pi-captains");
	mkdirSync(folder, { recursive: true });
	const putOld = () => execSync(`git -C "${ROOT}" archive ${commit} . | tar x -C "${folder}"`);
	const putNew = () =>
		execSync(
			`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
		);
	putOld();
	symlinkSync(join(ROOT, "node_modules"), join(folder, "node_modules"));
	const old = (await import(join(folder, "contract.ts"))) as typeof import("../contract.ts");
	const TOOLS = "tools.ram4__captains__logbook__";
	const script = [
		callAnswer("bash", { command: `touch "${work}/began"; while [ ! -e "${work}/go" ]; do sleep 0.2; done` }),
		// In the same run, with what the update brought.
		callAnswer("codemode", {
			code:
				`const { pages: [page] } = await ${TOOLS}read_pages({ pages: ["pagos"] });` +
				`await ${TOOLS}edit_page({ page: "pagos", rev: page.rev, edits: [{ old: "es Pagolisto", new: "es Pagorápido" }] });`,
		}),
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
			const input = { mission: "Go.", model };
			return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
		});
		const thing = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
			return idOf(LogbookKind, rows[0]!)!;
		});
		type Kind = typeof LogbookKind;
		const bookOf = (kind: Kind, ready: (book: Book) => boolean = () => true) =>
			asServer(async (ctx) => {
				const held = withTicks(await ctx.get(kind.contract, { workspace: home, thing }), "read")!;
				return until(held.book, ready, within("the book", ctx));
			});
		const captain = (await bookOf(old.LogbookKind, (book) => book.captain !== null)).captain!;
		/** The captain's own agent, on the code of `kind`. */
		const lead = <T>(kind: Kind, fn: (held: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			t.host.root(async (ctx) => fn(await workOf(kind, ctx), ctx), context, {
				principal: { kind: "worker", session: captain },
			});
		const workOf = async (kind: Kind, ctx: Ctx<PiRoamPrincipal>) =>
			withTicks(await ctx.get(kind.contract, { workspace: captain, thing }), "work")!;
		type Work = Awaited<ReturnType<typeof workOf>>;
		const apply = async (put: () => void) => {
			put();
			await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
			const { steps } = await t.apply(context);
			assert.deepEqual(
				steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
				[],
			);
		};
		while (!existsSync(join(work, "began"))) await new Promise((resolve) => setTimeout(resolve, 100));
		await lead(old.LogbookKind, (held, ctx) => held.write({ file: "notes", text: NOTES }, ctx));
		await lead(old.LogbookKind, (held, ctx) => held.write({ file: "rules", text: RULES }, ctx));
		await lead(old.LogbookKind, (held, ctx) => held.issue({ title: "Open" }, ctx));

		await apply(putNew);
		const all = await lead(LogbookKind, async (held, ctx) => {
			const { pages } = await until(held.wiki, () => true, ctx);
			const names = pages.map(({ name }) => name);
			const parts = [names.slice(0, 12), names.slice(12)];
			return (await Promise.all(parts.map((some) => held.readPages({ pages: some }, ctx)))).flatMap(
				({ pages }) => pages,
			);
		});
		assert.equal(all.map(({ text }) => text).join(""), NOTES, "every letter is in a page");
		// Code of before still writes, and steps on nothing.
		await lead(old.LogbookKind, (held, ctx) => held.write({ file: "notes", text: "## Nueva\nDe antes.\n" }, ctx));
		writeFileSync(join(work, "go"), "");
		const edited = NOTES.replace("El proveedor es Pagolisto", "El proveedor es Pagorápido");
		const after = await bookOf(LogbookKind, ({ notes }) => notes.includes("El proveedor es Pagorápido"));
		assert.equal(after.notes, `${edited}## Nueva\nDe antes.\n`);
		assert.deepEqual([after.rules, after.mission, after.issues.length], [RULES, "Go.", 1]);
		const answered = async () =>
			asServer(async (ctx) => (await ctx.get(SessionControl, { session: captain })).answer({ entries: 20 }, ctx));
		while ((await answered()).state !== "idle") await new Promise((resolve) => setTimeout(resolve, 100));
		assert.equal((await answered()).answers.at(-1)?.text, "Done.", "its run went through the update");

		// Back to the version before: the notes are whole, with what was written since.
		await apply(putOld);
		const back = await bookOf(old.LogbookKind);
		assert.deepEqual([back.notes, back.rules, back.issues.length], [after.notes, RULES, 1]);
		await lead(old.LogbookKind, (held, ctx) =>
			held.write({ file: "notes", text: `${back.notes.replace("4310", "4311")}## Otra\nx\n` }, ctx),
		);
		// And here again: what was written there is in the pages, the history from before too.
		await apply(putNew);
		await lead(LogbookKind, async (held, ctx) => {
			const { pages } = await held.readPages({ pages: ["servidor", "otra", "pagos"] }, ctx);
			assert.match(pages[0]!.text, /4311/);
			assert.equal(pages[1]!.text, "## Otra\nx\n");
			const history = await held.pageHistory({ key: pages[2]!.key }, ctx);
			assert.deepEqual(
				history.map(({ by }) => by.kind),
				["captain", "before"],
			);
		});
		assert.deepEqual(
			t.errors.filter(
				(error) =>
					!/jsonCost[\s\S]*Derive\.deliver|ram4\.(automations\.hosts|agent-access\.captains)/.test(
						inspect(error, { depth: 5 }),
					),
			),
			[],
		);
	} finally {
		await t.close(context);
		rmSync(work, { recursive: true, force: true });
	}
}

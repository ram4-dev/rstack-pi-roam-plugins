// 0.1.0 with automations made, updated in place as `pi-roam apply` does. Needs the plugin's history from before
// this repository; skipped without it.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { SelectionList, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type Card, Troubled } from "../contract.ts";
import { MINUTE, ROOT, world } from "./world.ts";

const OLD = "27c4b5d";
const ended = (card: Card) => card.runs.length > 0 && !["waiting", "starting", "running"].includes(card.runs[0]!.state);

const known = () => {
	try {
		execSync(`git -C "${ROOT}" cat-file -e ${OLD}^{commit}`, { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
};
const when = { skip: known() ? false : `no commit ${OLD}`, timeout: 120_000 };

it("keeps every automation, its times and its history", when, async () => {
	const work = mkdtempSync(join(tmpdir(), "automations-upgrade-"));
	const folder = join(work, "pi-automations");
	mkdirSync(folder);
	execSync(`git -C "${ROOT}" archive ${OLD} | tar x -C "${folder}"`);
	symlinkSync(join(ROOT, "node_modules"), join(folder, "node_modules"));
	const w = await world([], ["**Done.**"], folder);
	try {
		const session = await w.session("S");
		const act = { kind: "message", to: session, toName: "S", text: "Hi" } as const;
		const good = await w.automation({ act }, w.pi, "Good");
		await w.past(good, 90 * MINUTE);
		await w.poke();
		const before = await w.card(good, ended, "a run of before");
		const broken = await w.automation(
			{ act: { ...act, to: await w.session("No model", w.pi, null) } },
			w.pi,
			"Broken",
		);
		await w.edit(broken, (edit, ctx) => edit.tryNow({}, ctx));
		await w.card(broken, ended, "a failure of before");
		const troubled = () =>
			w.asServer(async (ctx) => {
				const { list } = await ctx.get(SelectionList, {
					screen: "test",
					selection: Troubled.name,
					workspace: w.pi,
				});
				const { rows } = await until(list, ({ rows }) => rows.length > 0, within("what asks for a look", ctx));
				return rows.map(({ name }) => name);
			});

		execSync(
			`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
		);
		await w.apply();

		const after = await w.card(good, () => true, "it");
		assert.deepEqual(
			[after.when, after.act, after.next, after.runs],
			[before.when, before.act, before.next, before.runs],
		);
		assert.deepEqual(await troubled(), ["Broken"]);
		// It runs with the new code, and after a restart.
		await w.edit(good, (edit, ctx) => edit.tryNow({}, ctx));
		assert.equal(
			(await w.card(good, (card) => card.runs.length === 2 && ended(card), "a run after")).runs[0]!.state,
			"done",
		);
		await w.restart();
		assert.equal((await w.card(good, () => true, "it")).runs.length, 2);
	} finally {
		await w.close();
		rmSync(work, { recursive: true, force: true });
	}
});

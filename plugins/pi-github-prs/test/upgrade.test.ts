// The update from 0.2.0 as a Pi takes it: the folder's files changed, then a restart. Pending comments and sent reviews
// stay, and the page's object answers with the new version. Needs this repository's history; skipped without it.
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, uuidv7 } from "@earendil-works/pi-roam/v1";
import { ids, owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { PrRemote, type Who } from "../contract.ts";
import { prKey, reviews } from "../reviews.ts";
import { ReviewStore } from "../store.ts";
import { fakeGh, fakeGithub, REF, SHA } from "./fake-github.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OLD = "ee189cc";
const known = () => {
	try {
		execFileSync("git", ["-C", ROOT, "cat-file", "-e", `${OLD}^{commit}`], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
};

it("from 0.2.0 keeps pending comments and sent reviews", { skip: known() ? false : `no commit ${OLD}` }, async () => {
	const work = mkdtempSync(join(tmpdir(), "github-prs-upgrade-"));
	const folder = join(work, "plugins", "pi-github-prs");
	mkdirSync(folder, { recursive: true });
	execSync(`git -C "${ROOT}" archive ${OLD} | tar x -C "${folder}"`);
	symlinkSync(join(ROOT, "node_modules"), join(folder, "node_modules"));
	const github = fakeGithub();
	const restore = await fakeGh(github);
	const { reviews: oldReviews } = (await import(join(folder, "reviews.ts"))) as typeof import("../reviews.ts");
	const { ReviewStore: OldStore } = (await import(join(folder, "store.ts"))) as typeof import("../store.ts");
	const who: Who = { kind: "person", person: ids.person("rama"), name: "Rama" };
	const range = { path: "src/knock.ts", side: "RIGHT", startLine: 2, line: 4 } as const;
	let t = await testServer({ plugins: [folder] }, context);
	try {
		await t.host.root(async (ctx) => {
			const at = { store: await ctx.get(OldStore, {}), ref: REF, ctx };
			const review = oldReviews(github.request, { settleMs: 0 });
			const { draft } = await review.add(at, who, { range, sha: SHA, body: "Sent before" });
			const args = { requestId: uuidv7(), sha: SHA, drafts: [draft], event: "COMMENT", body: "" } as const;
			await review.submit(at, who, args);
			await review.add(at, who, { range, sha: SHA, body: "Still pending" });
		}, context);

		for (const name of readdirSync(folder))
			if (name !== "node_modules") rmSync(join(folder, name), { recursive: true });
		for (const name of readdirSync(ROOT))
			if (name !== "node_modules" && name !== ".git")
				cpSync(join(ROOT, name), join(folder, name), { recursive: true });
		t = await t.restart(context);

		const machineOwner = await owner(t, context);
		await t.host.root(
			async (ctx) => {
				const remote = await ctx.get(PrRemote, {});
				assert.equal((await remote.load(REF, ctx)).title, "Knock three times");
				assert.equal((await remote.recent({}, ctx)).prs.length, 2);
			},
			context,
			{ principal: machineOwner },
		);
		await t.host.root(async (ctx) => {
			const store = await ctx.get(ReviewStore, {});
			const drafts = await store.listDrafts({ pr: prKey(REF) }, ctx);
			assert.deepEqual(
				drafts.map(({ body }) => body),
				["Still pending"],
			);
			const sent = await store.listSubmissions({ pr: prKey(REF) }, ctx);
			assert.deepEqual(
				sent.map(({ submission, comments }) => [submission.state, comments[0]?.body]),
				[["sent", "Sent before"]],
			);
			// What was pending goes as it always did.
			const args = {
				requestId: uuidv7(),
				sha: SHA,
				drafts: [drafts[0]!.draft],
				event: "COMMENT",
				body: "",
			} as const;
			assert.equal((await reviews(github.request).submit({ store, ref: REF, ctx }, who, args)).sent, 1);
		}, context);
		assert.deepEqual(t.errors, []);
	} finally {
		await t.close(context);
		await restore();
		rmSync(work, { recursive: true, force: true });
	}
});

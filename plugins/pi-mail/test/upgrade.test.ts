// Another version put in its place, as `pi-roam apply` does, with the accounts there were.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, inside, outside, ROOT } from "./world.ts";

it("follows the same mail after an update and a restart", { timeout: 120_000 }, async () => {
	const work = mkdtempSync(join(tmpdir(), "mail-upgrade-"));
	const folder = join(work, "pi-mail");
	mkdirSync(folder);
	execSync(
		`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
	);
	const out = await outside();
	let server = await testServer({ plugins: [folder] }, context);
	const apply = async () => {
		await until(server.plugins, ({ dirty }) => dirty.length > 0, context);
		await server.apply(context);
	};
	try {
		out.icloud.arrive(mail("Ana <ana@x.example>", "Uno"));
		let w = await inside(server);
		const done = await w.connect((connect, ctx) =>
			connect.icloud(
				{ name: "iCloud", address: "rama@icloud.com", others: [], password: APP_PASSWORD, from: w.pi },
				ctx,
			),
		);
		assert.equal(done.kind, "done");
		await w.mine((all) => all[0]?.unread === 1, "one unread");
		const { sessions } = out.icloud.state;
		const hub = join(folder, "hub.ts");
		writeFileSync(hub, readFileSync(hub, "utf8").replace("UNDO_MS = 8_000", "UNDO_MS = 8_001"));
		// Without IDLE it asks every two minutes: this one waits for the next version.
		out.icloud.arrive(mail("Ana <ana@x.example>", "Dos"));
		await apply();
		for (let tries = 0; tries < 200 && out.icloud.state.sessions === sessions; tries += 1)
			await new Promise((resolve) => setTimeout(resolve, 50));
		await w.mine((all) => all[0]?.unread === 2 && all[0].state === "on", "in again, and following");
		assert.equal(out.icloud.state.sessions, sessions + 1, "once");
		assert.equal(out.icloud.open(), 1, "the one before let go");
		server = await server.restart(context);
		w = await inside(server);
		await w.mine((all) => all[0]?.unread === 2 && all[0].state === "on", "and after a restart");
	} finally {
		await server.close(context);
		await out.close();
		rmSync(work, { recursive: true, force: true });
	}
});

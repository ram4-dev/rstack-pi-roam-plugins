import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { owner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { shared } from "./machines/contract.ts";
import { asPerson, MACHINES, machine, piOf, ROOT } from "./world.ts";

it("an update of the plugin measures at once, also one that couldn't be", async () => {
	const t = await testServer({ plugins: [MACHINES], bases: "installed" }, context);
	try {
		const installed = join(t.userRoot, "pi-machine-usage");
		await cp(ROOT, installed, { recursive: true });
		await t.apply(context);
		const [who, pi] = [await owner(t, context), await piOf(t)];
		const fine = { cpu: 25, memory: 8000, left: 6000, disk: 80_000, diskLeft: 40_000 };
		const mac = await machine(t, who, pi, "mac", { ...fine, memory: Number.NaN });
		// The page goes on looking through the update, as one left open does.
		await asPerson(t, who, pi, async (usage, ctx) => {
			const state = (is: string) =>
				until(
					usage.machines,
					(rows) => rows?.find((row) => row.machine === mac)?.state === is,
					within(`the machine ${is}`, ctx),
				);
			await state("cannot");
			shared().says.set(mac, fine);
			// Another version: a comment alone builds the same.
			const file = join(installed, "server.ts");
			const code = await readFile(file, "utf8");
			assert.ok(code.includes("machine usage: still starting"));
			await writeFile(file, code.replace("machine usage: still starting", "machine usage: starting again"));
			await t.apply(context);
			const from = Date.now();
			await state("on");
			assert.ok(Date.now() - from < 8_000, `${Date.now() - from} ms`);
		});
	} finally {
		await t.close(context);
	}
});

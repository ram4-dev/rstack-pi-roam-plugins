import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { identityOf } from "../identity.ts";
import { shortOf } from "../room.ts";

const memory = (available: number, total = 3_000) =>
	`MemTotal:       ${total * 1024} kB\nMemFree:  1 kB\nMemAvailable:   ${available * 1024} kB\n`;
const waited = (avg10: number) => `some avg10=${avg10} avg60=0.00 avg300=0.00 total=1\nfull avg10=0.00\n`;

it("holds a message back only while memory is short", () => {
	assert.equal(shortOf(memory(900), waited(0)), null);
	assert.equal(shortOf(memory(200), waited(0)), "200 MB");
	// Waiting for memory with plenty left is some other limit's doing.
	assert.equal(shortOf(memory(900), waited(60)), null);
	assert.equal(shortOf(memory(400), waited(60)), "400 MB");
	assert.equal(shortOf(memory(400), waited(5)), null);
	assert.equal(shortOf("", ""), null);
});

it("tells a Pi from its copies", async () => {
	const root = await mkdtemp(join(tmpdir(), "automations-pi-"));
	try {
		const here = join(root, "a");
		await mkdir(here);
		const first = await identityOf(here);
		assert.equal(await identityOf(here), first);
		await cp(here, join(root, "b"), { recursive: true });
		assert.notEqual(await identityOf(join(root, "b")), first);
		// A backup carries the stores, not the file.
		await rm(join(here, "automations-pi.json"));
		assert.notEqual(await identityOf(here), first);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

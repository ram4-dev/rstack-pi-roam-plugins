// From a copy that 0.1.2 made to this version, and back: the phone is never linked again, whatever goes wrong halfway.
// Needs this repository's history.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Copy } from "../copy.ts";
import { Line } from "../line.ts";
import { probe, spareOf } from "../shape.ts";
import { contents, ID, madeByOld, naming, oldLine, oldPlugin, pathOf, works } from "./old.ts";
import { ANA, GROUP, message, outside } from "./world.ts";

let plugin: ReturnType<typeof oldPlugin>;
let Old: typeof Line;
let first: Awaited<ReturnType<typeof madeByOld>>;
const made: string[] = [];
before(async () => {
	plugin = oldPlugin();
	Old = await oldLine(plugin.folder);
	first = await madeByOld(plugin.folder);
	made.push(plugin.work, first.folder);
});
after(() => {
	probe.step = undefined;
	for (const each of made) rmSync(each, { recursive: true, force: true });
});
/** The same copy of 0.1.2, for each to break. */
function fresh(): string {
	const folder = mkdtempSync(join(tmpdir(), "wa-up-"));
	made.push(folder);
	cpSync(first.folder, folder, { recursive: true });
	return folder;
}
const GOOD = { state: "on", sockets: 1, keys: 300, chats: ["Asado del sábado", "Ana Ríos"], sent: 1, heard: [] };
const sorted = (value: Awaited<ReturnType<typeof works>>) => ({ ...value, chats: [...value.chats].sort().reverse() });
const good = (value: Awaited<ReturnType<typeof works>>, what: string) =>
	assert.deepEqual(sorted(value), { ...GOOD, chats: [...GOOD.chats].sort().reverse() }, what);

it("a copy of 0.1.2 opens linked, with all it had, and knows who waits", async () => {
	const folder = fresh();
	const had = contents(folder);
	assert.ok(had.sealed!.length > 300);
	const copy = new Copy(folder, ID);
	assert.equal(copy.whole, true);
	copy.close();
	assert.deepEqual(contents(folder), had, "not one row of what was there is touched");
	assert.ok(existsSync(spareOf(pathOf(folder))), "the keys, aside, until it is seen to work");
	const out = outside();
	const line = new Line({ folder, id: ID, key: first.key, changed: () => undefined });
	await line.resume();
	await new Promise((resolve) => setTimeout(resolve, 60));
	assert.equal(line.status.state, "on");
	assert.equal(existsSync(spareOf(pathOf(folder))), false, "and not after");
	const { rows } = line.copy.rows({ view: "waits", words: "", people: [], limit: 50, pins: false });
	assert.deepEqual(
		rows.map(({ name, text }) => [name, text]).sort(),
		[
			["Ana Ríos", "¿Lo viste?"],
			["Asado del sábado", "@Nadie ¿venís el sábado?"],
		],
		"also who named the person before the update",
	);
	assert.ok(rows.every(({ since }) => since > 0));
	await line.stop();
	out.end();
	good(await works(Line, folder, first.key), "and again");
});

it("goes back to 0.1.2, and forth again, without linking", async () => {
	const folder = fresh();
	good(await works(Line, folder, first.key), "0.2.0");
	good(await works(Old, folder, first.key), "0.1.2 over it");
	// What happens while 0.1.2 is back.
	const out = outside();
	const old = new Old({ folder, id: ID, key: first.key, changed: () => undefined });
	await old.resume();
	await out.arrive(
		naming("@Nadie ¿y?", ANA, { id: "OTRA", ago: -5 }),
		message(ANA, "¿Hoy?", { id: "ANA10", ago: -5 }),
	);
	await old.stop();
	const line = new Line({ folder, id: ID, key: first.key, changed: () => undefined });
	await line.resume();
	await new Promise((resolve) => setTimeout(resolve, 60));
	assert.deepEqual([line.status.state, line.copy.row(GROUP)!.text, line.waiting], ["on", "@Nadie ¿y?", 2]);
	assert.ok(line.copy.row(ANA)!.since > 0);
	await line.stop();
	out.end();
});

it("killed at any step, both versions still open it linked", async () => {
	for (const step of ["start", "keys", "begun", "made", "done"]) {
		const folder = fresh();
		const script = fileURLToPath(new URL("open-copy.ts", import.meta.url));
		const { signal } = spawnSync(process.execPath, [...process.execArgv, script, folder, ID, step]);
		assert.equal(signal, "SIGKILL", step);
		assert.deepEqual(contents(folder), contents(first.folder), step);
		const twin = fresh();
		rmSync(twin, { recursive: true });
		cpSync(folder, twin, { recursive: true });
		good(await works(Old, folder, first.key), `0.1.2 after dying at ${step}`);
		good(await works(Line, twin, first.key), `0.2.0 after dying at ${step}`);
		assert.deepEqual(
			readdirSync(twin).filter((name) => name.includes(".keys")),
			[],
			`nothing left of ${step}`,
		);
	}
});

it("with no room, it works all the same as 0.1.2 left it, and tries again the next time", async () => {
	for (const step of ["start", "begun", "made"]) {
		const folder = fresh();
		probe.step = (at, db) => {
			if (at !== step) return;
			// SQLite's own «database or disk is full», for its file or for the keys'.
			if (step === "start") chmodSync(folder, 0o500);
			else if (step === "begun") db.exec("pragma max_page_count = 1");
			else throw new Error("the disk failed");
		};
		const errors: unknown[] = [];
		const copy = new Copy(folder, ID, (error) => errors.push(error));
		assert.equal(copy.whole, false, step);
		assert.equal(errors.length, 1);
		assert.equal(copy.waiting(), 1, "what is new is there, in memory");
		copy.settle(ANA, copy.at(ANA));
		assert.equal(copy.waiting(), 0);
		copy.db.exec("pragma max_page_count = 1000000");
		copy.close();
		chmodSync(folder, 0o700);
		assert.deepEqual(contents(folder), contents(first.folder), step);
		const twin = mkdtempSync(join(tmpdir(), "wa-up-"));
		made.push(twin);
		cpSync(folder, twin, { recursive: true });
		good(await works(Old, twin, first.key), `0.1.2 after ${step}`);
		probe.step = undefined;
		good(await works(Line, folder, first.key), `0.2.0 after ${step}`);
		const again = new Copy(folder, ID);
		assert.equal(again.whole, true);
		again.close();
	}
	// And a whole day like that: it links, receives and sends with nothing new in the disk.
	const folder = fresh();
	probe.step = (at) => {
		if (at === "begun") throw new Error("no room");
	};
	const { heard, ...rest } = await works(Line, folder, first.key);
	assert.equal(heard.length, 1);
	good({ ...rest, heard: [] }, "in memory");
	probe.step = undefined;
});

it("a disk that stops taking what is written, at any point, leaves it linked", async () => {
	const script = fileURLToPath(new URL("open-copy.ts", import.meta.url));
	const said = new Set<string>();
	// The system itself refuses to write past so many KB of a file.
	for (const most of [0, 1, 4, 12, 32, 64, 128, 256, 100_000]) {
		const folder = fresh();
		const { stdout, status } = spawnSync(
			"bash",
			[
				"-c",
				'trap "" XFSZ; ulimit -f "$0"; exec "$@"',
				String(most),
				process.execPath,
				...process.execArgv,
				script,
				folder,
				ID,
			],
			{ encoding: "utf8" },
		);
		said.add(`${status} ${stdout.trim()}`);
		assert.deepEqual(contents(folder), contents(first.folder), `${most} KB`);
		const twin = mkdtempSync(join(tmpdir(), "wa-up-"));
		made.push(twin);
		cpSync(folder, twin, { recursive: true });
		good(await works(Old, twin, first.key), `0.1.2 after ${most} KB`);
		good(await works(Line, folder, first.key), `0.2.0 after ${most} KB`);
	}
	assert.ok(said.has("0 true") && said.has("0 false"), [...said].join(", "));
});

it("a file damaged on the way loses the chats, not the link", async () => {
	const folder = fresh();
	probe.step = (at) => {
		if (at === "keys") throw new Error("here it ends");
	};
	new Copy(folder, ID).close();
	probe.step = undefined;
	assert.ok(existsSync(spareOf(pathOf(folder))));
	assert.equal(readFileSync(spareOf(pathOf(folder))).includes("clave-secreta-de-prueba"), false, "sealed there too");
	for (const end of ["-wal", "-shm"]) rmSync(pathOf(folder) + end, { force: true });
	writeFileSync(pathOf(folder), Buffer.alloc(40_000, 7));
	const out = outside();
	const line = new Line({ folder, id: ID, key: first.key, changed: () => undefined });
	await line.resume();
	assert.equal(line.status.state, "on");
	await line.stop();
	out.end();
	// With no keys aside nothing is deleted: it is said.
	const other = fresh();
	for (const end of ["-wal", "-shm"]) rmSync(pathOf(other) + end, { force: true });
	writeFileSync(pathOf(other), Buffer.alloc(40_000, 7));
	assert.throws(() => new Copy(other, ID));
	assert.equal(readFileSync(pathOf(other)).length, 40_000);
});

it("deletes no keys it can't read: a later version's, or with another key", async () => {
	const folder = fresh();
	const db = new DatabaseSync(pathOf(folder));
	db.exec("pragma user_version = 9");
	db.close();
	assert.throws(() => new Copy(folder, ID), { trouble: "outdated" });
	const back = new DatabaseSync(pathOf(folder));
	back.exec("pragma user_version = 1");
	back.close();
	const out = outside();
	const line = new Line({ folder, id: ID, key: Buffer.alloc(32, 1), changed: () => undefined });
	await line.resume();
	assert.equal(line.status.state, "stopped");
	await line.stop();
	out.end();
	good(await works(Line, folder, first.key), "with its key again");
});

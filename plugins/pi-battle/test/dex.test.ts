// PokéAPI's shape, answered here with made-up creatures: no test asks anybody for anything.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { Dex, Unreachable } from "../dex.ts";
import { effectOn } from "../engine.ts";
import { api } from "./api.ts";

let folder: string;
const fake = api();
before(async () => {
	folder = await mkdtemp(join(tmpdir(), "dex-"));
});
after(async () => {
	fake.stop();
	await rm(folder, { recursive: true, force: true });
});

it("two whole creatures: names in Spanish, attacks of several types and one of its own", async () => {
	const { creatures, types, chart } = await new Dex(folder).team(7);
	assert.equal(creatures.length, 2);
	assert.notEqual(creatures[0]!.id, creatures[1]!.id);
	for (const { name, types: own, moves, ability, stats } of creatures) {
		assert.match(name.es, /^Criatura \d+$/);
		assert.match(name.en, /^Creature \d+$/);
		assert.match(ability.es, /^Don /);
		assert.equal(moves.length, 4);
		assert.ok(moves.some(({ type }) => own.includes(type)));
		assert.ok(new Set(moves.map(({ type }) => type)).size >= 3);
		assert.equal(new Set(moves.map((move) => move.name.en)).size, 4);
		for (const { power, accuracy } of moves) assert.ok(power > 0 && power <= 120 && accuracy > 0 && accuracy <= 100);
		assert.ok(Object.values(stats).every((each) => each > 0));
	}
	const total = creatures.flatMap(({ stats }) => Object.values(stats)).reduce((sum, each) => sum + each, 0);
	assert.ok(total >= 700 && total <= 1040, `${total}`);
	assert.equal(types.k1!.es, "Clase 1");
	// Only in one language: that one.
	assert.equal(types.k2!.es, "Kind 2");
	assert.deepEqual(
		[effectOn(chart, "k1", ["k2"]), effectOn(chart, "k1", ["k3"]), effectOn(chart, "k1", ["k4"])],
		[2, 0.5, 0],
	);
});

it("each thing is asked for once, one at a time, also by who comes later", async () => {
	const urls = fake.asked.map((url) => url);
	assert.equal(new Set(urls).size, urls.length);
	assert.equal(fake.most(), 1);
	const count = urls.length;
	const again = new Dex(folder);
	assert.deepEqual(await again.team(7), await new Dex(folder).team(7));
	assert.equal(fake.asked.length, count);
	const [id] = await again.kept();
	assert.ok((await again.picture(id!, "front"))!.length > 0);
	assert.equal(fake.asked.length, count);
	assert.ok((await readdir(folder)).every((name) => !name.endsWith(".part")));
});

it("out of reach: says so, doesn't insist, and plays with what is kept", async () => {
	fake.down(true);
	const dex = new Dex(folder);
	const kept = await dex.kept();
	assert.ok(kept.length >= 2);
	const count = fake.asked.length;
	let seed = 100;
	// One that isn't kept.
	for (; ; seed++) {
		const team = await dex.team(seed).catch((error) => error);
		if (team instanceof Unreachable) break;
	}
	assert.ok(fake.asked.length <= count + 1);
	const { creatures } = await dex.team(3, kept);
	assert.ok(creatures.every(({ id, moves }) => kept.includes(Number(id)) && moves.length > 0));
	assert.ok(fake.asked.length <= count + 1);
	fake.down(false);
});

it("a picture comes from where they are kept, or not at all", async () => {
	const dex = new Dex(folder);
	assert.equal(await dex.picture(0, "front"), undefined);
	assert.equal(await dex.picture(152, "front"), undefined);
	assert.equal(await dex.picture(1.5, "front"), undefined);
	// The invented 13 has its picture somewhere else.
	const count = fake.asked.filter((url) => url.includes("elsewhere")).length;
	assert.equal(await dex.picture(13, "front"), undefined);
	assert.equal(fake.asked.filter((url) => url.includes("elsewhere")).length, count);
});

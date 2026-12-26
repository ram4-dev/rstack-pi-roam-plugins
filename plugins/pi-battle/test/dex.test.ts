// PokéAPI's shape, answered here with made-up creatures: no test asks anybody for anything.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { Cancelled, Dex, Unreachable } from "../dex.ts";
import { type Creature, effectOn } from "../engine.ts";
import { api, CREATURE } from "./api.ts";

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

it("what an ability or an attack is: in a line, the one told most, in Spanish or else in English", async () => {
	const dex = new Dex(folder);
	const { creatures } = await dex.team(7);
	const count = fake.asked.length;
	for (const { id, ability, moves } of creatures) {
		const at = Number(/\d+/.exec(ability.en)![0]);
		assert.deepEqual(await dex.about(Number(id)), {
			name: ability,
			about: { es: at % 2 ? "" : `Lo que hace el don ${at}.`, en: `What gift ${at} does.` },
		});
		for (const { name } of moves) {
			const n = /\d+/.exec(name.en)![0];
			assert.deepEqual(await dex.about(Number(id), name.en), {
				name,
				about: { es: `Pega el golpe ${n}.`, en: `Lands hit ${n}.` },
			});
		}
		assert.deepEqual((await dex.about(Number(id), "Nobody's")).about, { es: "", en: "" });
	}
	assert.equal(fake.asked.length, count, "all of it came when they were drawn");
});

/** A folder and an API of its own, whose answers `change` may put its hands in. */
async function apart(
	fn: (dex: () => Dex, folder: string, net: ReturnType<typeof api>) => Promise<void>,
	change: (url: string, answer: () => Promise<Response>, init?: RequestInit) => Promise<Response> = (_url, answer) =>
		answer(),
): Promise<void> {
	const net = api();
	const inner = globalThis.fetch;
	globalThis.fetch = (input, init) => change(String(input), () => inner(input, init), init);
	const own = await mkdtemp(join(tmpdir(), "dex-"));
	try {
		await fn(() => new Dex(own), own, net);
	} finally {
		net.stop();
		await rm(own, { recursive: true, force: true });
	}
}

it("a cut list of what is kept is thrown away, and none is written halfway", () =>
	apart(async (dex, own) => {
		for (const text of ["", "[1,2", '{"a":1}', "[0, 999]", '["1"]']) {
			await writeFile(join(own, "whole.json"), text);
			assert.deepEqual(await dex().kept(), [], text);
			assert.ok(!(await readdir(own)).includes("whole.json"));
		}
		const one = dex();
		const wrong: string[] = [];
		let done = false;
		const reads = (async () => {
			while (!done) {
				const text = await readFile(join(own, "whole.json"), "utf8").catch(() => "[]");
				try {
					JSON.parse(text);
				} catch {
					wrong.push(text);
				}
			}
		})();
		const teams = await Promise.all([1, 2, 3, 4, 5, 6].map((seed) => one.team(seed)));
		done = true;
		await reads;
		assert.deepEqual(wrong, []);
		const ids = new Set(teams.flatMap(({ creatures }) => creatures.map(({ id }) => Number(id))));
		assert.deepEqual(new Set(await dex().kept()), ids, "none is lost when several are written at once");
	}));

it("an answer that says nothing isn't taken nor kept; and one kept from before is thrown away", async () => {
	for (const [name, answer] of Object.entries({
		"{}": () => Response.json({}),
		null: () => Response.json(null),
		"[]": () => Response.json([]),
		"a page": () => new Response("<html>sign in</html>"),
		nothing: () => new Response(null),
	}))
		await apart(
			async (dex, own, net) => {
				await assert.rejects(dex().team(3), Unreachable, name);
				assert.deepEqual(await readdir(own).catch(() => []), [], name);
				assert.equal(net.asked.length, 0);
			},
			async () => answer(),
		);
	await apart(async (dex, own) => {
		const { creatures } = await dex().team(3);
		const id = creatures[0]!.id;
		for (const [file, text] of [
			[`${CREATURE}-${id}.json`, "{}"],
			["type-1.json", '{"id":"k1"'],
			[`${CREATURE}-species-${id}.json`, '{"es":"","en":7}'],
		] as const)
			await writeFile(join(own, file), text);
		assert.deepEqual((await dex().team(3)).creatures[0], creatures[0]);
		assert.doesNotMatch(await readFile(join(own, `${CREATURE}-${id}.json`), "utf8"), /^\{\}$/);
	});
});

it("a creature with a stat missing isn't played with", () =>
	apart(
		async (dex, own) => {
			await assert.rejects(dex().team(3), Unreachable);
			assert.ok((await readdir(own)).every((file) => !new RegExp(`^${CREATURE}-\\d`).test(file)));
		},
		async (url, answer) => {
			const said = await answer();
			if (!new RegExp(`/${CREATURE}/\\d+$`).test(url)) return said;
			const body = (await said.json()) as { stats: { base_stat?: number }[] };
			delete body.stats[0]!.base_stat;
			return Response.json(body);
		},
	));

it("an endless answer is cut while it comes, a text or a picture, also if it lies about its size", async () => {
	for (const [which, most] of [
		[/\/type\/1$/, 4e6],
		[/png$/, 1.5e6],
	] as const) {
		let sent = 0;
		let cut = false;
		await apart(
			async (dex) => {
				if (which.source.includes("png")) assert.equal(await dex().picture(7, "front"), undefined);
				else await assert.rejects(dex().team(3), Unreachable);
				assert.ok(sent > 0 && sent < most, `${sent} bytes were taken`);
				assert.ok(cut, "and nobody goes on sending");
			},
			async (url, answer) =>
				!which.test(url)
					? answer()
					: new Response(
							new ReadableStream({
								pull(to) {
									sent += 250_000;
									to.enqueue(new Uint8Array(250_000).fill(97));
								},
								cancel() {
									cut = true;
								},
							}),
							{ headers: { "content-length": "10" } },
						),
		);
	}
});

it("nobody is followed to another place, nor a picture out of its folder", () =>
	apart(
		async (dex, _own, net) => {
			assert.equal(await dex().picture(7, "front"), undefined);
			assert.deepEqual(
				net.asked.filter((url) => !url.startsWith("https://pokeapi.co/api/v2/")),
				[],
			);
		},
		async (url, answer, init) => {
			assert.equal(init?.redirect, "error");
			const said = await answer();
			if (!url.endsWith(`/${CREATURE}/7`)) return said;
			const body = (await said.json()) as { sprites: object };
			const out = "https://raw.githubusercontent.com/PokeAPI/sprites/";
			body.sprites = { front_default: `${out}../../other/x.png`, back_default: `${out}%2e%2e/%2e%2e/other/x.png` };
			return Response.json(body);
		},
	));

it("called off: what is on its way is cut, and nothing else is asked for; later it can go on", () =>
	apart(
		async (dex, _own, net) => {
			const one = dex();
			const team = one.team(9);
			const other = one.team(10);
			while (net.asked.length < 3) await new Promise((done) => setTimeout(done, 5));
			one.cancel();
			const count = net.asked.length;
			const anew = one.team(9);
			await assert.rejects(team, Cancelled);
			await assert.rejects(other, Cancelled);
			assert.equal((await anew).creatures.length, 2);
			assert.ok(net.asked.length > count);
			const some = one.team(4321).catch((error: unknown) => error);
			await new Promise((done) => setTimeout(done, 30));
			one.cancel();
			const then = net.asked.length;
			assert.ok((await some) instanceof Cancelled);
			await new Promise((done) => setTimeout(done, 500));
			assert.equal(net.asked.length, then);
			// By whoever asked for it, while others go on.
			let wanted = true;
			const mine = one.team(77, undefined, () => wanted);
			wanted = false;
			await assert.rejects(mine, Cancelled);
			one.close();
			const last = net.asked.length;
			await assert.rejects(one.team(1234), Unreachable);
			assert.equal(net.asked.length, last);
		},
		(_url, answer, init) =>
			new Promise((done, fail) => {
				// As the real one: cut, it says nothing more.
				const timer = setTimeout(() => done(answer()), 5);
				const cut = () => {
					clearTimeout(timer);
					fail(init!.signal!.reason);
				};
				init?.signal?.addEventListener("abort", cut, { once: true });
			}),
	));

it("kept before there were descriptions: it is played with, and each is asked for once, when somebody looks", () =>
	apart(async (dex, own, net) => {
		const { creatures } = await dex().team(3);
		const [one] = creatures as [Creature];
		for (const file of await readdir(own)) {
			if (!/^(ability|move)-/.test(file)) continue;
			const { about: _about, ...before } = JSON.parse(await readFile(join(own, file), "utf8"));
			await writeFile(join(own, file), JSON.stringify(before));
		}
		const count = net.asked.length;
		net.down(true);
		const later = dex();
		assert.deepEqual((await later.team(3)).creatures, creatures);
		await assert.rejects(later.about(Number(one.id)), Unreachable);
		assert.deepEqual((await dex().team(3)).creatures, creatures, "what was kept still is");
		net.down(false);
		await assert.rejects(later.about(Number(one.id)), Unreachable, "it doesn't insist by itself");
		later.wake();
		const [a, b] = await Promise.all([later.about(Number(one.id)), later.about(Number(one.id))]);
		assert.deepEqual(a, b);
		assert.match(a.about.en, /^What gift/);
		assert.match((await later.about(Number(one.id), one.moves[0]!.name.en)).about.es, /^Pega/);
		await dex().about(Number(one.id));
		assert.equal(net.asked.length, count + 3, "one out of reach, and one for each");
	}));

it("a description that isn't one: too long, or not a text, is none or isn't kept", async () => {
	for (const [text, is] of [
		["x".repeat(5_000), ""],
		["  a\u0000b\n\nc ", "a b c"],
		["<img src=x>", "<img src=x>"],
	] as const)
		await apart(
			async (dex) => {
				const one = dex();
				const [first] = (await one.team(3)).creatures as [Creature];
				assert.equal((await one.about(Number(first.id))).about.en, is);
			},
			async (url, answer) => {
				const said = await answer();
				if (!url.includes("/ability/")) return said;
				const entry = { flavor_text: text, language: { name: "en" } };
				return Response.json({ ...((await said.json()) as object), flavor_text_entries: [entry] });
			},
		);
});

it("a description of another shape is none, and what it was of is played with all the same", async () => {
	for (const odd of ["text", 7, { a: 1 }, [null], [7], [{ flavor_text: { a: 1 }, language: { name: "en" } }], [[]]])
		await apart(
			async (dex, own) => {
				const { creatures } = await dex().team(3);
				const [first] = creatures as [Creature];
				assert.ok(creatures.every(({ moves, ability }) => moves.length === 4 && ability.en !== ""));
				const about = { es: "", en: "" };
				assert.deepEqual(await dex().about(Number(first.id)), { name: first.ability, about });
				assert.deepEqual((await dex().about(Number(first.id), first.moves[0]!.name.en)).about, about);
				// Kept with it, too.
				for (const file of await readdir(own)) {
					if (!/^(ability|move)-/.test(file)) continue;
					const kept = JSON.parse(await readFile(join(own, file), "utf8"));
					await writeFile(join(own, file), JSON.stringify({ ...kept, about: odd }));
				}
				assert.deepEqual((await dex().team(3)).creatures, creatures);
			},
			async (url, answer) => {
				const said = await answer();
				if (!/\/(ability|move)\//.test(url)) return said;
				return Response.json({ ...((await said.json()) as object), flavor_text_entries: odd });
			},
		);
});

it("with no network it is known in seconds, also if nobody even says no", async () => {
	let isHung = false;
	await apart(
		async (dex, _own, net) => {
			await dex().team(3);
			for (const hangs of [false, true]) {
				net.down(!hangs);
				isHung = hangs;
				// Of what is kept there is something, but not of every pair: each one that isn't is told.
				const one = dex();
				let told = 0;
				const from = Date.now();
				for (let seed = 100; seed < 106; seed++)
					await one.team(seed).catch((error) => {
						assert.ok(error instanceof Unreachable);
						told++;
					});
				assert.ok(told > 0);
				assert.ok(Date.now() - from < 6_000, `${Date.now() - from} ms`);
				assert.equal((await one.team(3, await one.kept())).creatures.length, 2);
				assert.ok(Date.now() - from < 7_000, `${Date.now() - from} ms`);
			}
		},
		(_url, answer, init) =>
			isHung
				? new Promise((_done, fail) => {
						init?.signal?.addEventListener("abort", () => fail(init.signal!.reason), { once: true });
					})
				: answer(),
	);
});

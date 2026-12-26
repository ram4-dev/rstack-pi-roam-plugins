// On a real server of Pi, beside the real Limits: whose tokens are whose, who may do what, and what stays.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	owner as machineOwner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { ArenaKind, Here, type View } from "../contract.ts";
import { Store } from "../store.ts";
import { api, CREATURE } from "./api.ts";
import { arenaOf, asServer, BATTLE, LIMITS, piOf, session, used } from "./world.ts";

let t: TestServer;
let pi: WorkspaceId;
let net: ReturnType<typeof api>;
let [ana, beto]: PagePerson[] = [];
before(async () => {
	net = api();
	t = await testServer({ plugins: [BATTLE, LIMITS] }, context);
	pi = await piOf(t);
	ana = await machineOwner(t, context);
	beto = await person(t, { name: "Beto", in: [pi], role: "editor" }, context);
});
after(async () => {
	assert.deepEqual(t.errors, []);
	await t.close(context);
	net.stop();
});

type Arena = Reference<typeof ArenaKind.contract>;
/** As a page of `who` with the game open. */
const playing = <T>(who: PagePerson, fn: (arena: Arena, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(
		async (ctx) => {
			const thing = await arenaOf(t);
			const here = await ctx.get(Here, { workspace: pi, thing });
			try {
				return await fn(await ctx.get(ArenaKind.contract, { workspace: pi, thing }), ctx);
			} finally {
				here.release();
			}
		},
		context,
		{ principal: who },
	);
const seen = (arena: Arena, what: string, is: (view: View) => boolean, ctx: Ctx<PiRoamPrincipal>) =>
	until(withTicks(arena, "play")!.view, is, within(what, ctx));

it("the level is of who made the sessions, also by its agents; not of who may read them", async () => {
	const by = (who: PagePerson) => ({ kind: "person", person: who.person }) as const;
	const hers = await session(t, pi, by(ana), "De Ana");
	const his = await session(t, pi, by(beto), "De Beto");
	const byAgent = await session(t, his, { kind: "agent", session: his }, "De un agente de Beto").catch(
		() => undefined,
	);
	await used(t, hers, 1_000_000);
	await used(t, his, 9_000_000);
	const ofAgents = await session(t, pi, { kind: "agent", session: his }, "De agentes, en Pi");
	await used(t, ofAgents, 2_000_000);
	if (byAgent !== undefined) await used(t, byAgent, 90_000_000);
	const viewOf = (who: PagePerson) => playing(who, (arena, ctx) => seen(arena, "a team", ({ ready }) => ready, ctx));
	const [mine, theirs] = [await viewOf(ana), await viewOf(beto)];
	assert.deepEqual(
		[mine.tokens, mine.sessions, mine.counts],
		[3_000_000, 2, true],
		"hers, and what agents made in her Pi",
	);
	assert.equal(theirs.tokens, byAgent === undefined ? 9_000_000 : 99_000_000);
	assert.ok(theirs.level > mine.level);
	assert.equal(mine.team.length, 2);
});

it("two people, on the server; and it is there after Pi starts again", async () => {
	const id = await playing(ana, async (hers, one) =>
		playing(beto, async (his, two) => {
			await seen(his, "a team", ({ ready }) => ready, two);
			await seen(hers, "a team", ({ ready }) => ready, one);
			const [a, b] = [withTicks(hers, "play")!, withTicks(his, "play")!];
			await a.seek({ on: true }, one);
			const { seekers } = await seen(his, "her on the list", ({ seekers }) => seekers.length === 1, two);
			await b.ask({ person: seekers[0]!.person }, two);
			await seen(hers, "being asked", ({ asked }) => asked.length === 1, one);
			await a.answer({ person: beto.person, yes: true }, one);
			const { match } = await seen(his, "a battle", ({ match }) => match !== null, two);
			await a.choose({ match: match!.id, turn: 1, pick: "0" }, one);
			await b.choose({ match: match!.id, turn: 1, pick: "1" }, two);
			await seen(hers, "the next turn", ({ match }) => match?.turn === 2, one);
			return match!.id;
		}),
	);
	t = await t.restart(context);
	await playing(ana, async (arena, ctx) => {
		const { match } = await seen(arena, "the battle", ({ match }) => match !== null, ctx);
		assert.deepEqual([match!.id, match!.turn, match!.end], [id, 2, null]);
		assert.ok(match!.goneAt > 0, "beto isn't there yet");
		await withTicks(arena, "play")!.giveUp({ match: id }, ctx);
		const { lost, past } = await seen(arena, "the end", ({ match }) => match?.end != null, ctx);
		assert.deepEqual([lost, past[0]!.why, past[0]!.rival], [1, "gaveUp", "Beto"]);
	});
});

it("without Limits, everybody is level 5 and plays", async () => {
	const alone = await testServer({ plugins: [BATTLE] }, context);
	const kept = [t, pi, ana] as const;
	try {
		[t, pi, ana] = [alone, await piOf(alone), await machineOwner(alone, context)];
		const view = await playing(ana, (arena, ctx) => seen(arena, "a team", ({ ready }) => ready, ctx));
		assert.deepEqual([view.level, view.counts], [5, false]);
	} finally {
		[t, pi, ana] = kept;
		await alone.close(context);
	}
});

it("a picture, and what an ability is, come through Pi's own server, to who plays", async () => {
	await playing(beto, async (arena, ctx) => {
		const { team } = await seen(arena, "a team", ({ ready }) => ready, ctx);
		const { art, ability, moves } = team[0]!.creature;
		const play = withTicks(arena, "play")!;
		const { data } = await play.picture({ id: Number(art), kind: "front" }, ctx);
		assert.equal(Buffer.from(data, "base64").subarray(1, 4).toString(), "PNG");
		// The machine's two are drawn meanwhile: until they are, others are asked for.
		let count = -1;
		while (count !== net.asked.length) {
			count = net.asked.length;
			await pause(600);
		}
		const about = await play.about({ creature: Number(art), move: -1 }, ctx);
		assert.deepEqual([about.name, about.reached], [ability, true]);
		assert.match(about.text.en, /^What gift/);
		const hit = await play.about({ creature: Number(art), move: 1 }, ctx);
		assert.deepEqual(hit.name, moves[1]!.name);
		assert.match(hit.text.es, /^Pega el golpe/);
		// Of one that isn't theirs, nothing; and nobody is asked for it.
		const other = [1, 2, 3].find((id) => team.every(({ creature }) => creature.art !== `${id}`))!;
		assert.equal((await play.about({ creature: other, move: -1 }, ctx)).name.en, "");
		assert.equal(net.asked.length, count);
	});
});

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** What nobody caught while `fn` ran: in a real Pi, each of these stops it. */
async function uncaught(fn: () => Promise<void>): Promise<unknown[]> {
	const all: unknown[] = [];
	const note = (error: unknown) => void all.push(error);
	process.on("unhandledRejection", note);
	process.on("uncaughtException", note);
	try {
		await fn();
		await pause(300);
	} finally {
		process.off("unhandledRejection", note);
		process.off("uncaughtException", note);
	}
	return all;
}
/** `fn` on a server of its own, with PokéAPI's stand-in. */
async function apart(
	plugins: readonly string[],
	fn: (own: TestServer, net: ReturnType<typeof api>) => Promise<void>,
): Promise<void> {
	const kept = [t, pi, ana, beto] as const;
	const net = api();
	const own = await testServer({ plugins: [...plugins] }, context);
	try {
		[t, pi, ana] = [own, await piOf(own), await machineOwner(own, context)];
		await fn(own, net);
	} finally {
		// It may have been started again meanwhile.
		const last = t;
		[t, pi, ana, beto] = kept;
		net.stop();
		await last.close(context);
	}
}
it("files that were cut in its cache don't stop Pi, nor the game", async () => {
	const all = await uncaught(() =>
		apart([BATTLE], async (own) => {
			const folder = join(own.dataDir, "cache", "ram4.battle");
			const cache = await own.host
				.registry((await import("@earendil-works/pi-roam/v1/server")).ServerRuntime, context)
				.then(
					({ value }) => join(value.cacheDir, "ram4.battle"),
					() => folder,
				);
			await mkdir(cache, { recursive: true });
			for (const file of ["whole.json", "type-1.json", `${CREATURE}-7.json`]) await writeFile(join(cache, file), "");
			await playing(ana, async (arena, ctx) => {
				const { team } = await seen(arena, "a team", ({ ready }) => ready, ctx);
				assert.equal(team.length, 2);
			});
			assert.deepEqual(JSON.parse(await readFile(join(cache, "whole.json"), "utf8")).length >= 2, true);
			assert.deepEqual(own.errors, []);
		}),
	);
	assert.deepEqual(all, []);
});

it("somebody with no role isn't there: nothing is asked for them, nor kept", () =>
	apart([BATTLE], async (own, net) => {
		await playing(ana, async (arena, ctx) => seen(arena, "a team", ({ ready }) => ready, ctx));
		const nobody = await person(own, { name: "Nadie" }, context);
		const viewer = await person(own, { name: "Mira", in: [pi], role: "viewer" }, context);
		const count = net.asked.length;
		const thing = await arenaOf(own);
		for (const params of [
			{ workspace: pi, thing },
			{ workspace: "" as WorkspaceId, thing },
			{ workspace: pi, thing: "constructor" as typeof thing },
		])
			await assert.rejects(
				own.host.root(async (ctx) => (await ctx.get(Here, params)).release(), context, { principal: nobody }),
			);
		await pause(500);
		assert.equal(net.asked.length, count);
		const people = await asServer(own, async (ctx) =>
			(await (await ctx.get(Store, {})).all({ kind: "person" }, ctx)).join(""),
		);
		assert.ok(!people.includes(nobody.person));
		// Who only looks at Pi can play.
		await playing(viewer, async (arena, ctx) => seen(arena, "a team", ({ ready }) => ready, ctx));
	}));

it("nothing is asked for before the game is open, once it is closed, or with the plugin gone", async () => {
	const all = await uncaught(() =>
		apart([LIMITS], async (own, net) => {
			// As a person's own plugin: it can be taken away.
			const mine = join(own.userRoot, "pi-battle");
			await cp(BATTLE, mine, { recursive: true, filter: (path) => !/\/(test|node_modules)(\/|$)/.test(path) });
			const manifest = join(mine, "plugin.json");
			await writeFile(manifest, (await readFile(manifest, "utf8")).replace(/\s*"default": "off",/, ""));
			await own.apply(context);
			/** After what was already on its way, none. */
			const quiet = async (what: string) => {
				await pause(50);
				const count = net.asked.length;
				await pause(1500);
				assert.equal(net.asked.length, count, what);
			};
			const loading = async () => {
				const count = net.asked.length;
				while (net.asked.length < count + 3) await pause(10);
			};
			await quiet("nobody opened it");
			assert.equal(net.asked.length, 0);
			await playing(ana, loading);
			await quiet("the game is closed");
			await playing(ana, async (arena, ctx) => {
				await loading();
				// Opened again, it goes on; and then the plugin is taken away with the game open.
				await rm(mine, { recursive: true });
				await own.apply(context).catch(() => undefined);
				void [arena, ctx];
			}).catch(() => undefined);
			await quiet("the plugin is gone");
		}),
	);
	assert.deepEqual(all, []);
});

it("a Limits that counts in another way: level 5, and it plays", async () => {
	// No plugin may be inside another.
	const folder = await mkdtemp(join(tmpdir(), "limits-"));
	const elsewhere = join(folder, "limits");
	await cp(fileURLToPath(new URL("./limits/", import.meta.url)), elsewhere, { recursive: true });
	await symlink(join(BATTLE, "node_modules"), join(elsewhere, "node_modules"));
	const all = await uncaught(() =>
		apart([BATTLE, elsewhere], async (own) => {
			const made = await session(own, pi, { kind: "person", person: ana.person }, "De Ana");
			(globalThis as { SESSION?: string }).SESSION = made;
			const view = await playing(ana, (arena, ctx) => seen(arena, "a team", ({ ready }) => ready, ctx));
			assert.deepEqual([view.level, view.counts, view.tokens], [5, false, 0]);
		}),
	);
	await rm(folder, { recursive: true });
	assert.deepEqual(all, []);
});

it("PokéAPI out of reach with nothing kept: it is told, and tried again when asked; then it is played without it", () =>
	apart([BATTLE], async (own, net) => {
		net.down(true);
		await playing(ana, async (arena, ctx) => {
			const play = withTicks(arena, "play")!;
			const view = await seen(arena, "it to be told", ({ unreachable }) => unreachable, ctx);
			assert.deepEqual([view.ready, view.team], [false, []]);
			await play.askAgain({}, ctx);
			assert.equal((await seen(arena, "the same", ({ drawing }) => !drawing, ctx)).unreachable, true);
			net.down(false);
			await play.askAgain({}, ctx);
			assert.equal((await seen(arena, "a team", ({ ready }) => ready, ctx)).unreachable, false);
			// The machine's two are kept by now.
			while ((await seen(arena, "a team", () => true, ctx)).match === null) await play.machine(ctx);
			net.down(true);
			const { match } = await seen(arena, "a battle", ({ match }) => match !== null, ctx);
			await play.giveUp({ match: match!.id }, ctx);
			await play.leave({ match: match!.id }, ctx);
			for (let times = 0; times < 2; times++) {
				await play.machine(ctx);
				const { match, unreachable } = await seen(arena, "another", ({ match }) => match !== null, ctx);
				assert.equal(unreachable, false, "with those that are kept");
				await play.giveUp({ match: match!.id }, ctx);
				await play.leave({ match: match!.id }, ctx);
			}
		});
		assert.deepEqual(own.errors, []);
	}));

it("a Pi that kept what 0.1 did: its setting and its own creatures go, and what was won stays", () =>
	apart([BATTLE], async (own) => {
		const creature = (n: number) => ({
			...{ id: `own-${n}`, name: { es: "Uno", en: "One" }, types: ["x"], moves: [], ability: { es: "", en: "" } },
			...{ stats: { hp: 80, atk: 80, def: 80, spa: 80, spd: 80, spe: 80 }, art: "own:x" },
		});
		const team = { creatures: [creature(1), creature(2)], types: { x: { es: "X", en: "X" } }, chart: {} };
		const past = [{ at: 5, rival: "Beto", machine: false, won: true, why: "fainted" }];
		const row = { person: ana.person, own: team, api: null, drawnOn: "", won: 2, lost: 1, past };
		const side = {
			level: 5,
			active: 0,
			seen: [true, false],
			team: team.creatures.map((creature) => ({ creature, hp: 9, most: 9 })),
		};
		const seat = (person: string) => ({ person, name: person, level: 5, goneAt: 0, again: false, left: false });
		const battle = { dice: 1, turn: 3, chart: {}, sides: [side, side], happened: [], end: null };
		const playing_ = {
			id: "b",
			seats: [seat(ana.person), seat("")],
			battle,
			types: {},
			choices: [null, null],
			at: 1,
			endsAt: 2,
		};
		const kept = (kind: "person" | "battle" | "setting") =>
			asServer(t, async (ctx) => (await ctx.get(Store, {})).all({ kind }, ctx));
		await asServer(own, async (ctx) => {
			const rows = [
				{ kind: "person" as const, id: ana.person, body: JSON.stringify(row) },
				{ kind: "battle" as const, id: "b", body: JSON.stringify(playing_) },
				{ kind: "setting" as const, id: "api", body: '{"api":false}' },
			];
			await (await ctx.get(Store, {})).put({ rows }, ctx);
		});
		const again = await own.restart(context);
		t = again;
		await playing(ana, async (arena, ctx) => {
			const view = await seen(arena, "a team", ({ ready }) => ready, ctx);
			assert.deepEqual([view.match, view.won, view.lost, view.past.length], [null, 2, 1, 1]);
			assert.ok(view.team.every(({ creature }) => /^Criatura/.test(creature.name.es)));
		});
		assert.deepEqual([await kept("battle"), await kept("setting")], [[], []]);
		const [person] = (await kept("person")).map((body) => JSON.parse(body) as object);
		assert.ok(person !== undefined && !("own" in person) && !("api" in person));
		assert.deepEqual(again.errors, []);
	}));

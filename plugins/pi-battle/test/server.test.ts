// On a real server of Pi, beside the real Limits: whose tokens are whose, who may do what, and what stays.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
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
import { arenaOf, BATTLE, LIMITS, piOf, session, used } from "./world.ts";

let t: TestServer;
let pi: WorkspaceId;
let [ana, beto]: PagePerson[] = [];
before(async () => {
	t = await testServer({ plugins: [BATTLE, LIMITS] }, context);
	pi = await piOf(t);
	ana = await machineOwner(t, context);
	beto = await person(t, { name: "Beto", in: [pi], role: "editor" }, context);
});
after(async () => {
	assert.deepEqual(t.errors, []);
	await t.close(context);
});

type Arena = Reference<typeof ArenaKind.contract>;
/** As a page of `who` with the game open. */
const playing = <T>(who: PagePerson, fn: (arena: Arena, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(
		async (ctx) => {
			const here = await ctx.get(Here, {});
			try {
				return await fn(await ctx.get(ArenaKind.contract, { workspace: pi, thing: await arenaOf(t) }), ctx);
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

it("only who runs Pi turns PokéAPI on; it is off until then", async () => {
	await playing(beto, async (arena, ctx) => {
		assert.equal(withTicks(arena, "configure"), undefined);
		assert.equal((await seen(arena, "a team", ({ ready }) => ready, ctx)).api, false);
	});
	await playing(ana, async (arena) => assert.notEqual(withTicks(arena, "configure"), undefined));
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

it("a picture is of Pi's own server, for people who are signed in, and only with PokéAPI on", async () => {
	const { api } = await import("./api.ts");
	const fake = api();
	try {
		const get = (token?: string) =>
			fetch(`http://127.0.0.1:${t.port}/x/ram4.battle/picture/7/front`, {
				headers: token === undefined ? {} : { Authorization: `Bearer ${token}` },
			});
		assert.equal((await get(t.token(beto))).status, 404);
		await playing(ana, async (arena, ctx) => {
			await withTicks(arena, "configure")!.useApi({ on: true }, ctx);
			const { team } = await seen(arena, "PokéAPI's", ({ from, ready }) => from === "api" && ready, ctx);
			assert.match(team[0]!.creature.name.es, /^Criatura/);
		});
		const answer = await get(t.token(beto));
		assert.deepEqual([answer.status, answer.headers.get("content-type")], [200, "image/png"]);
		assert.ok((await answer.arrayBuffer()).byteLength > 100);
		assert.notEqual((await get()).status, 200);
	} finally {
		fake.stop();
	}
});

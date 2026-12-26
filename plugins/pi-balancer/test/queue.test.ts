// Sessions there was no room for: they wait, and open by themselves as a machine gets room.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, type TestContext } from "node:test";
import { type EpochMs, epochNow, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Keeping } from "../queue.ts";
import { BalancerStore, inOrder, type Kept } from "../store.ts";
import { IDLE } from "./machines/contract.ts";
import {
	asAgents,
	ask,
	asker,
	asOwner,
	asServer,
	close,
	eventually,
	finish,
	folder,
	hasFolders,
	home,
	machine,
	open,
	owner,
	restart,
	says,
	sessions,
	start,
	writeDispatch,
} from "./world.ts";

const FULL = { ramGb: 1 };
const FREE = { ramGb: 12 };

beforeEach(async () => {
	process.env.RAM4_BALANCER_LOOK_MS = "150";
	await start();
});
afterEach(async () => {
	await close();
	delete process.env.RAM4_BALANCER_LOOK_MS;
});

/** rstack's file with those machines, and no pause between two unless said. */
const file = (names: readonly string[], more: Record<string, unknown> = {}) =>
	writeDispatch({
		machines: Object.fromEntries(names.map((name) => [name, { roles: ["worker", "verifier"] }])),
		queue: { pauseSeconds: 0 },
		...more,
	});
/** From now on the clock is the test's: measures are old at once as it goes on. */
function clock(test: TestContext) {
	let now = epochNow() as number;
	test.mock.timers.enable({ apis: ["Date"], now });
	return (ms: number) => {
		now += ms;
		test.mock.timers.setTime(now);
	};
}
const AGAIN = 31_000;
const waiting = () => asServer(async (ctx) => (await ctx.get(BalancerStore, {})).waiting({}, ctx));
const names = async () => (await waiting()).map(({ name }) => name);
const queued = async (asked: Parameters<typeof ask>[0] = {}) => {
	const answer = await ask(asked);
	if (answer.opened !== "queued") throw new Error(`it doesn't wait: ${JSON.stringify(answer)}`);
	return answer;
};
const opens = (count: number) =>
	eventually(`${count} open`, async () => (await sessions()).length === count && (await waiting()).length === 0);
/** How often the asker got a message from the balancer, once its agents answered. */
const heard = async (count: number) => {
	await finish();
	const answers = async () => {
		const read = await asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session: asker })).answer({ entries: 50 }, ctx),
		);
		return read.answers.filter(({ author }) => author?.kind === "plugin" && author.name === "Balancer").length;
	};
	await eventually(`${count} messages`, async () => (await answers()) >= count);
	assert.equal(await answers(), count);
};

/** One in the queue that nobody ever comes for. */
const enqueueIdle = (machine: MachineId) =>
	asServer(async (ctx) => {
		const principal = { kind: "person", person: owner.person, name: "" };
		const row = {
			...{ id: "idle", origin: IDLE, name: "Olvidada", by: "x", asked: "{}", extra: "", urgent: false, why: "" },
			...{ asker: JSON.stringify({ principal, workspace: home }), fits: [machine] },
		};
		return (await ctx.get(BalancerStore, {})).enqueue({ row }, ctx);
	});

describe("a session with no room", () => {
	it("waits, says its place and why, and opens by itself on the machine that gets room", async (test) => {
		const mini = await machine("mini", FULL);
		await machine("oficina", FULL);
		await file(["mini", "oficina"]);
		const first = await queued({ name: "Uno", repo: "acme/tienda" });
		assert.equal(first.place, 1);
		// Only the machines it may use, not This device, which isn't in the file.
		const short = "1 GB of RAM available, needs 2.5: 1 for it and 1.5 left free";
		assert.equal(first.why, `mini: ${short}; oficina: ${short}`);
		const second = await queued({ name: "Dos" });
		assert.equal(second.place, 2);
		// Whose the others are is nobody's business.
		assert.doesNotMatch(second.why, /Uno/);
		assert.deepEqual(await sessions(), []);
		const mine = await asAgents(asker, (use, ctx) => use.myWaiting({}, ctx));
		assert.deepEqual(
			mine.map(({ name, place, by, repo }) => [name, place, by, repo]),
			[
				["Uno", 1, "Asker", "acme/tienda"],
				["Dos", 2, "Asker", null],
			],
		);
		const forward = clock(test);
		says(mini, { ramGb: 3 });
		forward(AGAIN);
		// Room for one alone: the first.
		await eventually("the first is open", async () => (await sessions()).length === 1);
		await new Promise((resolve) => setTimeout(resolve, 1_000));
		assert.deepEqual(
			(await sessions()).map(({ name }) => name),
			["Uno"],
		);
		assert.deepEqual(await names(), ["Dos"]);
		says(mini, FREE);
		forward(AGAIN);
		await opens(2);
		await heard(2);
	});

	it("is refused where a rule keeps it out, or it never fits: that is no queue", async () => {
		await machine("mini", { ...FULL, totalGb: 8 });
		await machine("oficina", FULL);
		await file(["mini", "oficina"], { repos: { "acme/tienda": { mini: "low" } } });
		assert.equal((await ask({ repo: "acme/tienda", complexity: "high" })).opened, "no");
		assert.equal((await ask({ role: "validation" })).opened, "no");
		const never = await ask({ repo: "acme/tienda", ramGb: 7.5 });
		assert.equal(never.opened, "no");
		assert.match(never.discarded.find((each) => each.machine === "mini")!.why, /never fit there: it has 8/);
		// Elsewhere it fits, once there is room.
		assert.equal((await ask({ ramGb: 7.5 })).opened, "queued");
		assert.equal((await ask({ queue: false })).opened, "no");
		assert.equal((await names()).length, 1);
	});

	it("goes before those that come later, but for a machine it can't use", async () => {
		const mini = await machine("mini", FULL);
		await machine("oficina", FREE);
		await file(["mini", "oficina"], { repos: { "acme/tienda": { mini: "high" } } });
		await queued({ name: "Uno", repo: "acme/tienda" });
		// The other machine is of no use to it.
		assert.equal((await open()).opened, "yes");
		says(mini, FREE);
		// Measured again only later: until then nobody passes it there.
		const answer = await ask({ machine: "mini" });
		assert.equal(answer.opened, "queued");
	});

	it("opens one of twenty at a time, all of them, each once, in the order they came", async (test) => {
		const mini = await machine("mini", FULL);
		await file(["mini"], { queue: { pauseSeconds: 60 } });
		const all = Array.from({ length: 20 }, (_, n) => `N${String(n).padStart(2, "0")}`);
		await Promise.all(all.map((name) => queued({ name })));
		const order = await names();
		assert.deepEqual([...order].sort(), all);
		const forward = clock(test);
		says(mini, { ramGb: 16 });
		for (let count = 1; count <= 20; count++) {
			forward(61_000);
			await eventually(`${count} open`, async () => (await sessions()).length >= count);
			assert.equal((await sessions()).length, count, "one, and then the pause");
		}
		await opens(20);
		// By name each once; those made first are the first that came.
		assert.deepEqual((await sessions()).map(({ name }) => name).sort(), all);
	});

	it("survives a restart: nothing lost, nothing twice, whenever it was cut", async (test) => {
		const mini = await machine("mini", FULL);
		await file(["mini"]);
		for (const name of ["Uno", "Dos", "Tres"]) await queued({ name });
		await restart();
		assert.deepEqual(await names(), ["Uno", "Dos", "Tres"]);
		// Cut with the machine given and the session made, but nobody told: what is there is taken.
		await asServer(async (ctx) => {
			const store = await ctx.get(BalancerStore, {});
			const [row] = await store.waiting({}, ctx);
			await store.keepWith({ id: row!.id, extra: JSON.stringify({ ...JSON.parse(row!.extra), before: [] }) }, ctx);
			assert.equal(await store.give({ id: row!.id, machine: mini, reason: "it was free", ramGb: 0 }, ctx), true);
			const by = { kind: "person", person: owner.person } as const;
			const things = await ctx.get(Things, {});
			await makeWorkspace(things, SessionWorkspace, { workspace: home, name: "Uno", input: {}, by }, ctx);
		});
		await restart();
		await eventually("the one cut is taken", async () => (await names()).length === 2);
		assert.deepEqual(
			(await sessions()).map(({ name }) => name),
			["Uno"],
		);
		const forward = clock(test);
		says(mini, FREE);
		forward(AGAIN);
		await opens(3);
		assert.deepEqual((await sessions()).map(({ name }) => name).sort(), ["Dos", "Tres", "Uno"]);
	});

	it("isn't sent to a machine that doesn't answer or says what can't be", async (test) => {
		const mini = await machine("mini", FULL);
		await file(["mini"]);
		await queued({ name: "Uno" });
		const forward = clock(test);
		says(mini, { ramGb: 99 });
		forward(AGAIN);
		await eventually("it isn't believed", async () => /can't be/.test((await waiting())[0]!.why));
		says(mini, FREE, "fails");
		forward(AGAIN);
		await eventually("it doesn't answer", async () => /connection refused/.test((await waiting())[0]!.why));
		assert.deepEqual(await sessions(), []);
		says(mini, FREE);
		forward(AGAIN);
		await opens(1);
	});

	it("that is big lets others by for half an hour, then the machine it needs is kept for it", async (test) => {
		const mini = await machine("mini", { ramGb: 4 });
		await machine("oficina", { ramGb: 2 });
		await file(["mini", "oficina"]);
		await queued({ name: "Grande", ramGb: 5 });
		await queued({ name: "Chica" });
		await eventually("the small one goes by", async () => (await sessions()).length === 1);
		const forward = clock(test);
		forward(31 * 60_000);
		await queued({ name: "Otra" });
		await eventually("it is kept", async () =>
			/kept for one that has waited long/.test((await waiting()).at(-1)!.why),
		);
		says(mini, { ramGb: 9 });
		forward(AGAIN);
		await opens(3);
	});

	it("with a folder waits for the machine that has it: one without it is no try, and out for it alone", async (test) => {
		const mini = await machine("mini", FULL);
		const oficina = await machine("oficina", FREE);
		hasFolders(oficina, false);
		await file(["mini", "oficina"]);
		await mkdir(join(folder, "work"));
		await queued({ name: "Con carpeta", folder: join(folder, "work") as never });
		const forward = clock(test);
		// Far more looks than it has tries, each finding the folder missing again.
		for (let look = 0; look < 8; look++) {
			forward(121_000);
			await new Promise((resolve) => setTimeout(resolve, 400));
		}
		const [row] = await waiting();
		assert.deepEqual([row!.tries, row!.machine], [0, ""]);
		assert.match(row!.why, /^mini: 1 GB of RAM available/);
		// It holds up nobody there meanwhile.
		assert.equal((await open({ machine: "oficina" })).opened, "yes");
		says(mini, FREE);
		forward(AGAIN);
		await opens(2);
		const at = await asAgents(asker, async (use, ctx) => (await use.machines({ workspace: home }, ctx)).machines);
		assert.equal(at.find(({ name }) => name === "mini")!.sessions, 1);
	});

	it("that asks for more than there ever is, is told so at once; and one that might fit keeps no machine for long", async (test) => {
		const mini = await machine("mini", FREE);
		await file(["mini"]);
		const never = await ask({ name: "Imposible", ramGb: 15 });
		assert.equal(never.opened, "no");
		assert.match(never.discarded[0]!.why, /15 GB never fit there: it has 16 and keeps 1.5 free/);
		await queued({ name: "Grande", ramGb: 14 });
		const forward = clock(test);
		forward(31 * 60_000);
		await queued({ name: "Chica" });
		await eventually("it is kept", async () => /kept for one/.test((await waiting()).at(-1)!.why));
		says(mini, { ramGb: 12.1 });
		forward(11 * 60_000);
		await eventually("the small one goes by", async () => (await sessions()).length === 1);
		assert.deepEqual(await names(), ["Grande"]);
	});

	it(
		"that is small isn't held up by big ones that wait by turns, one after the other",
		{ timeout: 100_000 },
		async (test) => {
			await machine("mini", FREE);
			await file(["mini"]);
			const forward = clock(test);
			const go = async (minutes: number) => {
				for (let gone = 0; gone < minutes; gone += 2) {
					forward(2 * 60_000);
					await new Promise((resolve) => setTimeout(resolve, 450));
				}
			};
			for (let n = 0; n < 6; n++) {
				await queued({ name: `Grande${n}`, ramGb: 14 });
				await go(10);
			}
			await queued({ name: "Chica" });
			// At worst it comes as the machine starts being kept.
			await go(14);
			await eventually("it is open", async () => (await sessions()).length === 1);
			assert.equal((await names()).length, 6);
		},
	);

	it(
		"that nobody ever comes for ends after its few tries",
		{ timeout: 100_000 },
		async (test) => {
			const mini = await machine("mini", FREE);
			await file(["mini"]);
			await enqueueIdle(mini);
			const forward = clock(test);
			let most = 0;
			for (let look = 0; look < 40 && (await names()).includes("Olvidada"); look++) {
				forward(61_000);
				await new Promise((resolve) => setTimeout(resolve, 450));
				most = Math.max(most, ...(await waiting()).map(({ tries }) => tries));
			}
			assert.deepEqual(await names(), []);
			assert.ok(most <= 5, `${most} tries`);
		},
	);

	it("nobody comes for loses its turn, and the machine goes on taking others", async (test) => {
		const mini = await machine("mini", FREE);
		await file(["mini"]);
		await enqueueIdle(mini);
		await eventually("it has its machine", async () => (await waiting())[0]!.machine !== "");
		const forward = clock(test);
		forward(2 * 60_000 + 1);
		await eventually("it lost it", async () => (await waiting())[0]!.tries === 1);
		// No rest for the machine: it is given again at once, to the next one first.
		await eventually("the machine is well", async () => (await waiting())[0]!.machine !== "");
		assert.equal((await open()).opened, "yes");
	});

	it("is not cancelled once it has its machine: it is said that it is too late", async () => {
		const mini = await machine("mini", FULL);
		await file(["mini"]);
		const { id } = await queued({ name: "Uno" });
		await asServer(async (ctx) =>
			(await ctx.get(BalancerStore, {})).give({ id, machine: mini, reason: "it was free", ramGb: 0 }, ctx),
		);
		await assert.rejects(
			asAgents(asker, async (use, ctx) => use.cancelWaiting({ id }, ctx)),
			/too late: it has its machine and is being opened|it opened already/,
		);
		await opens(1);
		await assert.rejects(
			asAgents(asker, async (use, ctx) => use.cancelWaiting({ id }, ctx)),
			/it opened already/,
		);
	});

	it("ends after a day, and tells who asked", async (test) => {
		await machine("mini", FULL);
		await file(["mini"]);
		await queued({ name: "Uno" });
		const forward = clock(test);
		forward(25 * 3_600_000);
		await eventually("it is gone", async () => (await names()).length === 0);
		assert.deepEqual(await sessions(), []);
		await heard(1);
	});

	it("is moved and cancelled by a person, and by who asked alone among agents", async () => {
		await machine("mini", FULL);
		await file(["mini"]);
		for (const name of ["Uno", "Dos", "Tres"]) await queued({ name });
		await queued({ name: "Ya", priority: "high" });
		const idOfName = async (name: string) => (await waiting()).find((row) => row.name === name)!.id;
		assert.deepEqual(await names(), ["Ya", "Uno", "Dos", "Tres"]);
		await asOwner(async (edit, ctx) => {
			await edit.moveWaiting({ id: await idOfName("Tres"), to: "first" }, ctx);
			await edit.moveWaiting({ id: await idOfName("Uno"), to: "down" }, ctx);
		});
		assert.deepEqual(await names(), ["Tres", "Ya", "Dos", "Uno"]);
		const shown = await asOwner(async (edit) => edit.queue.value);
		assert.deepEqual(
			shown.map(({ name, place }) => [name, place]),
			[
				["Tres", 1],
				["Ya", 2],
				["Dos", 3],
				["Uno", 4],
			],
		);
		await asOwner(async (edit, ctx) => edit.cancelWaiting({ id: await idOfName("Ya") }, ctx));
		await asAgents(asker, async (use, ctx) => use.cancelWaiting({ id: await idOfName("Dos") }, ctx));
		assert.deepEqual(await names(), ["Tres", "Uno"]);
		const other = await asServer(async (ctx) => {
			const by = { kind: "person", person: owner.person } as const;
			const things = await ctx.get(Things, {});
			const made = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: home, name: "Other", input: {}, by },
				ctx,
			);
			return made.workspace as unknown as SessionId;
		});
		await assert.rejects(
			asAgents(other, async (use, ctx) => use.cancelWaiting({ id: await idOfName("Uno") }, ctx)),
			/waits no more/,
		);
	});
});

it("keeps a machine ten minutes of each hour in all, whoever they are for, and each machine by itself", () => {
	const keeping = new Keeping();
	const at = (minute: number, ids = ["mini"]) => keeping.take(ids, minute * 60_000);
	assert.deepEqual(
		[30, 35, 39, 40, 50, 89, 90, 99, 100].map((minute) => at(minute)),
		[...[true, true, true, false, false, false, true, true, false]],
	);
	assert.equal(at(100, ["oficina", "oficina by another way"]), true);
	assert.equal(at(111, ["oficina by another way"]), false);
});

it("after two hours one is as urgent as those asked to be", () => {
	const row = (name: string, urgent: boolean, rank: number, hours: number) =>
		({ name, urgent, rank, at: (epochNow() - hours * 3_600_000) as EpochMs }) as Kept;
	const all = [row("new", false, 4, 0), row("urgent", true, 3, 0), row("old", false, 1, 3), row("mid", false, 2, 1)];
	assert.deepEqual(
		inOrder(all).map(({ name }) => name),
		["old", "urgent", "mid", "new"],
	);
});

// With the Captains plugin beside it (its folder in CAPTAINS_DIR, else ../pi-captains; skipped without it): a
// captain's `start` goes where the balancer says, the captain itself taking no place.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	idOf,
	type KindName,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { testServer, within } from "@earendil-works/pi-roam/v1/testing";
import {
	allow,
	asServer,
	close,
	copyPlugin,
	eventually,
	finish,
	home,
	machine,
	open,
	owner,
	restart,
	says,
	sessionsOn,
	start,
	t,
	tell,
	writeDispatch,
} from "./world.ts";

// Read as the plugin is loaded: the queue looks as often as a test can wait.
process.env.RAM4_BALANCER_LOOK_MS = "150";
process.env.RAM4_COLLIES_LOST_MS = "1500";

const { CAPTAINS_DIR } = process.env;
const CAPTAINS = CAPTAINS_DIR ?? fileURLToPath(new URL("../../pi-captains/", import.meta.url));
const SKIP = existsSync(join(CAPTAINS, "contract.server.ts")) ? false : "no Captains plugin beside this one";

/** Its copy, below this repository so that both use one Pi Roam. */
const COPY = fileURLToPath(new URL("./captains-copy/", import.meta.url));

beforeEach(async () => {
	if (SKIP !== false) return;
	await rm(COPY, { recursive: true, force: true });
	await copyPlugin(CAPTAINS, COPY);
	// The balancer in the Pi's own folder, as an owner installs one: a tested plugin can't be turned off.
	await start([COPY], async ([balancer, ...plugins]) => {
		const server = await testServer({ plugins }, context);
		await cp(balancer!, join(server.userRoot, "pi-balancer"), { recursive: true });
		await server.apply(context);
		return server;
	});
});
afterEach(async () => {
	if (SKIP !== false) return;
	await close();
	await rm(COPY, { recursive: true, force: true });
});

type Started = {
	session?: SessionId;
	placed?: { machine: string };
	queued?: { id: string; place: number; why: string };
};
type Work = {
	startOrWait(asked: object, ctx: object): Promise<Started>;
	cancelWaiting(asked: { id: string }, ctx: object): Promise<null>;
	listCrew(
		asked: object,
		ctx: object,
	): Promise<{ session: SessionId; name: string; role: string | null; machine: string }[]>;
	waiting: { value: { id: string; name: string; place: number; why: string; issue: string | null }[] };
};

/** A captain in the test's place, and a way to call its logbook as its agents. */
async function captain(name: string) {
	// biome-ignore lint/suspicious/noExplicitAny: another plugin's contract, loaded from its folder.
	const { Captain, LogbookKind } = (await import(join(COPY, "contract.ts"))) as any;
	const { place, thing } = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const made = await makeWorkspace(things, Captain, { workspace: home, name, input: { mission: "" }, by }, ctx);
		const place: WorkspaceId = made.workspace;
		const list = await ctx.get(ThingsList, { workspace: place, kind: LogbookKind.name as KindName, from: "" });
		const { rows } = await until(list.list, (all) => all.rows.length > 0, within("the logbook", ctx));
		return { place, thing: idOf(LogbookKind, rows[0]!)! };
	});
	const session = await asServer(async (ctx) => {
		// biome-ignore lint/suspicious/noExplicitAny: as above.
		const held = (await ctx.get(LogbookKind.contract, { workspace: place, thing })) as any;
		// biome-ignore lint/suspicious/noExplicitAny: as above.
		const read = withTicks(held, "read" as never) as any;
		return (await until(read.captain, (id) => id !== null, within("the captain", ctx))) as SessionId;
	});
	let calls = 0;
	/** Calls the logbook as the captain's agents. */
	const work = <T>(fn: (work: Work, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		t.host.root(
			async (ctx) => {
				// biome-ignore lint/suspicious/noExplicitAny: as above.
				const held = (await ctx.get(LogbookKind.contract, { workspace: session, thing })) as any;
				return fn(withTicks(held, "work" as never) as unknown as Work, ctx);
			},
			context,
			{ principal: { kind: "worker", session } },
		);
	return {
		session,
		place,
		work,
		start: (asked: Record<string, unknown> = {}) =>
			t.host.root(
				async (ctx) => {
					// biome-ignore lint/suspicious/noExplicitAny: as above.
					const held = (await ctx.get(LogbookKind.contract, { workspace: session, thing })) as any;
					// biome-ignore lint/suspicious/noExplicitAny: as above.
					const work = withTicks(held, "work" as never) as any;
					const call = `${name} ${++calls}`;
					return (await work.start({ name: call, brief: "Work.", call, ...asked }, ctx)) as {
						session: SessionId;
						placed?: { machine: string; why: string; discarded: { machine: string; why: string }[] };
					};
				},
				context,
				{ principal: { kind: "worker", session } },
			),
	};
}

it("places a captain's crew over every captain, the captains taking no place", { skip: SKIP }, async () => {
	const one = await captain("One");
	const two = await captain("Two");
	// Not set up: as without it.
	assert.equal((await one.start()).placed, undefined);
	await finish();
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const both = await Promise.allSettled([one.start({ role: "worker" }), two.start({ role: "worker" })]);
	assert.deepEqual(both.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
	const refused = both.find((each) => each.status === "rejected")!;
	assert.match(String(refused.reason), /nothing was opened \(.*taller: full: 1 of 1 sessions/);
	const placed = both.flatMap((each) => (each.status === "fulfilled" ? [each.value] : []))[0]!;
	assert.equal(placed.placed!.machine, "taller");
	assert.match(placed.placed!.why, /the only one that can/);
	// Its turn ended, nobody released it: the place is free, and another agent's session takes it.
	await eventually("the crew session ended its turn", async () => (await sessionsOn("taller")) === 0);
	await assert.rejects(two.start({ machine: "This device" }), /not let in yet/);
	const other = await open();
	assert.equal(other.opened, "yes");
	// The captain working on that machine takes no place there.
	await allow(taller, { maxSessions: 2 });
	await tell(one.session);
	assert.ok((await sessionsOn("taller")) <= 1);
	// An architect goes where workers go, the machine full or not.
	await allow(taller, { maxSessions: 1 });
	assert.equal((await two.start({ role: "architect" })).placed!.machine, "taller");
	// rstack's file decides for them too, once it is there.
	await writeDispatch({ machines: { taller: { roles: ["verifier"] } } });
	await assert.rejects(one.start({ role: "worker" }), /taller: takes no worker/);
	// Turned off, it is as if it weren't there: a session starts where the captain's do.
	const { plugins } = (await t.host.registry(ServerRuntime, context)).value;
	const change = await plugins.change({ kind: "switch", request: { plugins: ["ram4.balancer"], on: false } }, context);
	assert.equal(change.kind, "delivered", JSON.stringify(change));
	assert.equal((await two.start({ role: "worker", repo: "acme/tienda" })).placed, undefined);
});

/** The messages a session got from Collies itself, once it answered them. */
const heardFrom = (session: SessionId, name: string) =>
	asServer(async (ctx) => {
		const read = await (await ctx.get(SessionControl, { session })).answer({ entries: 50 }, ctx);
		return read.answers.filter(({ author }) => author != null && "name" in author && author.name === name).length;
	});

it(
	"lets a flock session wait, opens it with its brief, role and issue, and tells the collie",
	{ skip: SKIP },
	async (test) => {
		const one = await captain("One");
		await finish();
		const mini = await machine("mini", { ramGb: 1 });
		await writeDispatch({ machines: { mini: { roles: ["worker"] } }, queue: { pauseSeconds: 0 } });
		const ask = (name: string, asked: object = {}) =>
			one.work((work, ctx) => work.startOrWait({ name, brief: "Work.", call: name, role: "worker", ...asked }, ctx));
		const { queued, session } = await ask("Build", { ramGb: 3 });
		assert.equal(session, undefined);
		assert.equal(queued!.place, 1);
		assert.match(queued!.why, /mini: 1 GB of RAM available, needs 4.5: 3 for it/);
		// The same call again is the same one.
		assert.equal((await ask("Build", { ramGb: 3 })).queued!.id, queued!.id);
		const second = (await ask("Second")).queued!;
		const third = (await ask("Third")).queued!;
		assert.deepEqual([second.place, third.place], [2, 3]);
		await one.work((work, ctx) => work.cancelWaiting({ id: second.id }, ctx));
		await assert.rejects(ask("Look", { role: "validation" }), /takes no validation/);
		const listed = () =>
			one.work(async (work, ctx) => {
				const all = await until(work.waiting as never, () => true, ctx as never);
				return (all as unknown as Work["waiting"]["value"]).map(({ name, place }) => [name, place]);
			});
		await eventually("its place moved", async () => JSON.stringify(await listed()) === '[["Build",1],["Third",2]]');
		await restart();
		assert.deepEqual(await listed(), [
			["Build", 1],
			["Third", 2],
		]);
		let now = epochNow() as number;
		test.mock.timers.enable({ apis: ["Date"], now });
		says(mini, { ramGb: 12 });
		now += 31_000;
		test.mock.timers.setTime(now);
		await eventually("both are open", async () => (await listed()).length === 0);
		const crew = await one.work((work, ctx) => work.listCrew({}, ctx));
		assert.deepEqual(crew.map(({ name, role, machine }) => [name, role, machine]).sort(), [
			["Build", "worker", "mini"],
			["Third", "worker", "mini"],
		]);
		// Two that come together it answers at once.
		await eventually("the collie heard of them", async () => (await heardFrom(one.session, "Collies")) >= 1);
		for (const { session } of crew)
			await eventually("it got its brief", async () => (await heardFrom(session, "One")) === 1);
	},
);

it(
	"tells a collie that cancels too late, and one whose balancer is turned off with a session waiting",
	{ skip: SKIP },
	async (test) => {
		const one = await captain("One");
		await finish();
		const mini = await machine("mini", { ramGb: 1 });
		await writeDispatch({ machines: { mini: { roles: ["worker"] } }, queue: { pauseSeconds: 0 } });
		const ask = (name: string) =>
			one.work((work, ctx) => work.startOrWait({ name, brief: "Work.", call: name, role: "worker" }, ctx));
		const listed = () =>
			one.work(async (work, ctx) => {
				const all = await until(work.waiting as never, () => true, ctx as never);
				return (all as unknown as Work["waiting"]["value"]).map(({ name }) => name);
			});
		const late = (await ask("Tarde")).queued!;
		let now = epochNow() as number;
		test.mock.timers.enable({ apis: ["Date"], now });
		const forward = (ms: number) => {
			now += ms;
			test.mock.timers.setTime(now);
		};
		says(mini, { ramGb: 12 });
		forward(31_000);
		await eventually("it is open", async () => (await listed()).length === 0);
		await assert.rejects(
			one.work((work, ctx) => work.cancelWaiting({ id: late.id }, ctx)),
			/too late: it is open already, as session/,
		);
		says(mini, { ramGb: 1 });
		forward(31_000);
		const crew = async () => (await one.work((work, ctx) => work.listCrew({}, ctx))).length;
		const before = await crew();
		await ask("Sola");
		const { plugins } = (await t.host.registry(ServerRuntime, context)).value;
		await plugins.change({ kind: "switch", request: { plugins: ["ram4.balancer"], on: false } }, context);
		forward(60_000);
		await eventually("it isn't left waiting", async () => (await listed()).length === 0);
		assert.equal(await crew(), before);
	},
);

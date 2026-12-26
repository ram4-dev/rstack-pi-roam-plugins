// A machine past its limits is told to Pi's owner, once; and any number of sessions at work are counted.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, epochNow, RequestInbox, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { takenNow } from "../taken.ts";
import {
	allow,
	asServer,
	close,
	eventually,
	home,
	machine,
	opened,
	owner,
	says,
	sessions,
	start,
	t,
	tell,
} from "./world.ts";

beforeEach(async () => {
	process.env.RAM4_BALANCER_LOOK_MS = "150";
	await start();
});
afterEach(async () => {
	await close();
	delete process.env.RAM4_BALANCER_LOOK_MS;
});

const inbox = () =>
	t.host.root(
		async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 20 }, ctx)).rows,
		context,
		{ principal: owner },
	);

it("tells the owner once which machine ran short and who fills it, and again only after it was well", async (test) => {
	const mini = await machine("mini");
	await allow(mini);
	const { session, folder } = await opened({ name: "Compila" });
	await tell(session);
	await eventually("it is at work", async () =>
		(await sessions()).some(({ presence }) => presence.kind === "present" && presence.attention === "working"),
	);
	let now = epochNow() as number;
	test.mock.timers.enable({ apis: ["Date"], now });
	const forward = (ms: number) => {
		now += ms;
		test.mock.timers.setTime(now);
	};
	const looks = () => new Promise((resolve) => setTimeout(resolve, 700));
	const heavy = `run\t9\t60\t5120\t5120\t5000\td\tcargo build\t${folder}`;
	says(mini, { ramGb: 1, heavy, programs: "2097152\tnode\t/somewhere/else\n" });
	forward(61_000);
	await looks();
	assert.equal((await inbox()).length, 0, "a moment's peak is told to nobody");
	forward(61_000);
	await eventually("it is told", async () => (await inbox()).length === 1);
	const { input } = (await inbox())[0] as unknown as { input: { who: unknown[]; name: string; why: string } };
	assert.equal(input.name, "mini");
	assert.match(input.why, /^1 GB of RAM available, under the 1.5/);
	assert.deepEqual(input.who, [
		{ what: "cargo build", ramGb: 4.9, session, of: "Compila" },
		{ what: "node", ramGb: 2, session: null, of: "" },
	]);
	for (let minute = 0; minute < 5; minute++) {
		forward(61_000);
		await looks();
	}
	assert.equal((await inbox()).length, 1, "not every minute");
	says(mini, { ramGb: 12 });
	for (let minute = 0; minute < 13; minute++) {
		forward(61_000);
		await looks();
	}
	forward(61_000);
	await looks();
	says(mini, { ramGb: 1 });
	for (let minute = 0; minute < 3; minute++) {
		forward(61_000);
		await looks();
	}
	await eventually("another time", async () => (await inbox()).length === 2);
});

it("counts more sessions at work than a list's first page", { timeout: 60_000 }, async () => {
	const many = 60;
	await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		for (let n = 0; n < many; n++) {
			const asked = { workspace: home, name: `S${n}`, input: {}, by };
			const { workspace } = await makeWorkspace(things, SessionWorkspace, asked, ctx);
			await setRowFacts(things, SessionWorkspace, { row: sessionOf(workspace), attention: "working" }, ctx);
		}
	});
	const taken = await asServer((ctx) => takenNow(ctx));
	assert.equal(
		[...taken.values()].reduce((sum, { sessions }) => sum + sessions, 0),
		many,
	);
});

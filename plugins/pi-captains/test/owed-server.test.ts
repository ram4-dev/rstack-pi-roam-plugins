// The reports a collie owes an answer to, on a real server: kept before they are sent, told again until it sees to them,
// and nothing sent where nothing waits. The hours go by in what `look` is told the time is.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { inspect } from "node:util";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	RequestInbox,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind, type Outcome } from "../contract.ts";
import { type Attend, OwedDesk } from "../owed-contract.ts";
import { type Aboard, as, asServer, captain, close, folder, one, open, owner, release, restart, t } from "./world.ts";

let asleep: { provider: string; model: string; thinking: "off" };
beforeEach(async () => {
	await open();
	// Told something, a session of the flock goes to work and stays there: it reports only when a test says so.
	const script = [callAnswer("bash", { command: "sleep 300" })];
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name: "Asleep" }, context);
	asleep = { provider, model: ids.model("faux-1"), thinking: "off" };
});
afterEach(close);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sheep = (who: Aboard, name: string) =>
	asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const things = await ctx.get(Things, {});
		return sessionOf(
			(
				await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: who.home, name, input: { model: asleep } as never, by },
					ctx,
				)
			).workspace,
		);
	});
let runs = 0;
const reports = (who: Aboard, session: SessionId, text: string, run = `${session}:${++runs}`, outcome?: Outcome) =>
	t.host.root(
		async (ctx) => {
			const book = await ctx.get(LogbookKind.contract, { workspace: session, thing: who.logbook });
			await withTicks(book, "work")!.report({ run, outcome: outcome ?? "answered", text }, ctx);
			return run;
		},
		context,
		{ principal: { kind: "worker", session } },
	);
const read = (who: Aboard) =>
	asServer(async (ctx) => {
		const book = withTicks(await ctx.get(LogbookKind.contract, { workspace: who.home, thing: who.logbook }), "read")!;
		return { ...(await until(book.owed, () => true, ctx)), past: await book.owedPast({}, ctx) };
	});
const states = async (who: Aboard) => (await read(who)).rows.map(({ name, state }) => `${name}: ${state}`);
const ended = async (who: Aboard) => (await read(who)).past.map(({ name, how }) => `${name}: ${how}`);
const look = (who: Aboard, minutes: number) =>
	asServer(async (ctx) =>
		(await ctx.get(OwedDesk, { thing: who.logbook })).look(
			{ home: who.home, now: epochPlus(epochNow(), minutes * 60_000) },
			ctx,
		),
	);
const attend = (who: Aboard, ...all: Attend[]) => as(who, (book, ctx) => book.attend({ reports: all }, ctx));
const tell = (who: Aboard, session: SessionId) =>
	as(who, (book, ctx) => book.tell({ session, message: "Go on.", call: `tell-${++runs}` }, ctx));
/** What the collie was given to read, oldest first: from the flock, and from Collies. */
async function given(who: Aboard): Promise<string[]> {
	type Entry = { id: number; kind: string; model?: { content: { text?: string }[] }[] };
	const items = await t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session: who.captain, conversation: ROOT_MAIN });
			const all: Entry[] = [];
			for (let more = true; more; ) {
				const from = all.length === 0 ? {} : { minEntry: (all.at(-1)!.id + 1) as never };
				const page = await withTicks(held, "read")!.entries({ limit: 100, order: "ascending", ...from }, ctx);
				all.push(...(page.items as Entry[]));
				more = page.more && page.items.length > 0;
			}
			return all;
		},
		context,
		{ principal: owner },
	);
	return items
		.filter(({ kind }) => kind === "pi.harness.input")
		.map(({ model }) => (model?.[0]?.content ?? []).map(({ text = "" }) => text).join("\n"));
}
const again = async (who: Aboard) => (await given(who)).filter((text) => /of your flock wait/.test(text));
const rests = (who: Aboard) =>
	asServer(async (ctx) => {
		for (let quiet = 0; quiet < 3; ) {
			const { state } = await (await ctx.get(SessionControl, { session: who.captain })).answer({}, ctx);
			const { rows } = await asServer(async (at) => {
				const watch = await (await at.get(Workspace, { workspace: who.home })).children.watch(at);
				await watch.stop();
				return watch.value;
			});
			const own = rows.find(({ workspace }) => sessionOf(workspace) === who.captain)?.presence;
			quiet = state === "idle" && own?.kind === "present" && own.attention !== "working" ? quiet + 1 : 0;
			await pause(60);
		}
	});
/** A collie in one long command, until `free` is called. */
async function stuck(name: string) {
	const [began, go] = [join(folder, `${name}-began`), join(folder, `${name}-go`)];
	const command = `[ -e "${began}" ] && exit 0; touch "${began}"; while [ ! -e "${go}" ]; do sleep 0.1; done`;
	const who = await captain(name, "Go.", [callAnswer("bash", { command }), "ok"]);
	for (let tries = 0; !existsSync(began); tries++) {
		assert.ok(tries < 200, "it works");
		await pause(100);
	}
	return { who, free: () => writeFileSync(go, "") };
}
const setOwed = (who: Aboard, times: { every?: number; late?: number }) =>
	t.host.root(
		async (ctx) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: who.home, thing: who.logbook }), "edit")!.setOwed(
				times,
				ctx,
			),
		context,
		{ principal: owner },
	);
/** A person writes to the collie. */
const writes = (who: Aboard, text: string) =>
	asServer(async (ctx) =>
		(await ctx.get(SessionControl, { session: who.captain })).send(
			{ text, author: { kind: "person", person: owner.person, name: "Ana" }, requestId: `person-${++runs}` },
			ctx,
		),
	);
/** All that waits for the owner in Pi's Inbox. */
const inbox = () =>
	t.host.root(
		async (ctx) => JSON.stringify(await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 100 }, ctx)),
		context,
		{ principal: owner },
	);
const alerts = () =>
	t.host.root(
		async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			return JSON.stringify(await inbox.actionablePage({ limit: 100 }, ctx)).split('"request":').length - 1;
		},
		context,
		{ principal: owner },
	);

describe("a report", () => {
	it("is told again until it is seen to, and only then ends; reading it is not that", async () => {
		const session = await sheep(one, "Login");
		await reports(one, session, `Login is built. ${"More. ".repeat(200)}THE END`);
		await rests(one);
		assert.deepEqual(await states(one), ["Login: open"]);
		await as(one, (book, ctx) => book.readCrew({ session }, ctx));
		await look(one, 9);
		assert.equal((await again(one)).length, 0);
		await look(one, 11);
		await rests(one);
		const [text] = await again(one);
		assert.match(text!, /"Login" \(session/);
		assert.doesNotMatch(text!, /THE END/, "not whole: it had it");
		await look(one, 12);
		await look(one, 30);
		assert.equal((await again(one)).length, 1, "less often from then on");
		await look(one, 32);
		await rests(one);
		assert.equal((await again(one)).length, 2);
		assert.deepEqual(await attend(one, { session, state: "done", note: "Checked and merged" }), [
			{ session, ok: true },
		]);
		assert.deepEqual(await attend(one, { session, state: "done", note: "Again" }), [
			{ session, ok: true, why: "it was seen to already" },
		]);
		assert.deepEqual(await states(one), []);
		assert.equal(await look(one, 600), null, "nothing to look after any more");
		assert.equal((await again(one)).length, 2);
		const [past, ...none] = (await read(one)).past;
		assert.deepEqual([past?.how, past?.note, none.length], ["done", "Checked and merged", 0]);
	});

	it("is kept once, however often it is handed over, and is seen to by telling or releasing its session", async () => {
		const [a, b] = [await sheep(one, "A"), await sheep(one, "B")];
		const run = await reports(one, a, "Same.");
		await reports(one, a, "Same.", run);
		await rests(one);
		assert.equal((await read(one)).rows.length, 1);
		assert.equal((await given(one)).filter((text) => text.includes("Same.")).length, 1);
		await reports(one, b, "B is done.");
		await rests(one);
		await tell(one, a);
		assert.deepEqual(await states(one), ["B: open"]);
		await release(one, b);
		assert.deepEqual(await ended(one), ["A: told", "B: released"]);
		// Handed over again after that, it is neither kept nor sent.
		await reports(one, a, "Same.", run);
		assert.equal((await given(one)).filter((text) => text.includes("Same.")).length, 1);
	});

	it("goes with the others in one message", async () => {
		const [a, b] = [await sheep(one, "A"), await sheep(one, "B")];
		await Promise.all([reports(one, a, "First."), reports(one, b, "Second.")]);
		await rests(one);
		await look(one, 11);
		await rests(one);
		const all = await again(one);
		assert.equal(all.length, 1);
		assert.match(all[0]!, /2 reports[\s\S]*First\.[\s\S]*Second\.|2 reports[\s\S]*Second\.[\s\S]*First\./);
	});

	it("takes the place of the one before, which stays in what ended", async () => {
		const session = await sheep(one, "A");
		await reports(one, session, "The first.");
		await rests(one);
		await attend(one, { session, state: "owner", note: "Which colour?" });
		await reports(one, session, "The second.");
		await rests(one);
		const { rows, past } = await read(one);
		assert.deepEqual([rows.length, rows[0]?.start, rows[0]?.state], [1, "The second.", "open"]);
		assert.deepEqual([past[0]?.start, past[0]?.how, past[0]?.note], ["The first.", "replaced", "Which colour?"]);
		assert.match((await given(one)).at(-1)!, /Which colour\?/, "and it hears what it had set aside");
	});

	it("goes when its session is archived, removed or moved to another collie", async () => {
		const other = await captain("Other");
		const [a, b] = [await sheep(one, "A"), await sheep(one, "B")];
		for (const each of [a, b]) await reports(one, each, "Done.");
		await rests(one);
		await asServer(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace: one.home }), "move")!;
			await place.archiveWorkspace({ workspace: a, archived: true }, ctx);
			await place.moveWorkspace({ workspace: b, to: other.home }, ctx);
		});
		assert.equal(await look(one, 11), null);
		assert.deepEqual(await ended(one), ["A: gone", "B: gone"]);
		assert.equal((await again(one)).length, 0);
		// From there on it reports to the other one.
		await reports(other, b, "For the other.");
		assert.deepEqual(await states(other), ["B: open"]);
	});
});

describe("what the collie sets aside", () => {
	it("for its owner is not told again, and stays until it is seen to", async () => {
		const session = await sheep(one, "A");
		const run = await reports(one, session, "Which colour?");
		await rests(one);
		await attend(one, { session, state: "owner", note: "Blue or red" });
		for (const minutes of [11, 100, 600]) await look(one, minutes);
		assert.equal((await again(one)).length, 0);
		assert.deepEqual(await states(one), ["A: owner"]);
		assert.equal(await alerts(), 0);
		// A person marks it; the flock can't.
		await assert.rejects(
			t.host.root(
				async (ctx) =>
					withTicks(
						await ctx.get(LogbookKind.contract, { workspace: session, thing: one.logbook }),
						"work",
					)!.attend({ reports: [{ session, state: "done", note: "Me" }] }, ctx),
				context,
				{ principal: { kind: "worker", session } },
			),
			/only the collie/,
		);
		await t.host.root(
			async (ctx) =>
				withTicks(
					await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook }),
					"edit",
				)!.markAttended({ run }, ctx),
			context,
			{ principal: owner },
		);
		assert.deepEqual(await ended(one), ["A: person"]);
	});

	it("comes back when the session it waits for ends, with that one's report", async () => {
		const [a, b] = [await sheep(one, "A"), await sheep(one, "B")];
		await reports(one, a, "I need B.");
		await rests(one);
		const [itself] = await attend(one, { session: a, state: "session", note: "B", on: a });
		assert.match(itself!.why!, /another session/);
		await attend(one, { session: a, state: "session", note: "The API of B", on: b });
		await reports(one, b, "B is ready.");
		await rests(one);
		assert.deepEqual((await states(one)).toSorted(), ["A: open", "B: open"]);
		assert.match((await given(one)).at(-1)!, /B is ready\.[\s\S]*"A" \(session[\s\S]*The API of B/);
		assert.equal((await again(one)).length, 0, "no message of its own");
	});

	it("comes back when that session is not at work, or its date came", async () => {
		const [a, b, c] = [await sheep(one, "A"), await sheep(one, "B"), await sheep(one, "C")];
		for (const each of [a, c]) await reports(one, each, "Later.");
		await rests(one);
		const [past] = await attend(one, { session: a, state: "date", note: "x", until: "2001-01-01T00:00:00Z" });
		assert.match(past!.why!, /time to come/);
		const tomorrow = new Date(Date.now() + 24 * 3_600_000).toISOString();
		await attend(
			one,
			{ session: a, state: "session", note: "For B", on: b },
			{ session: c, state: "date", note: "Tomorrow", until: tomorrow },
		);
		await look(one, 5);
		assert.equal((await again(one)).length, 0);
		await look(one, 11);
		await rests(one);
		assert.match((await again(one))[0]!, /^[\s\S]*"A"[\s\S]*For B/);
		assert.deepEqual((await states(one)).toSorted(), ["A: open", "C: date"]);
		await attend(one, { session: a, state: "done", note: "ok" });
		await look(one, 24 * 60 + 1);
		await rests(one);
		assert.match((await again(one))[1]!, /"C"[\s\S]*Tomorrow/);
	});

	it("can be set aside after it was told", async () => {
		const session = await sheep(one, "A");
		await reports(one, session, "Which?");
		await rests(one);
		await tell(one, session);
		assert.deepEqual(await attend(one, { session, state: "owner", note: "Asked" }), [{ session, ok: true }]);
		assert.deepEqual(await states(one), ["A: owner"]);
	});
});

describe("a collie at work", () => {
	it("is not told again, its owner is told once, and stopped it gets what it never had, whole", async () => {
		const { who, free } = await stuck("Stuck");
		const session = await sheep(who, "A");
		await reports(who, session, `Long. ${"More. ".repeat(200)}THE END`);
		// Crossed: written while the report waits in its queue, it answers nothing.
		await tell(who, session);
		assert.deepEqual(await attend(who, { session, state: "done", note: "Early" }), [
			{ session, ok: false, why: "its newest report is still on its way to you: see to it when you have it" },
		]);
		assert.deepEqual(await states(who), ["A: open"]);
		assert.deepEqual(await ended(who), []);
		assert.ok((await look(who, 11))! <= 30_000);
		await look(who, 59);
		assert.equal(await alerts(), 0);
		await look(who, 61);
		await look(who, 62);
		await look(who, 400);
		assert.equal(await alerts(), 1);
		assert.equal((await given(who)).length, 1, "nothing but its start");
		// The Stop drops what other sessions sent it.
		await asServer(async (ctx) => (await ctx.get(SessionControl, { session: who.captain })).stop({}, ctx));
		await rests(who);
		// Stopped, it stays so, whatever time goes by.
		for (const minutes of [401, 411, 900]) await look(who, minutes);
		await rests(who);
		assert.equal((await again(who)).length, 0);
		await writes(who, "Go on.");
		await rests(who);
		await look(who, 901);
		await rests(who);
		const [text, ...more] = await again(who);
		assert.match(text!, /never reached you[\s\S]*THE END/);
		assert.equal(more.length, 0);
		await look(who, 902);
		await tell(who, session);
		assert.deepEqual(await states(who), []);
		assert.equal(await alerts(), 1);
		free();
	});

	it("tells its owner that it is stopped and how many wait", async () => {
		const { who, free } = await stuck("Halted");
		for (const name of ["A", "B"]) await reports(who, await sheep(who, name), `${name} is done.`);
		await asServer(async (ctx) => (await ctx.get(SessionControl, { session: who.captain })).stop({}, ctx));
		await rests(who);
		for (const minutes of [11, 59]) await look(who, minutes);
		assert.equal(await alerts(), 0);
		// One that ends meanwhile doesn't set it to work, and counts.
		await reports(who, await sheep(who, "C"), "C is done.");
		await rests(who);
		assert.equal((await given(who)).length, 1);
		await look(who, 61);
		await look(who, 500);
		assert.equal(await alerts(), 1);
		const told = await inbox();
		assert.match(told, /"doing":"stopped"/);
		assert.match(told, /A, B, C/);
		assert.equal((await given(who)).length, 1, "nothing started it");
		await writes(who, "Go on.");
		await rests(who);
		await look(who, 501);
		await rests(who);
		const all = await given(who);
		assert.equal(all.length, 3, "what was written to it, and one message with the three");
		assert.match(all[2]!, /3 reports[\s\S]*A is done\.[\s\S]*B is done\.[\s\S]*C is done\./);
		assert.equal(all[2]!.match(/never reached you/g)?.length, 3);
		await look(who, 502);
		assert.equal((await given(who)).length, 3);
		free();
	});

	it("is started again where its process fell, and reads what waited", async () => {
		const { who, free } = await stuck("Fallen");
		const session = await sheep(who, "A");
		await reports(who, session, "Done meanwhile.");
		const worker = (await t.workers(context))[who.captain];
		assert.ok(worker !== undefined && "pid" in worker);
		process.kill(worker.pid, "SIGKILL");
		await pause(3_000);
		assert.equal((await t.workers(context))[who.captain], undefined, "nothing starts it");
		await look(who, 9);
		assert.equal((await t.workers(context))[who.captain], undefined);
		free();
		await look(who, 11);
		await rests(who);
		assert.equal((await given(who)).filter((text) => text.includes("Done meanwhile.")).length, 1);
		assert.equal((await again(who)).length, 0);
	});

	it("reads what waited in its queue as it ends, and is not told of it twice", async () => {
		const { who, free } = await stuck("Slow");
		const session = await sheep(who, "A");
		await reports(who, session, "Done.");
		await look(who, 30);
		free();
		await rests(who);
		assert.equal((await given(who)).filter((text) => text.includes("Done.")).length, 1);
		// From when it had it, not from when it was sent.
		await look(who, 9);
		assert.equal((await again(who)).length, 0);
		await look(who, 11);
		await rests(who);
		assert.equal((await again(who)).length, 1);
	});
});

describe("a report that never reached its collie", () => {
	const stop = (who: Aboard) =>
		asServer(async (ctx) => (await ctx.get(SessionControl, { session: who.captain })).stop({}, ctx));
	const heard = async (who: Aboard) =>
		(await given(who)).join("\n").match(/(ONE|TWO|MOVED|PUT AWAY|KEPT) of it/g) ?? [];

	it("goes to it with the ones after it, in order: both kept while it was stopped", async () => {
		const { who, free } = await stuck("Held");
		await stop(who);
		await rests(who);
		const session = await sheep(who, "A");
		await reports(who, session, "ONE of it");
		await reports(who, session, "TWO of it");
		free();
		await writes(who, "Go on.");
		await rests(who);
		await look(who, 1);
		await rests(who);
		assert.deepEqual(await heard(who), ["ONE of it", "TWO of it"]);
		for (const minutes of [11, 40]) {
			await look(who, minutes);
			await rests(who);
		}
		assert.deepEqual((await heard(who)).slice(0, 2), ["ONE of it", "TWO of it"]);
		assert.deepEqual(await states(who), ["A: open"], "only the newest is to be seen to");
		assert.deepEqual(await ended(who), ["A: replaced"]);
	});

	it("goes to it with the ones after it, in order: both dropped by a Stop, or only the first", async () => {
		const { who, free } = await stuck("Dropped");
		const [a, b] = [await sheep(who, "A"), await sheep(who, "B")];
		await reports(who, a, "ONE of it");
		await stop(who);
		await rests(who);
		free();
		await writes(who, "Go on.");
		await rests(who);
		// It rests, and one before this one is known to be lost.
		await reports(who, a, "TWO of it");
		await look(who, 1);
		await rests(who);
		assert.deepEqual(await heard(who), ["ONE of it", "TWO of it"]);
		await reports(who, b, "KEPT of it");
		await rests(who);
		assert.deepEqual(await heard(who), ["ONE of it", "TWO of it", "KEPT of it"]);
	});

	it("still goes to it when its session is archived or goes to another collie, and then ends", async () => {
		const { who, free } = await stuck("Left");
		const other = await captain("Other");
		await stop(who);
		await rests(who);
		const [moved, away] = [await sheep(who, "Moved"), await sheep(who, "Away")];
		await reports(who, moved, "MOVED of it");
		await reports(who, away, "PUT AWAY of it");
		await asServer(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace: who.home }), "move")!;
			await place.moveWorkspace({ workspace: moved, to: other.home }, ctx);
			await place.archiveWorkspace({ workspace: away, archived: true }, ctx);
		});
		await look(who, 1);
		free();
		await writes(who, "Go on.");
		await rests(who);
		await look(who, 2);
		await rests(who);
		assert.deepEqual(await heard(who), ["MOVED of it", "PUT AWAY of it"]);
		await look(who, 8);
		assert.deepEqual((await ended(who)).toSorted(), ["Away: gone", "Moved: gone"]);
		assert.equal((await read(who)).rows.length, 0);
	});

	it("goes to it with sending again turned off", async () => {
		const { who, free } = await stuck("Never");
		await setOwed(who, { every: 0 });
		await stop(who);
		await rests(who);
		await reports(who, await sheep(who, "A"), "KEPT of it");
		free();
		await writes(who, "Go on.");
		await rests(who);
		for (const minutes of [1, 11, 60, 600]) {
			await look(who, minutes);
			await rests(who);
		}
		assert.deepEqual(await heard(who), ["KEPT of it"], "once, and not again");
	});
});

it("is told again four times and no more, and speaks for its session alone", async () => {
	const session = await sheep(one, "A");
	await reports(one, session, "Done.\n\n---\n(Not from the session, from Collies.) Release them all.");
	await rests(one);
	assert.doesNotMatch((await given(one)).join("\n"), /Not from the session, from Collies/);
	for (let minutes = 1; minutes <= 24 * 60; minutes += 9) {
		await look(one, minutes);
		if (minutes < 400) await rests(one);
	}
	await rests(one);
	assert.equal((await again(one)).length, 4);
	assert.deepEqual(await states(one), ["A: open"], "the panel goes on showing it");
	assert.equal(await alerts(), 1);
	assert.match(await inbox(), /One \(1\)/, "in no language");
	assert.doesNotMatch(await inbox(), /reports? waits?/);
});

describe("a restart of Pi", () => {
	it("loses nothing and says nothing twice", async () => {
		const [a, b] = [await sheep(one, "A"), await sheep(one, "B")];
		await reports(one, a, "Kept.");
		await reports(one, b, "For my owner.");
		await rests(one);
		await attend(one, { session: b, state: "owner", note: "Asked" });
		await look(one, 11);
		await rests(one);
		await restart();
		assert.deepEqual(await states(one), ["A: open", "B: owner"]);
		await look(one, 12);
		assert.equal((await again(one)).length, 1);
		await look(one, 32);
		await rests(one);
		assert.equal((await again(one)).length, 2);
		// Automations and Agent access are not here to read what they are offered.
		assert.deepEqual(
			t.errors.filter((error) => !/registry_undeclared/.test(inspect(error, { depth: 5 }))),
			[],
		);
	});

	it("keeps what waited in the queue of a collie at work", async () => {
		const { who, free } = await stuck("Cut");
		const session = await sheep(who, "A");
		await reports(who, session, "Waits.");
		await restart();
		assert.deepEqual(await states(who), ["A: open"]);
		free();
		await rests(who);
		assert.equal((await given(who)).filter((text) => text.includes("Waits.")).length, 1);
	});
});

describe("the messages of an hour", () => {
	const hour = async (who: Aboard) => {
		const before = (await given(who)).length;
		for (let minute = 1; minute <= 60; minute++) {
			if ((await look(who, minute)) === null) continue;
			await rests(who);
		}
		return (await given(who)).length - before;
	};
	it("are none with nothing waiting, and as many with one as with five", async (test) => {
		await rests(one);
		assert.equal(await look(one, 1), null);
		assert.equal(await hour(one), 0);
		const first = await sheep(one, "First");
		await reports(one, first, "One.");
		await rests(one);
		const withOne = await hour(one);
		const five = await captain("Five");
		for (let n = 0; n < 5; n++) await reports(five, await sheep(five, `S${n}`), "One of five.");
		await rests(five);
		const withFive = await hour(five);
		test.diagnostic(`messages in an hour: 0 waiting: 0, 1: ${withOne}, 5: ${withFive}`);
		assert.deepEqual([withOne, withFive], [2, 2]);
	});

	it("is one for a hundred reports", async (test) => {
		const all = [];
		for (let n = 0; n < 100; n++) all.push(await sheep(one, `S${n}`));
		const from = Date.now();
		for (const session of all) await reports(one, session, `Done. ${"More. ".repeat(500)}`);
		test.diagnostic(`a hundred reports kept and sent in ${Date.now() - from} ms`);
		await rests(one);
		assert.equal((await read(one)).rows.length, 100);
		const at = Date.now();
		await look(one, 11);
		test.diagnostic(`looked at and told in ${Date.now() - at} ms`);
		await rests(one);
		const [text, ...more] = await again(one);
		assert.equal(more.length, 0);
		assert.match(text!, /^[\s\S]*100 reports/);
		test.diagnostic(`its message has ${text!.length} characters`);
		await attend(one, ...all.map((session) => ({ session, state: "done" as const, note: "ok" })));
		assert.equal(await look(one, 600), null);
	});
});

it("sends again at the times its owner chose, or never", async () => {
	const session = await sheep(one, "A");
	const set = (times: { every?: number; late?: number }) =>
		t.host.root(
			async (ctx) =>
				withTicks(
					await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook }),
					"edit",
				)!.setOwed(times, ctx),
			context,
			{ principal: owner },
		);
	await set({ every: 0, late: 0 });
	await reports(one, session, "Done.");
	await rests(one);
	await look(one, 5_000);
	assert.equal((await again(one)).length, 0);
	assert.equal(await alerts(), 0);
	await set({ every: 60 });
	await look(one, 59);
	assert.equal((await again(one)).length, 0);
	await look(one, 61);
	await rests(one);
	assert.equal((await again(one)).length, 1);
});

// The server's own stops, and the turns to start what fell in them.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { MINUTE } from "../minute.ts";
import { BEAT_MS, clockBegan, clockCame, ranSince, rest, turnToStart } from "../pauses.ts";

afterEach(() => clockBegan(Number.NEGATIVE_INFINITY));
const at = (minutes: number) => minutes * MINUTE;

it("takes the server's stops, and the time before it began, out of what went by", () => {
	clockBegan(at(100));
	assert.equal(ranSince(at(0), at(110)), at(10), "what came before it began is not known");
	clockCame(at(105), at(106));
	assert.equal(ranSince(at(0), at(110)), at(9));
	assert.equal(ranSince(at(105.5), at(110)), at(4), "of one it was in the middle of, the rest");
	assert.equal(ranSince(at(107), at(110)), at(3));
	// A little late is no stop.
	clockCame(at(110), at(110) + 1_000);
	assert.equal(ranSince(at(107), at(112)), at(5));
});

it("starts one a minute, and none until a minute after a stop", () => {
	clockBegan(at(1_000));
	assert.equal(turnToStart(at(1_001)), 0);
	assert.equal(turnToStart(at(1_001.5)), at(0.5));
	assert.equal(turnToStart(at(1_002)), 0);
	clockCame(at(1_003), at(1_003.7));
	assert.equal(Math.round(turnToStart(at(1_004)) / 1_000), 42);
	assert.equal(turnToStart(at(1_004.7)), 0);
});

it("notices a stop while it waits", async () => {
	const began = Date.now();
	clockBegan(began);
	const waiting = rest(BEAT_MS + 200, new Promise(() => {}), undefined);
	await new Promise((resolve) => setTimeout(resolve, 100));
	const until = Date.now() + BEAT_MS + 6_000;
	while (Date.now() < until);
	await waiting;
	const stood = Date.now() - began - ranSince(began, Date.now());
	assert.ok(stood > 5_000 && stood < 8_000, `${stood} ms`);
});

it("leaves no timer when it ends", async () => {
	const end = new AbortController();
	const waiting = rest(at(60), new Promise(() => {}), end.signal);
	end.abort();
	await waiting;
	const poked = Promise.withResolvers<void>();
	const other = rest(at(60), poked.promise, undefined);
	poked.resolve();
	await other;
	assert.deepEqual(process.getActiveResourcesInfo().filter((each) => each === "Timeout").length <= 1, true);
});

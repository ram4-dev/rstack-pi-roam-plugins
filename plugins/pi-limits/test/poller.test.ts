import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { LimitWindow } from "../contract.ts";
import { type Ask, Poller } from "../poller.ts";
import { NoLimits } from "../read.ts";

const MINUTE = 60_000;
const WINDOWS: LimitWindow[] = [{ minutes: 300, scope: "", percent: 10, resetsAt: 0 }];
let poller: Poller<LimitWindow[]>;
let said: string[];

beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000_000 });
	said = [];
	poller = new Poller((line) => said.push(line));
});
afterEach(() => {
	poller.close();
	mock.timers.reset();
});

/** Lets `ms` go by, a second at a time, with what each second starts. */
async function pass(ms: number) {
	for (let gone = 0; gone < ms; gone += 1000) {
		mock.timers.tick(1000);
		for (let i = 0; i < 6; i++) await Promise.resolve();
	}
}
function ask(key: string, answer: () => LimitWindow[], times: number[] = []): Ask<LimitWindow[]> & { times: number[] } {
	const read = async () => {
		times.push(Date.now());
		return answer();
	};
	const soonerMs = ([first]: LimitWindow[]) => {
		const ms = first!.resetsAt + MINUTE - Date.now();
		return ms > MINUTE ? ms : Number.POSITIVE_INFINITY;
	};
	return { key, everyMs: 10 * MINUTE, read, soonerMs, times };
}

it("asks one at a time with a pause, then waits its turn, and stops when nobody looks", async () => {
	const [a, b] = [ask("a", () => WINDOWS), ask("b", () => WINDOWS)];
	const holder = {};
	poller.want(holder, [a, b]);
	poller.want({}, [a]);
	await pass(10_000);
	assert.equal(a.times.length, 1, "two who look are one question");
	assert.ok(b.times[0]! - a.times[0]! >= 3000);
	await pass(11 * MINUTE);
	assert.deepEqual([a.times.length, b.times.length], [2, 2]);
	poller.want(holder, []);
	await pass(30 * MINUTE);
	assert.equal(b.times.length, 2);
	assert.ok(a.times.length > 3);
});

it("a failure keeps what it last said, and is asked less and less", async () => {
	let fails = false;
	const one = ask("a", () => {
		if (fails) throw new NoLimits("refused");
		return WINDOWS;
	});
	poller.want({}, [one]);
	await pass(2000);
	const { at } = poller.known("a")!;
	fails = true;
	await pass(75 * MINUTE);
	assert.deepEqual(poller.known("a"), { state: "failed", why: "refused", at, value: WINDOWS });
	const gaps = one.times.slice(1).map((time, i) => Math.round((time - one.times[i]!) / MINUTE));
	assert.deepEqual(gaps, [10, 10, 20], "10, then twice each time");
	assert.deepEqual(said, ["a ok", "a refused"], "said once, with nothing of the answer");
});

it("one that says to wait is left alone, also by hand", async () => {
	const one = ask("a", () => {
		throw new NoLimits("tooMany", 90 * MINUTE);
	});
	poller.want({}, [one]);
	await pass(5 * MINUTE);
	poller.refresh(["a"]);
	await pass(80 * MINUTE);
	assert.equal(one.times.length, 1);
	await pass(10 * MINUTE);
	assert.equal(one.times.length, 2);
});

it("by hand: at once, but not twice in a minute; and again just after a window is renewed", async () => {
	const renewed = () => [{ ...WINDOWS[0]!, resetsAt: 1_000_000_000 + 4 * MINUTE }];
	const one = ask("a", renewed);
	poller.want({}, [one]);
	await pass(20_000);
	poller.refresh(["a"]);
	await pass(10_000);
	assert.equal(one.times.length, 1);
	await pass(MINUTE);
	poller.refresh(["a"]);
	await pass(2000);
	assert.equal(one.times.length, 2);
	await pass(4 * MINUTE);
	assert.equal(one.times.length, 3);
	assert.equal(Math.round((one.times[2]! - 1_000_000_000) / MINUTE), 5);
});

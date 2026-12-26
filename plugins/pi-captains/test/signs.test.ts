// What counts as no sign of a session, from what Pi says, and in what words its collie hears of it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { fellText, type Known, noSign, noSignText, signsText } from "../signs.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const at = (step: Known["busy"][0]["step"], lastAt = 0, tools: string[] = []) => ({
	startedAt: 0,
	lastAt,
	step,
	tools,
});
const known = (more: Partial<Known>): Known => ({
	given: null,
	busy: [],
	process: "up",
	why: "",
	sizeMb: null,
	...more,
});
const kind = (one: Known, now: number) => noSign(one, now, HOUR)?.kind;

describe("no sign of a session", () => {
	it("is work without a process, at once", () => {
		assert.equal(kind(known({ busy: [at("tools", 0, ["bash"])], process: "none" }), MIN), "down");
		assert.equal(kind(known({ given: 0, process: "failed", why: "exited (SIGKILL)" }), MIN), "down");
	});
	it("is not a rested one, with a process or without", () => {
		for (const process of ["up", "none", "failed"] as const)
			assert.equal(kind(known({ process }), 90 * HOUR), undefined);
	});
	it("is being at work with nothing new for long, and never a command that runs", () => {
		assert.equal(kind(known({ busy: [at("thinking")] }), 59 * MIN), undefined);
		assert.equal(kind(known({ busy: [at("thinking")] }), 60 * MIN), "still");
		assert.equal(kind(known({ busy: [at("thinking", 30 * MIN)] }), 60 * MIN), undefined);
		assert.equal(kind(known({ busy: [at("tools", 0, ["bash"])] }), 90 * HOUR), undefined);
		// Its own subagent runs one, and it waits.
		assert.equal(kind(known({ busy: [at("working"), at("tools", 0, ["bash"])] }), 90 * HOUR), undefined);
	});
	it("is having rested with no report of what it was given", () => {
		assert.equal(kind(known({ given: 0, process: "none" }), 59 * MIN), undefined);
		assert.equal(kind(known({ given: 0, process: "none" }), 60 * MIN), "quiet");
	});
	it("is told with what is known, and all in one", () => {
		const one = known({ busy: [at("tools", 0, ["bash"])], process: "none" });
		const two = known({ given: 0 });
		const text = noSignText(
			[
				{ session: "s1" as SessionId, name: 'A "b"', known: one, sign: noSign(one, HOUR, HOUR)! },
				{ session: "s2" as SessionId, name: "C", known: two, sign: noSign(two, HOUR, HOUR)! },
			],
			HOUR,
		);
		assert.match(
			text,
			/2 sessions[\s\S]*"A \\"b\\"" \(session s1\): its process is down[^\n]*running bash[^\n]*60 min ago/,
		);
		assert.match(text, /s2\): it isn't at work, and sent no report/);
	});
	it("tells what came of starting it again", () => {
		const down = known({ busy: [at("tools", 0, ["bash"])], process: "none" });
		const was = fellText(down);
		const one = { session: "s1" as SessionId, name: "A", known: known({ busy: [at("thinking")] }) };
		const sign = { kind: "down", last: 0 } as const;
		const good = noSignText([{ ...one, sign, did: { kind: "goesOn", was } }], HOUR);
		assert.match(good, /went down while it was at work \(running bash\)\. It was started again, and goes on/);
		assert.match(good, /need do nothing/);
		const bad = noSignText([{ ...one, known: down, sign, did: { kind: "fellAgain", was } }], HOUR);
		assert.match(bad, /started again once, and is down again/);
		assert.match(bad, /read_crew/);
		assert.match(bad, /go on in a new session/);
		assert.doesNotMatch(good, /new session/);
		const heavy = { ...down, sizeMb: 128 };
		const shut = noSignText(
			[{ ...one, known: heavy, sign, did: { kind: "unopened", was, why: "no answer in 15 s" } }],
			HOUR,
		);
		assert.match(shut, /can't be opened \(no answer in 15 s\)[\s\S]*takes 128 MB[\s\S]*new session/);
	});
	it("is told apart from one that grew large", () => {
		const text = signsText([], [{ session: "s1" as SessionId, name: "A", sizeMb: 84 }], HOUR);
		assert.match(text, /^A session of your flock has a very large conversation:\n- "A" \(session s1\): 84 MB\./);
		assert.doesNotMatch(text, /No signs/);
	});
});

// The rules of the board: which issue a merged pull request is of, whose it is, when it is not sure, and the words.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { boardText, issuesIn, openBoxes, pullsIn, relate } from "../board.ts";
import type { BoardFacts, BoardNote, Merged } from "../board-contract.ts";
import { pullsSeen } from "../board-hooks.ts";

const APP = "octocat/tienda";
const [ana, beto, checks] = ["ana", "beto", "checks"] as SessionId[] as [SessionId, SessionId, SessionId];
const facts = (more: Partial<BoardFacts> = {}): BoardFacts => ({
	...{ on: true, aboard: true, links: [APP], work: [], made: [], pulls: [], merges: [], repos: [] },
	...more,
});
const merged = (more: Partial<Merged> = {}): Merged => ({
	...{ repo: APP, number: 40, at: 1_000_000, main: true, closes: [], names: [] },
	...more,
});
const opened = (issues: string[], session = ana, how: "opened" | "reported" = "opened") => [
	{ ref: `${APP}#40`, session, how, issues, at: 1 },
];
const on = (issue: number, session = ana) => ({ issue: `${APP}#${issue}`, session });
/** What one captain alone makes of it, as `issue doubt`. */
const alone = (pull: Merged, mine: BoardFacts) =>
	relate(pull, mine, [mine])?.issues.map(({ id, doubt }) => `${id.replace(APP, "")} ${doubt}`);

describe("which issue a merged pull request is of", () => {
	it("is the one it closes, whoever opened it", () => {
		assert.deepEqual(alone(merged({ closes: [`${APP}#7`] }), facts()), ["#7 null"]);
		// Also where its session is on another one: what it says counts.
		const mine = facts({ work: [on(9)], pulls: opened([`${APP}#9`]) });
		assert.deepEqual(alone(merged({ closes: [`${APP}#7`] }), mine), ["#7 null"]);
	});

	it("is the one its session is on, where it closes none", () => {
		assert.deepEqual(alone(merged(), facts({ work: [on(9)], pulls: opened([`${APP}#9`]) })), ["#9 null"]);
		// As it was when it was opened: a verifier took the issue since.
		assert.deepEqual(alone(merged(), facts({ work: [on(9, beto)], pulls: opened([`${APP}#9`]) })), ["#9 null"]);
		// One of the logbook's own.
		assert.deepEqual(alone(merged(), facts({ pulls: opened(["3"]) })), ["3 null"]);
		assert.equal(alone(merged(), facts({ work: [on(9)] })), undefined, "nobody of the flock opened it");
	});

	it("is asked about where it isn't sure", () => {
		const mine = facts({ work: [on(9)], pulls: opened([`${APP}#9`]) });
		assert.deepEqual(alone(merged({ names: [`${APP}#9`] }), mine), ["#9 named"], "a part of it, maybe");
		assert.deepEqual(alone(merged({ main: false }), mine), ["#9 branch"]);
		assert.deepEqual(alone(merged({ main: false, closes: [`${APP}#7`] }), mine), ["#7 branch"]);
		const both = facts({ work: [on(9), on(8)], pulls: opened([`${APP}#9`]) });
		assert.deepEqual(alone(merged(), both), ["#9 several", "#8 several"]);
		assert.deepEqual(alone(merged(), facts({ pulls: opened([`${APP}#9`], ana, "reported") })), ["#9 report"]);
	});

	it("is nothing in a repository that is not linked", () => {
		const closes = ["octocat/otra#7"];
		assert.equal(alone(merged({ repo: "octocat/otra", closes }), facts()), undefined);
		assert.equal(alone(merged({ closes }), facts()), undefined);
		assert.deepEqual(alone(merged({ closes }), facts({ links: [APP, "Octocat/Otra"] })), ["octocat/otra#7 null"]);
	});
});

describe("whose it is, of two collies with one repository", () => {
	const pull = merged({ closes: [`${APP}#7`] });
	const who = (...all: BoardFacts[]) => all.map((each) => relate(pull, each, all) !== undefined);

	it("is the one's with a session on the issue, then who opened it, then who made it", () => {
		const works = facts({ work: [on(7)] });
		const opens = facts({ pulls: opened([]) });
		const made = facts({ made: [`${APP}#7`] });
		assert.deepEqual(who(made, opens, works), [false, false, true]);
		assert.deepEqual(who(made, opens), [false, true]);
		assert.deepEqual(who(made, facts()), [true, false]);
		// Turned off, it is still its own: nobody else acts for it.
		assert.deepEqual(who(facts({ ...works, on: false }), facts())[1], false);
	});

	it("is nobody's when nobody says so, and the only one's when it is alone", () => {
		assert.deepEqual(who(facts(), facts()), [false, false]);
		assert.equal(relate(pull, facts(), [facts()]), undefined, "facts are told apart by which they are");
		const one = facts();
		assert.equal(relate(pull, one, [one, facts({ links: [] })])?.quiet, true, "nothing of the flock's: it can wait");
		const works = facts({ work: [on(7)] });
		assert.equal(relate(pull, works, [works])?.quiet, false);
	});
});

it("knows what the collie merged itself", () => {
	const own = (merge: { repo: string | null; number: number | null; at: number }) => {
		const mine = facts({ work: [on(7)], merges: [merge] });
		return relate(merged({ closes: [`${APP}#7`] }), mine, [mine])!.own;
	};
	assert.equal(own({ repo: null, number: 40, at: 0 }), true);
	assert.equal(own({ repo: "Octocat/Tienda", number: 40, at: 0 }), true);
	assert.equal(own({ repo: "octocat/otra", number: 40, at: 1_000_000 }), false);
	assert.equal(own({ repo: null, number: 41, at: 1_000_000 }), false);
	assert.equal(own({ repo: null, number: null, at: 1_010_000 }), true);
	assert.equal(own({ repo: null, number: null, at: 9_000_000 }), false);
});

it("finds the issues and pull requests a text names, and nothing else of it", () => {
	const text = `Closes #7, fixes: octocat/otra#8 and resolved https://github.com/${APP}/issues/9. Para #10; ver ${APP}#11, a#12, /x#13, #0.`;
	assert.deepEqual(issuesIn(text, APP), {
		names: [`${APP}#7`, "octocat/otra#8", `${APP}#9`, `${APP}#10`, `${APP}#11`],
		closes: [`${APP}#7`, "octocat/otra#8", `${APP}#9`],
	});
	assert.deepEqual(pullsIn(`PR https://github.com/${APP}/pull/40/files y https://github.com/${APP}/pull/40`), [
		`${APP}#40`,
	]);
});

it("counts the unchecked boxes, but those in code", () => {
	assert.equal(openBoxes("- [ ] uno\n* [x] dos\n1. [ ] tres\n> - [ ] cuatro\n- [ ]\n[ ] no\n- [] no"), 4);
	assert.equal(openBoxes("```md\n- [ ] ejemplo\n```\n~~~\n```\n- [ ] ejemplo\n~~~\n- [ ] de verdad"), 1);
	assert.equal(openBoxes(""), 0);
});

describe("what a command did to pull requests", () => {
	const made = `https://github.com/${APP}/pull/40`;
	it("is one opened, by the address it prints alone", () => {
		const saw = [{ what: "opened", repo: APP, number: 40 }];
		assert.deepEqual(pullsSeen("git push && gh pr create --fill", `remote: hi\n${made}\n`), saw);
		assert.deepEqual(pullsSeen("gh pr create", `see ${made} for more`), []);
		assert.deepEqual(pullsSeen("gh pr create; gh pr create", `${made}\n${made}1\n`), [], "which is which?");
		assert.deepEqual(pullsSeen("gh pr view 40", made), []);
	});
	it("is one merged, by what it was asked", () => {
		const of = (command: string) => pullsSeen(command, "").map(({ repo, number }) => [repo, number]);
		assert.deepEqual(of("gh pr merge 40 --squash"), [[null, 40]]);
		assert.deepEqual(of(`gh pr merge --squash -R ${APP} 40`), [[APP, 40]]);
		assert.deepEqual(of(`gh pr merge ${made} -m && gh pr merge`), [
			[APP, 40],
			[null, null],
		]);
		assert.deepEqual(of(`gh api -X PUT repos/${APP}/pulls/40/merge`), [[APP, 40]]);
		assert.deepEqual(of(`gh api repos/${APP}/pulls/40/merge`), []);
	});
});

describe("what the collie is told", () => {
	const note = (more: Partial<BoardNote> = {}): BoardNote => ({
		...{ pull: `${APP}#40`, issue: `${APP}#7`, what: "closed", boxes: 0, pulls: [], sessions: [ana] },
		...{ quiet: false, own: false, at: 1 },
		...more,
	});
	const session = { session: ana, name: 'Buscador\n"x"', working: false, on: [] };

	it("is all in one, with the sessions to release and those not yet", () => {
		const text = boardText(
			[note(), note({ pull: `${APP}#41`, issue: "3", what: "boxes", boxes: 2, sessions: [beto, checks] })],
			[
				session,
				{ session: beto, name: "Carrito", working: true, on: [] },
				{ session: checks, name: "Probar", working: false, on: [`${APP}#9`] },
			],
		)!;
		assert.match(text, /tienda#40 was merged, and octocat\/tienda#7 was closed\./);
		assert.match(text, /tienda#41 was merged\. your logbook's issue 3 was NOT closed: 2 boxes .* unchecked/);
		assert.match(text, /None was archived[\s\S]*- "Buscador\\n\\"x\\"" \(session ana\)\nNot to release yet:/);
		assert.match(
			text,
			/"Carrito" \(session beto\): at work\n- "Probar" \(session checks\): still on octocat\/tienda#9/,
		);
	});

	it("says why it asks, and how to close it", () => {
		const text = boardText([note({ what: "ask", doubt: "named" })], [])!;
		assert.match(
			text,
			/NOT closed: the pull request names the issue without .*issue\(\{ id: "octocat\/tienda#7", status: "done" \}\)/,
		);
	});

	it("is nothing where it did all itself and left no session", () => {
		const own = note({ what: "wasClosed", own: true, quiet: true });
		assert.equal(boardText([own], []), undefined);
		assert.match(boardText([own], [session])!, /release them if you agree/);
	});
});

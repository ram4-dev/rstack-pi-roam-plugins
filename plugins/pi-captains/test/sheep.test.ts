// Which sheep each session of the flock is: every row of the table, and which wins where several hold.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { GithubIssue, Tracker } from "../github-contract.ts";
import { issuesOf, SHEEP, type SheepFacts, seenAs, sheepOf } from "../sheep.ts";

const QUIET: SheepFacts = {
	asks: false,
	status: "idle",
	stopped: false,
	role: null,
	report: "answered",
	issues: [],
};
const is = (sheep: string, facts: Partial<SheepFacts>) =>
	assert.equal(sheepOf({ ...QUIET, ...facts }), sheep, JSON.stringify(facts));

describe("the sheep of a session", () => {
	it("has the bell while it asks something, whatever else holds", () => {
		is("campana", { asks: true });
		for (const status of ["failed", "working", "unread"] as const) is("campana", { asks: true, status });
		is("campana", { asks: true, status: "working", role: "verifier" });
		is("campana", { asks: true, stopped: true, issues: ["done"], report: null });
	});

	it("has the bell with its issue left at a question, until it works again", () => {
		is("campana", { issues: ["blocked"] });
		is("campana", { issues: ["done", "blocked"], status: "failed" });
		is("casco", { issues: ["blocked"], status: "working", role: "worker" });
	});

	it("is black once its newest run failed", () => {
		is("negra", { status: "failed" });
		is("negra", { status: "failed", role: "worker", issues: ["done"], report: null });
		is("negra", { report: "failed" });
		is("negra", { report: "failed", issues: ["done"] });
	});

	it("is what its newer run is, not the failure before it", () => {
		is("clasica", { report: "failed", status: "working" });
		is("dormida", { report: "failed", stopped: true });
	});

	it("wears its role at work", () => {
		is("casco", { status: "working", role: "worker" });
		is("lentes", { status: "working", role: "verifier" });
		is("soporte", { status: "working", role: "validation" });
		is("minera", { status: "working", role: "architect" });
		is("clasica", { status: "working" });
	});

	it("is at work whatever it did before", () => {
		is("casco", { status: "working", role: "worker", issues: ["done"], report: null });
		is("clasica", { status: "working", stopped: true, report: "stopped" });
	});

	it("is shorn once every issue of its own ended, stopped or silent too", () => {
		is("esquilada", { issues: ["done"], role: "worker" });
		is("esquilada", { issues: ["done", "done"], status: "unread" });
		is("esquilada", { issues: ["done"], stopped: true, report: "stopped" });
		is("esquilada", { issues: ["done"], report: null });
		is("pastando", { issues: ["done", "review"] });
		is("pastando", { issues: ["done", null] });
	});

	it("sleeps when it was stopped, or is quiet and never reported", () => {
		is("dormida", { stopped: true });
		is("dormida", { report: "stopped" });
		is("dormida", { report: null, role: "worker" });
	});

	it("grazes once it reported, read or not", () => {
		is("pastando", {});
		is("pastando", { status: "unread", role: "verifier", issues: ["review"] });
	});
});

it("has a drawing and a style for each sheep", () => {
	const css = readFileSync(new URL("../sheep.module.css", import.meta.url), "utf8");
	for (const sheep of SHEEP) {
		assert.ok(existsSync(fileURLToPath(new URL(`../sheep/${sheep}.webp`, import.meta.url))), sheep);
		assert.ok(css.includes(`[data-sheep="${sheep}"]`) && css.includes(`./sheep/${sheep}.webp`), sheep);
	}
});

it("knows a session's issues, of the logbook and of GitHub as last read", () => {
	const [mine, other] = ["mine", "other"] as SessionId[] as [SessionId, SessionId];
	const issue = (number: number, open: boolean, labels: string[] = []): GithubIssue => ({
		...{ number, open, labels, title: "", author: "", url: "", updatedAt: "" },
	});
	const tracker: Tracker = {
		repos: [
			{
				...{ repo: "o/app", visibility: "public", open: 1, at: 1, problem: null },
				issues: [issue(1, false, ["agent:question"]), issue(2, true, ["agent:question"]), issue(3, true)],
			},
		],
		work: [
			{ ref: "o/app#1", session: mine },
			{ ref: "o/app#2", session: mine },
			{ ref: "o/app#3", session: other },
			{ ref: "o/app#404", session: mine },
		],
		texts: [],
		moved: [],
	};
	const issues = [
		{ id: 1, title: "", status: "review" as const, session: mine },
		{ id: 2, title: "", status: "todo" as const, session: other },
	];
	assert.deepEqual(issuesOf(mine, { issues }, tracker), ["review", "done", "blocked", null]);
	assert.deepEqual(issuesOf("nobody", { issues }, tracker), []);
});

it("is the same sheep and words wherever it shows, also of a session the logbook says nothing of", () => {
	const idle = { asks: false, status: "idle", stopped: false } as const;
	assert.deepEqual(seenAs(undefined, idle), { sheep: "dormida", says: "neverReported" });
	assert.deepEqual(seenAs(undefined, { ...idle, stopped: true }), { sheep: "dormida", says: "sheep_dormida" });
	const fact = { role: "worker", report: "answered", issues: ["done"] } as const;
	assert.deepEqual(seenAs({ ...fact, issues: [...fact.issues] }, idle), {
		sheep: "esquilada",
		says: "sheep_esquilada",
	});
});

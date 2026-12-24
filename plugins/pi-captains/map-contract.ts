// An issue's way through the work, on the wire: what the map of a captain draws. Read of GitHub each time, kept nowhere.

import { arr, bool, int, nul, obj, oneOf, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { GithubProblem } from "./github-contract.ts";

/** Where an issue is, in the order work goes. */
export const ORDER = ["idea", "ready", "work", "verify", "merge", "done"] as const;
/** `design`: beside the work, only of an issue whose pull request brings a signed design (rstack's AEL). */
export const Stage = oneOf(...ORDER, "design");
export type Stage = Static<typeof Stage>;

/** What put an issue in a stage. */
export const CAUSES = [
	"created",
	"ready",
	"taken",
	"question",
	"failed",
	"handed",
	"draft",
	"opened",
	"passed",
	"listed",
	"rejected",
	"returned",
	"merged",
	"closed",
	"reopened",
] as const;
export const Cause = oneOf(...CAUSES);
export type Cause = Static<typeof Cause>;

/** `cause` `null`: it must have been there, and nothing says when: put in between two steps that do. */
export const Step = obj({ stage: Stage, at: int(), cause: union([Cause, nul()]) });
export type Step = Static<typeof Step>;

/** Why an issue doesn't go on. The first three need a person. */
export const Stuck = union([
	obj({ kind: oneOf("question", "failed", "billing", "noPull") }),
	obj({ kind: oneOf("checks"), names: arr(str()) }),
	obj({ kind: oneOf("blocked"), by: arr(str()) }),
]);
export type Stuck = Static<typeof Stuck>;

export const Trail = obj({
	ref: str(),
	title: str(),
	url: str(),
	pull: union([obj({ number: int(), url: str() }), nul()]),
	/** Oldest first, never empty; the last is where it is. */
	steps: arr(Step),
	stuck: union([Stuck, nul()]),
});
export type Trail = Static<typeof Trail>;

export const RepoHistory = obj({
	repo: str(),
	trails: arr(Trail),
	/** More issues are open than were read. */
	more: bool(),
	/** When it was read; `null`: never. */
	at: union([int(), nul()]),
	problem: union([GithubProblem, nul()]),
});
export type RepoHistory = Static<typeof RepoHistory>;

/** Whether a step takes the work back. */
export const isBack = (from: Stage, to: Stage) =>
	from !== "design" && to !== "design" && ORDER.indexOf(to) < ORDER.indexOf(from);
export const needsPerson = (stuck: Stuck | null) =>
	stuck !== null && (stuck.kind === "question" || stuck.kind === "failed" || stuck.kind === "billing");

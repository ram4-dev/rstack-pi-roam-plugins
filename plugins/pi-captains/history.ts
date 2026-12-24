// From what GitHub says happened to an issue to its way through the stages. No clock and no network: only its rules.

import { STATUS_LABELS } from "./github-contract.ts";
import { type Cause, ORDER, type Step, type Stuck } from "./map-contract.ts";

export type PullFacts = {
	readonly number: number;
	readonly url: string;
	readonly state: "OPEN" | "CLOSED" | "MERGED";
	readonly draft: boolean;
	readonly createdAt: number;
	readonly mergedAt: number | undefined;
	readonly head: string;
	readonly turns: readonly { readonly at: number; readonly to: "ready" | "draft" }[];
	/** Comments of who may write in the repository: a verdict of anyone else is no verdict. */
	readonly comments: readonly { readonly at: number; readonly body: string }[];
	/** It brings the receipt of a design signed for it. */
	readonly signed?: boolean;
	readonly failing?: readonly { readonly name: string; readonly said: readonly string[] }[];
};

export type IssueFacts = {
	readonly createdAt: number;
	readonly closedAt: number | undefined;
	readonly open: boolean;
	readonly labels: readonly string[];
	readonly labelled: readonly { readonly at: number; readonly label: string }[];
	/** Refs of the issues that block it and are still open. */
	readonly blockedBy: readonly string[];
	readonly pulls: readonly PullFacts[];
};

/** rstack's verdict of a pull request, as its captain writes it: `VEREDICTO: PASS` and the commit it was given on. */
export function verdictOf(body: string): { readonly passed: boolean; readonly head: string } | undefined {
	const plain = body.replace(/[`*]/g, "");
	const said = /^\s*VEREDICTO:\s*(PASS|FAIL)\s*$/m.exec(plain)?.[1];
	const head = /^\s*HEAD:\s*([0-9a-f]{40})\s*$/m.exec(plain)?.[1];
	return said === undefined || head === undefined ? undefined : { passed: said === "PASS", head };
}

type Event = { readonly at: number; readonly stage: (typeof ORDER)[number]; readonly cause: Cause };

const LABEL_EVENTS: Readonly<Record<string, readonly [Event["stage"], Cause]>> = {
	[STATUS_LABELS.ready]: ["ready", "ready"],
	[STATUS_LABELS.doing]: ["work", "taken"],
	[STATUS_LABELS.blocked]: ["work", "question"],
	[STATUS_LABELS.failed]: ["work", "failed"],
	[STATUS_LABELS.review]: ["verify", "handed"],
};

/** The pull request that tells: the open one, else the merged one, the newest of them. */
export function pullOf(pulls: readonly PullFacts[]): PullFacts | undefined {
	const newest = (state: PullFacts["state"]) =>
		pulls.filter((each) => each.state === state).sort((a, b) => b.createdAt - a.createdAt)[0];
	return newest("OPEN") ?? newest("MERGED");
}

function eventsOf(issue: IssueFacts): Event[] {
	const events: Event[] = [{ at: issue.createdAt, stage: "idea", cause: "created" }];
	for (const { at, label } of issue.labelled) {
		const found = LABEL_EVENTS[label];
		if (found !== undefined) events.push({ at, stage: found[0], cause: found[1] });
	}
	const pull = pullOf(issue.pulls);
	if (pull !== undefined) {
		// It began as a draft if it ever was one before it was marked as ready.
		const first = [...pull.turns].sort((a, b) => a.at - b.at)[0];
		const began = first === undefined ? pull.draft : first.to === "ready";
		events.push({ at: pull.createdAt, stage: "verify", cause: began ? "draft" : "opened" });
		for (const { at, to } of pull.turns)
			events.push(
				to === "ready" ? { at, stage: "merge", cause: "listed" } : { at, stage: "work", cause: "returned" },
			);
		for (const { at, body } of pull.comments) {
			const verdict = verdictOf(body);
			if (verdict === undefined) continue;
			// A pass of an older commit says nothing of what would be merged now; of the past it was true.
			if (verdict.passed && pull.state === "OPEN" && verdict.head !== pull.head) continue;
			events.push(
				verdict.passed ? { at, stage: "merge", cause: "passed" } : { at, stage: "work", cause: "rejected" },
			);
		}
		if (pull.mergedAt !== undefined) events.push({ at: pull.mergedAt, stage: "done", cause: "merged" });
	}
	if (!issue.open && issue.closedAt !== undefined && pull?.state !== "MERGED")
		events.push({ at: issue.closedAt, stage: "done", cause: "closed" });
	// At one moment the way goes on, not back: a label and what it stands for often come together.
	return events.sort((a, b) => a.at - b.at || ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
}

/** Labels that follow a pull request by themselves come up to this long after it. */
const TOGETHER_MS = 2 * 60_000;

/** The way of an issue, oldest first; what must have been in between is put there with no cause. */
export function stepsOf(issue: IssueFacts): Step[] {
	const steps: (Step & { stage: Event["stage"] })[] = [];
	for (const { at, stage, cause } of eventsOf(issue)) {
		const last = steps.at(-1);
		if (last === undefined) {
			steps.push({ stage, at, cause });
			continue;
		}
		if (last.stage === stage) {
			// A question or a failure in the work is news of its own.
			if (cause === "question" || cause === "failed") steps[steps.length - 1] = { stage, at, cause };
			continue;
		}
		// In review by its label, listed already: the label only follows.
		if (cause === "handed" && last.stage === "merge") continue;
		if (cause === "taken" && last.stage === "verify" && at - last.at < TOGETHER_MS) continue;
		// After the end only what reopens it counts.
		if (last.stage === "done") {
			if (issue.open) steps.push({ stage, at, cause: "reopened" });
			continue;
		}
		const [from, to] = [ORDER.indexOf(last.stage), ORDER.indexOf(stage)];
		// An issue closed with no work done went nowhere in between.
		if (cause !== "closed")
			for (let between = from + 1; between < to; between++) steps.push({ stage: ORDER[between]!, at, cause: null });
		steps.push({ stage, at, cause: to < from && cause === "taken" ? "returned" : cause });
	}
	const first = steps.findIndex(({ stage }) => stage === "verify");
	if (first < 1 || pullOf(issue.pulls)?.signed !== true) return steps;
	// Its design was signed while it was worked on: nothing says when.
	const at = steps[first]!.at;
	const aside: Step[] = [
		{ stage: "design", at, cause: null },
		{ stage: "work", at, cause: null },
	];
	return [...steps.slice(0, first), ...aside, ...steps.slice(first)];
}

const UNPAID = /account payments have failed|spending limit/i;

/** Why an open issue doesn't go on, what needs a person first. */
export function stuckOf(issue: IssueFacts, steps: readonly Step[]): Stuck | null {
	if (!issue.open) return null;
	if (issue.labels.includes(STATUS_LABELS.blocked)) return { kind: "question" };
	if (issue.labels.includes(STATUS_LABELS.failed)) return { kind: "failed" };
	const pull = pullOf(issue.pulls);
	const failing = pull?.state === "OPEN" ? (pull.failing ?? []) : [];
	if (failing.some(({ said }) => said.some((each) => UNPAID.test(each)))) return { kind: "billing" };
	if (issue.blockedBy.length > 0) return { kind: "blocked", by: [...issue.blockedBy] };
	if (failing.length > 0) return { kind: "checks", names: [...new Set(failing.map(({ name }) => name))] };
	if (steps.at(-1)?.stage === "verify" && pull?.state !== "OPEN") return { kind: "noPull" };
	return null;
}

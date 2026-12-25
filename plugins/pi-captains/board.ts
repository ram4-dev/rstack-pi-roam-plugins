// The rules of a captain's board, as plain functions: which issue a merged pull request is of, whose it is, and what
// the captain is told. Text of GitHub is only searched for refs and unchecked boxes: none of it is passed on.

import type { BoardFacts, BoardNote, Doubt, Merged, Related } from "./board-contract.ts";
import { parseRef, refOf, sameRepo } from "./github-contract.ts";

const OWNER = "[A-Za-z0-9][A-Za-z0-9-]{0,38}";
const NAME = "[A-Za-z0-9._-]{1,100}";
/** An issue as people write it: `#12`, `owner/name#12`, or its address. */
const ISSUE = `(?:https://github\\.com/(${OWNER}/${NAME})/issues/|(${OWNER}/${NAME})?#)([1-9][0-9]{0,8})\\b`;
const NAMED = new RegExp(`(?<![\\w/&#-])${ISSUE}`, "g");
const CLOSED = new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\\s+${ISSUE}`, "gi");
const PULL = new RegExp(`https://github\\.com/(${OWNER}/${NAME})/pull/([1-9][0-9]{0,8})\\b`, "g");

const sameRef = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const once = (refs: readonly string[]) => refs.filter((ref, at) => refs.findIndex((each) => sameRef(each, ref)) === at);

/** The issues `text`, written in `repo`, names, and those it says it closes. */
export function issuesIn(text: string, repo: string): { readonly names: string[]; readonly closes: string[] } {
	const found = (pattern: RegExp) =>
		once([...text.matchAll(pattern)].map((each) => refOf(each[1] ?? each[2] ?? repo, Number(each[3]))));
	return { names: found(NAMED), closes: found(CLOSED) };
}

/** The pull requests whose address `text` has. */
export const pullsIn = (text: string): string[] =>
	once([...text.matchAll(PULL)].map((each) => refOf(each[1]!, Number(each[2]))));

/** The unchecked boxes of a description: none of what stands in a block of code. */
export function openBoxes(text: string): number {
	let fence: string | undefined;
	let count = 0;
	for (const line of text.split("\n")) {
		const mark = /^[\s>]*(`{3,}|~{3,})/.exec(line)?.[1];
		if (mark !== undefined) {
			if (fence === undefined) fence = mark;
			else if (mark[0] === fence[0] && mark.length >= fence.length) fence = undefined;
		} else if (fence === undefined && /^[\s>]*(?:[-*+]|\d+[.)])\s+\[ \]\s/.test(`${line} `)) count++;
	}
	return count;
}

const linked = (facts: BoardFacts, repo: string) => facts.links.some((each) => sameRepo(each, repo));
const has = (all: readonly string[], ref: string) => all.some((each) => sameRef(each, ref));

/** Whose issue `ref` of GitHub is: who has a session on it, else who opened the pull request, else who made it. */
function holders(ref: string, pull: string, all: readonly BoardFacts[]) {
	const { repo } = parseRef(ref)!;
	const there = all.filter((each) => linked(each, repo));
	const by = [
		(each: BoardFacts) => each.work.some(({ issue }) => sameRef(issue, ref)),
		(each: BoardFacts) => each.pulls.some((kept) => kept.how === "opened" && sameRef(kept.ref, pull)),
		(each: BoardFacts) => has(each.made, ref),
	];
	for (const holds of by) {
		const those = there.filter(holds);
		if (those.length > 0) return { those, theirs: true };
	}
	// Nobody's: the board of the only one there. Of several, no one can say.
	return { those: there.length === 1 ? there : [], theirs: false };
}

/** How long before and after a merge of the captain's with no number a pull request is taken for it. */
const NEAR_MS = 3 * 60_000;

/** What `merged` is to `facts`, one of `all` captains; `undefined`: nothing. */
export function relate(merged: Merged, facts: BoardFacts, all: readonly BoardFacts[]): Related | undefined {
	const pull = refOf(merged.repo, merged.number);
	if (!linked(facts, merged.repo)) return undefined;
	const kept = facts.pulls.filter((each) => sameRef(each.ref, pull));
	const opened = kept.find(({ how }) => how === "opened");
	const own = facts.merges.some(({ repo, number, at }) =>
		number === null
			? Math.abs(merged.at - at) <= NEAR_MS
			: number === merged.number && (repo === null || sameRepo(repo, merged.repo)),
	);
	const related = (
		issues: readonly { readonly id: string; readonly doubt: Doubt | null }[],
		session: Related["session"],
		quiet: boolean,
	): Related | undefined =>
		issues.length === 0
			? undefined
			: {
					issues: [...issues],
					session,
					quiet,
					own,
					others: issues.flatMap(({ id }) =>
						// A number is an issue of this logbook alone.
						(id.includes("#") ? all : [facts]).flatMap((each) =>
							each.pulls
								.filter(({ ref, how, issues }) => how === "opened" && !sameRef(ref, pull) && has(issues, id))
								.map(({ ref }) => ({ issue: id, pull: ref })),
						),
					),
				};
	if (merged.closes.length > 0) {
		const mine = merged.closes.flatMap((ref) => {
			const { those, theirs } = holders(ref, pull, all);
			return those.includes(facts) ? [{ ref, theirs }] : [];
		});
		return related(
			mine.map(({ ref }) => ({ id: ref, doubt: merged.main ? null : "branch" })),
			opened?.session ?? null,
			mine.every(({ theirs }) => !theirs),
		);
	}
	// Nothing said: the session that opened it, and what it was on.
	const by = opened ?? kept[0];
	if (by === undefined) return undefined;
	const on = once([
		...by.issues,
		...facts.work.filter(({ session }) => session === by.session).map(({ issue }) => issue),
	]).filter((id) => !id.includes("#") || linked(facts, parseRef(id)?.repo ?? ""));
	const doubt = (id: string): Doubt | null => {
		if (by.how === "reported") return "report";
		if (on.length > 1) return "several";
		if (!merged.main) return "branch";
		return has(merged.names, id) ? "named" : null;
	};
	return related(
		on.map((id) => ({ id, doubt: doubt(id) })),
		by.session,
		false,
	);
}

/** A session of a note, as it is when the captain is told. */
export type OnBoard = {
	readonly session: string;
	readonly name: string;
	readonly working: boolean;
	/** The issues it is on that aren't ended. */
	readonly on: readonly string[];
};

const shown = (issue: string) => (issue.includes("#") ? issue : `your logbook's issue ${issue}`);
const idOf = (issue: string) => (issue.includes("#") ? JSON.stringify(issue) : issue);
const DOUBTS: Record<Doubt, string> = {
	branch: "it went into a branch that is not the repository's main one",
	named: "the pull request names the issue without saying it closes it, so there may be more to do",
	several: "the session that opened it is on several issues, and the pull request says none",
	report: "only a session's report ties the two together",
};

function lineOf({ pull, issue, what, doubt, boxes, pulls }: BoardNote): string {
	const it = shown(issue);
	const left =
		boxes === 0
			? ""
			: ` ${boxes} box${boxes === 1 ? "" : "es"} of its description ${boxes === 1 ? "is" : "are"} unchecked.`;
	switch (what) {
		case "closed":
			return `${pull} was merged, and ${it} was closed.`;
		case "wasClosed":
			return `${pull} was merged. ${it} was closed already.${left}`;
		case "boxes":
			return `${pull} was merged. ${it} was NOT closed:${left} See what is left.`;
		case "pulls":
			return `${pull} was merged. ${it} was NOT closed: it has other pull requests open (${pulls.join(", ")}).`;
		case "ask":
			return (
				`${pull} was merged. Is ${it} done with it? It was NOT closed: ${DOUBTS[doubt!]}.${left} ` +
				`If it is, close it: issue({ id: ${idOf(issue)}, status: "done" }).`
			);
		case "failed":
			return `${pull} was merged. ${it} could NOT be closed: GitHub refused or can't be read. Look at it.`;
	}
}

/** How many merges one message lists. */
const MOST = 40;

/** What the captain is told; `undefined`: nothing it doesn't know. */
export function boardText(notes: readonly BoardNote[], sessions: readonly OnBoard[]): string | undefined {
	const there = (note: BoardNote) => sessions.filter(({ session }) => (note.sessions as string[]).includes(session));
	const news = notes.filter((note) => !(note.own && there(note).length === 0));
	if (news.length === 0) return undefined;
	const about = sessions.filter(({ session }) => news.some((note) => (note.sessions as string[]).includes(session)));
	const free = about.filter(({ working, on }) => !working && on.length === 0);
	const kept = about.filter((each) => !free.includes(each));
	const line = ({ session, name }: OnBoard) => `${JSON.stringify(name)} (session ${session})`;
	return [
		"Your board, as GitHub was read just now:",
		...news.slice(0, MOST).map((note) => `- ${lineOf(note)}`),
		...(news.length > MOST ? [`- And ${news.length - MOST} more: see list_issues.`] : []),
		...(free.length === 0
			? []
			: [
					"Sessions left with no open issue. None was archived: make sure no work of theirs is unpushed, then release them if you agree:",
					...free.map((each) => `- ${line(each)}`),
				]),
		...(kept.length === 0
			? []
			: [
					"Not to release yet:",
					...kept.map(
						(each) =>
							`- ${line(each)}: ${each.working ? "at work" : `still on ${each.on.map(shown).join(", ")}`}`,
					),
				]),
	].join("\n");
}

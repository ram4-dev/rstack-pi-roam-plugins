// Which sheep a crew session is drawn as: what it is doing, and how far it got. Plain data, decided in one place.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Book, CrewRole, FlockFact, Outcome } from "./contract.ts";
import { type GithubStatus, type RepoCopy, refOf, statusOf, type Tracker } from "./github-contract.ts";

/** The drawings, by their file's name (`sheep/`), the first that holds first. */
export const SHEEP = [
	"campana",
	"negra",
	"casco",
	"lentes",
	"soporte",
	"minera",
	"clasica",
	"esquilada",
	"dormida",
	"pastando",
] as const;
export type Sheep = (typeof SHEEP)[number];

const AT_WORK = {
	worker: "casco",
	verifier: "lentes",
	validation: "soporte",
	architect: "minera",
} as const satisfies Record<CrewRole, Sheep>;

export type SheepFacts = {
	/** It asked something, or for a permission, that whoever looks can answer. */
	readonly asks: boolean;
	/** Pi's own mark of it. */
	readonly status: SessionStatus;
	/** Its newest run was stopped. */
	readonly stopped: boolean;
	readonly role: CrewRole | null;
	/** How its newest report came; `null`: none yet. */
	readonly report: Outcome | null;
	/** The issues it is on; `null`: one whose state isn't known. */
	readonly issues: readonly (GithubStatus | null)[];
};

export function sheepOf({ asks, status, stopped, role, report, issues }: SheepFacts): Sheep {
	const working = status === "working";
	// An issue left with a question waits for a person, as the map says it; at work again, it was answered.
	if (asks || (!working && issues.includes("blocked"))) return "campana";
	if (status === "failed" || (!working && !stopped && report === "failed")) return "negra";
	if (working) return role === null ? "clasica" : AT_WORK[role];
	if (issues.length > 0 && issues.every((each) => each === "done")) return "esquilada";
	return stopped || report === null || report === "stopped" ? "dormida" : "pastando";
}

/** Of the tracker: the issues as last read, and which session is on which. */
type Tracked = Pick<Tracker, "work"> & { readonly repos: readonly Pick<RepoCopy, "repo" | "issues">[] };

/** The states of the issues `session` is on, of the logbook and of GitHub as it was last read. */
export function issuesOf(session: string, book: Pick<Book, "issues">, tracker: Tracked): SheepFacts["issues"] {
	const own = book.issues.filter((each) => each.session === session).map(({ status }) => status);
	const github = tracker.work
		.filter((each) => each.session === session)
		.map(({ ref }) => {
			for (const { repo, issues } of tracker.repos)
				for (const { number, open, labels } of issues)
					if (refOf(repo, number) === ref) return statusOf(open, labels);
			return null;
		});
	return [...own, ...github];
}

/** The issue `session` is on: one of GitHub's, else its first of the logbook that isn't done, else its last. */
export function issueOn(
	session: string,
	{ issues }: Pick<Book, "issues">,
	{ work }: Pick<Tracker, "work">,
): string | undefined {
	const own = issues.filter((each) => each.session === session);
	const local = own.find(({ status }) => status !== "done") ?? own.at(-1);
	return work.find((each) => each.session === session)?.ref ?? (local && String(local.id));
}

/** What the logbook says of `session`: all its sheep takes that its row doesn't have. */
export function factOf(
	session: FlockFact["session"],
	book: Pick<Book, "issues" | "reports">,
	tracker: Tracked,
	role: CrewRole | null,
): FlockFact {
	const report = book.reports.findLast((each) => each.session === session)?.outcome ?? null;
	return { session, role, report, issues: [...issuesOf(session, book, tracker)] };
}

/** A session's sheep and the name of the words for it (`messages.ts`). */
export type Seen = { readonly sheep: Sheep; readonly says: `sheep_${Sheep}` | "neverReported" };

/** `fact`: `undefined` where the logbook says nothing of the session. */
export function seenAs(
	fact: Omit<FlockFact, "session"> | undefined,
	now: Pick<SheepFacts, "asks" | "status" | "stopped">,
): Seen {
	const { role = null, report = null, issues = [] } = fact ?? {};
	const sheep = sheepOf({ ...now, role, report, issues });
	const never = sheep === "dormida" && report === null && !now.stopped;
	return { sheep, says: never ? "neverReported" : `sheep_${sheep}` };
}

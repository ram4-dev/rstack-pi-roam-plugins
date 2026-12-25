// Which sheep a crew session is drawn as: what it is doing, and how far it got. Plain data, decided in one place.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Book, CrewRole, Outcome } from "./contract.ts";
import { type GithubStatus, refOf, statusOf, type Tracker } from "./github-contract.ts";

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
	/** The issues it is on; `undefined`: one whose state isn't known. */
	readonly issues: readonly (GithubStatus | undefined)[];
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

/** The states of the issues `session` is on, of the logbook and of GitHub as it was last read. */
export function issuesOf(session: string, book: Pick<Book, "issues">, tracker: Tracker): SheepFacts["issues"] {
	const own = book.issues.filter((each) => each.session === session).map(({ status }) => status);
	const github = tracker.work
		.filter((each) => each.session === session)
		.map(({ ref }) => {
			for (const { repo, issues } of tracker.repos)
				for (const { number, open, labels } of issues)
					if (refOf(repo, number) === ref) return statusOf(open, labels);
			return undefined;
		});
	return [...own, ...github];
}

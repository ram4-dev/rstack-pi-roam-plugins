// The review store on the server: every PR's unsent comments, and the reviews sent from here. It checks no caller:
// `reviews.ts` decides whose draft a change may touch. A draft being sent belongs to its submission until that ends,
// so a second send, an edit or a lost answer never sends or drops it twice.

import {
	arr,
	bool,
	EpochMs,
	epochNow,
	epochPlus,
	eq,
	type FacetHost,
	int,
	json,
	method,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { DiffSide, Draft, type ReviewEvent, Submission, Who, writerKey } from "./contract.ts";
import { githubPrsPlugin } from "./plugin.ts";

const OfPr = obj({ pr: str() });
const Quote = arr(str());

/** A submission with its comments as they were sent. */
const Sent = obj({
	draft: str(),
	path: str(),
	side: DiffSide,
	startLine: int(),
	line: int(),
	body: str(),
	quote: Quote,
});
export type Sent = Static<typeof Sent>;
const SentReview = obj({ submission: Submission, body: str(), comments: arr(Sent) });
export type SentReview = Static<typeof SentReview>;

/** How many of a PR's sent reviews are kept (to hand them to a session later). */
const KEPT = 20;

export const ReviewStore = githubPrsPlugin.local("review-store", {
	version: 1,
	params: {},
	members: {
		drafts: queries(Draft, { ofPr: OfPr }),
		submissions: queries(Submission, { ofPr: OfPr }),
		listDrafts: method(OfPr, arr(Draft)),
		listSubmissions: method(OfPr, arr(SentReview)),
		/** Adds a draft, or changes the one with its id while no review is taking it; answers whether it did. */
		put: method(obj({ pr: str(), draft: Draft }), bool()),
		/** Removes a draft no review is taking; answers whether it is gone. */
		remove: method(obj({ pr: str(), draft: str() }), bool()),
		/** Starts a submission, taking its drafts: `false` when one is gone or taken, or the writer's last is not over. */
		begin: method(obj({ pr: str(), review: SentReview }), bool()),
		/** The review is on GitHub at `url`: its drafts are done. */
		sent: method(obj({ pr: str(), submission: str(), url: str() })),
		/** The answer never came. */
		uncertain: method(obj({ pr: str(), submission: str() })),
		/** Nothing arrived: its drafts are free again. */
		undo: method(obj({ pr: str(), submission: str() })),
	},
});

const Since = obj({ pr: str(), since: int() });
/** Since when each pull request is in conflict: GitHub doesn't say. */
export const ConflictStore = githubPrsPlugin.local("conflict-store", {
	version: 1,
	params: {},
	members: {
		/** Those in conflict `at` that time; those `unknown` stay as they were, and any other is over. */
		keep: method(obj({ yes: arr(str()), unknown: arr(str()), at: int() }), arr(Since)),
	},
});
/** The pull requests the reports of the collies' flocks named, the newest kept. */
export const FlockStore = githubPrsPlugin.local("flock-store", {
	version: 1,
	params: {},
	members: { heard: method(obj({ prs: arr(str()), at: int() })), all: method(obj({}), arr(str())) },
});
const KEPT_FLOCK = 500;
const FlockPrs = githubPrsPlugin.table("flock-prs", {
	version: 1,
	columns: { pr: str(), at: int() },
	key: ["pr"],
	indexes: { by_time: ["at"] },
});
const Conflicts = githubPrsPlugin.table("conflicts", {
	version: 1,
	columns: { pr: str(), since: int() },
	key: ["pr"],
});

const Drafts = githubPrsPlugin.table("drafts", {
	version: 1,
	columns: {
		pr: str(),
		draft: str(),
		who: json(Who, { version: 1 }),
		path: str(),
		side: str<"LEFT" | "RIGHT">(),
		startLine: int(),
		line: int(),
		body: str(),
		sha: str(),
		quote: json(Quote, { version: 1 }),
		at: EpochMs,
		/** The submission taking it; `""`: none. */
		submission: str(),
	},
	key: ["pr", "draft"],
	indexes: { by_time: ["pr", "at"] },
});

const Submissions = githubPrsPlugin.table("submissions", {
	version: 1,
	columns: {
		pr: str(),
		submission: str(),
		who: json(Who, { version: 1 }),
		event: str<ReviewEvent>(),
		sha: str(),
		state: str<Submission["state"]>(),
		count: int(),
		url: str(),
		at: EpochMs,
		body: str(),
		comments: json(arr(Sent), { version: 1 }),
	},
	key: ["pr", "submission"],
	indexes: { by_time: ["pr", "at"] },
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(FlockStore, (_params, self) => {
		const prs = self.table(FlockPrs);
		const newest = query(FlockPrs).orderBy((row) => row.at, "desc");
		const all = async (tx: Tx) => {
			const found: string[] = [];
			for await (const { pr } of tx.rows(prs, newest)) found.push(pr);
			return found;
		};
		return {
			heard: ({ prs: named, at }, ctx) =>
				self.tx(async (tx) => {
					const others = (await all(tx)).filter((pr) => !named.includes(pr));
					for (const pr of others.slice(Math.max(0, KEPT_FLOCK - named.length))) tx.delete(prs, { pr });
					for (const pr of named.slice(0, KEPT_FLOCK)) tx.put(prs, { pr, at });
					return null;
				}, ctx),
			all: (_args, ctx) => self.tx(all, ctx),
		};
	});
	host.serve(ConflictStore, (_params, self) => {
		const conflicts = self.table(Conflicts);
		return {
			keep: ({ yes, unknown, at }, ctx) =>
				self.tx(async (tx) => {
					const before = new Map<string, number>();
					for await (const { pr, since } of tx.rows(conflicts, query(Conflicts))) before.set(pr, since);
					const kept = new Map<string, number>();
					for (const pr of yes) kept.set(pr, before.get(pr) ?? at);
					for (const pr of unknown) if (before.has(pr)) kept.set(pr, before.get(pr)!);
					for (const pr of before.keys()) if (!kept.has(pr)) tx.delete(conflicts, { pr });
					for (const [pr, since] of kept) if (!before.has(pr)) tx.put(conflicts, { pr, since });
					return [...kept].map(([pr, since]) => ({ pr, since }));
				}, ctx),
		};
	});
	host.serve(ReviewStore, (_params, self) => {
		const drafts = self.table(Drafts);
		const submissions = self.table(Submissions);
		const draftsOf = ({ pr }: { pr: string }) =>
			query(Drafts)
				.where((row) => eq(row.pr, pr))
				.orderBy((row) => row.at, "asc");
		const submissionsOf = ({ pr }: { pr: string }) =>
			query(Submissions)
				.where((row) => eq(row.pr, pr))
				.orderBy((row) => row.at, "asc");
		/** The drafts `submission` took. */
		const taken = async (tx: Tx, pr: string, submission: string) => {
			const found: string[] = [];
			for await (const row of tx.rows(drafts, draftsOf({ pr })))
				if (row.submission === submission) found.push(row.draft);
			return found;
		};
		return {
			drafts: self.queries(drafts, { map: ({ pr: _pr, ...draft }) => draft }, { ofPr: draftsOf }),
			submissions: self.queries(
				submissions,
				{ map: ({ pr: _pr, body: _body, comments: _comments, ...submission }) => submission },
				{ ofPr: submissionsOf },
			),
			listDrafts: ({ pr }, ctx) =>
				self.tx(async (tx) => {
					const found: Draft[] = [];
					for await (const { pr: _pr, ...draft } of tx.rows(drafts, draftsOf({ pr }))) found.push(draft);
					return found;
				}, ctx),
			listSubmissions: ({ pr }, ctx) =>
				self.tx(async (tx) => {
					const found: SentReview[] = [];
					for await (const { pr: _pr, body, comments, ...submission } of tx.rows(
						submissions,
						submissionsOf({ pr }),
					))
						found.push({ submission, body, comments });
					return found;
				}, ctx),
			put: ({ pr, draft }, ctx) =>
				self.tx(async (tx) => {
					const before = await tx.get(drafts, { pr, draft: draft.draft });
					if (before !== undefined && before.submission !== "") return false;
					tx.put(drafts, { pr, ...draft, at: before?.at ?? (await nextAt(tx, pr)) });
					return true;
				}, ctx),
			remove: ({ pr, draft }, ctx) =>
				self.tx(async (tx) => {
					const before = await tx.get(drafts, { pr, draft });
					if (before === undefined) return true;
					if (before.submission !== "") return false;
					tx.delete(drafts, { pr, draft });
					return true;
				}, ctx),
			begin: ({ pr, review: { submission, body, comments } }, ctx) =>
				self.tx(async (tx) => {
					for (const { draft } of comments) {
						const row = await tx.get(drafts, { pr, draft });
						if (row === undefined || row.submission !== "") return false;
					}
					// One at a time per writer: the one before may be on GitHub without its answer.
					for await (const row of tx.rows(submissions, submissionsOf({ pr }))) {
						if (row.submission === submission.submission) return false;
						if (row.state !== "sent" && writerKey(row.who) === writerKey(submission.who)) return false;
					}
					for (const { draft } of comments)
						tx.update(drafts, { pr, draft }, { submission: submission.submission });
					tx.put(submissions, { pr, ...submission, body, comments });
					return true;
				}, ctx),
			sent: ({ pr, submission, url }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(submissions, { pr, submission })) === undefined) return null;
					for (const draft of await taken(tx, pr, submission)) tx.delete(drafts, { pr, draft });
					tx.update(submissions, { pr, submission }, { state: "sent", url });
					const done: string[] = [];
					for await (const row of tx.rows(submissions, submissionsOf({ pr })))
						if (row.state === "sent") done.push(row.submission);
					for (const old of done.slice(0, -KEPT)) tx.delete(submissions, { pr, submission: old });
					return null;
				}, ctx),
			uncertain: ({ pr, submission }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(submissions, { pr, submission });
					if (row?.state === "sending")
						tx.update(submissions, { pr, submission }, { state: "uncertain", at: epochNow() });
					return null;
				}, ctx),
			undo: ({ pr, submission }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(submissions, { pr, submission });
					if (row === undefined || row.state === "sent") return null;
					for (const draft of await taken(tx, pr, submission))
						tx.update(drafts, { pr, draft }, { submission: "" });
					tx.delete(submissions, { pr, submission });
					return null;
				}, ctx),
		};

		/** When a draft written now was written: just after the PR's newest at the earliest, so their order is kept. */
		async function nextAt(tx: Tx, pr: string) {
			const newestFirst = query(Drafts)
				.where((row) => eq(row.pr, pr))
				.orderBy((row) => row.at, "desc");
			const [newest] = (await tx.page(drafts, newestFirst, 1)).items;
			const now = epochNow();
			return newest === undefined || now > newest.at ? now : epochPlus(newest.at, 1);
		}
	});
}

// Wire types shared by the server and the native Pi page.
import {
	admin,
	arr,
	bool,
	EpochMs,
	editor,
	type IdOf,
	int,
	listOf,
	lit,
	MessageSchema,
	method,
	nul,
	obj,
	oneOf,
	opt,
	PersonId,
	Server,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { AgentTools, ConversationKey, switchSchemas } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { githubPrsPlugin } from "./plugin.ts";

const RefFields = {
	owner: str({ min: 1, max: 39 }),
	repo: str({ min: 1, max: 100 }),
	number: int({ min: 1, max: Number.MAX_SAFE_INTEGER }),
};
export const RefSchema = obj(RefFields);
const Side = union([lit("LEFT"), lit("RIGHT"), nul()]);
const Path = union([str({ min: 1, max: 4096 }), nul()]);
const Line = union([int({ min: 1, max: Number.MAX_SAFE_INTEGER }), nul()]);
const CommentSchema = obj({
	path: Path,
	line: Line,
	side: Side,
	body: str({ max: 65_536 }),
	sha: str({ min: 40, max: 40 }),
});
const PublishSchema = obj({ pr: RefSchema, comment: CommentSchema });
const SnapshotFields = {
	title: str(),
	body: str(),
	author: str(),
	state: str(),
	draft: bool(),
	base: str(),
	head: str(),
	sha: str(),
	/** The GitHub account of this Pi's `gh`; `null` when it could not be read. */
	viewer: union([str(), nul()]),
	updatedAt: str(),
	files: arr(obj({ path: str(), status: str(), additions: int(), deletions: int(), patch: union([str(), nul()]) })),
	checks: arr(obj({ name: str(), status: str(), url: str() })),
	comments: arr(
		obj({
			id: int(),
			author: str(),
			body: str(),
			url: str(),
			path: Path,
			startLine: Line,
			line: Line,
			side: Side,
			/** Whether its thread is resolved; `null`: it has no thread, or GitHub did not say. */
			resolved: union([bool(), nul()]),
			outdated: bool(),
		}),
	),
	/** What is missing or cut. */
	warnings: arr(MessageSchema),
};
const SnapshotSchema = obj(SnapshotFields);

export type Ref = Static<typeof RefSchema>;
export type Comment = Static<typeof CommentSchema>;
export type PublishArgs = Static<typeof PublishSchema>;
export type Snapshot = Static<typeof SnapshotSchema>;

export const MergeMethod = oneOf("merge", "squash", "rebase");
export type MergeMethod = Static<typeof MergeMethod>;

/** How a PR stands for a merge now, as GitHub and the base branch's rules say it. */
const ReadinessSchema = obj({
	title: str(),
	base: str(),
	head: str(),
	sha: str(),
	state: oneOf("open", "closed", "merged"),
	draft: bool(),
	conflicts: oneOf("none", "conflicts", "unknown"),
	checks: obj({
		passed: int(),
		failed: int(),
		pending: int(),
		/** The checks the branch's rules require, each with where it stands. */
		required: arr(obj({ name: str(), state: oneOf("passed", "failed", "pending", "missing") })),
	}),
	reviews: obj({
		approvals: int(),
		required: int(),
		changesRequestedBy: arr(str()),
		unresolvedThreads: int(),
	}),
	/** The base branch's merge queue and the method it merges with; `null`: none. */
	queue: union([obj({ method: union([MergeMethod, nul()]), entered: bool() }), nul()]),
	/** The methods the repository and the branch's rules allow. */
	methods: arr(MergeMethod),
	/** Why it can't be merged now; empty: it can. */
	blockers: arr(MessageSchema),
	/** What to know before merging that doesn't stop it. */
	notes: arr(MessageSchema),
});
export type Readiness = Static<typeof ReadinessSchema>;

/** `method` is for a direct merge; with a merge queue the queue decides (`null`). */
const MergeSchema = obj({
	pr: RefSchema,
	sha: str({ min: 40, max: 40 }),
	base: str({ min: 1, max: 300 }),
	how: union([obj({ kind: lit("merge"), method: MergeMethod }), obj({ kind: lit("queue") })]),
});
export type MergeArgs = Static<typeof MergeSchema>;

/** What GitHub did: `queued` is not merged, and `pending` is still being decided. */
const MergedSchema = obj({ kind: oneOf("merged", "queued", "pending"), sha: str() });
export type Merged = Static<typeof MergedSchema>;

/** Open pull requests to choose from. */
const RecentSchema = obj({
	viewer: str(),
	prs: arr(obj({ ...RefFields, title: str(), author: str(), draft: bool(), updatedAt: str() })),
});
export type Recent = Static<typeof RecentSchema>;

/** Why an open pull request needs its owner: asked to review it, asked for changes, in conflict, or its checks failed. */
export const NeedWhy = oneOf("review", "changes", "conflict", "checks");
export type NeedWhy = Static<typeof NeedWhy>;
/** `at`: when the last of its reasons came to be. */
const NeedSchema = obj({ ...RefFields, title: str(), why: arr(NeedWhy), at: int() });
export type Need = Static<typeof NeedSchema>;
/** `late`: GitHub doesn't answer, and this is what was known. `again`: in how long there may be more. */
const NeedsSchema = obj({ prs: arr(NeedSchema), late: bool(), again: int() });
export type Needs = Static<typeof NeedsSchema>;

/** What needs the owner, for the Inbox. Asking often asks GitHub no more: at most once every ten minutes (`watch.ts`). */
export const PrNeeds = githubPrsPlugin.remote("needs", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { now: method(obj({}), NeedsSchema) },
});

/** Held only by a signed-in owner; writes require a separate explicit method call. */
export const PrRemote = githubPrsPlugin.remote("pr", {
	version: 5,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		recent: method(obj({}), RecentSchema),
		load: method(RefSchema, SnapshotSchema),
		/** What the last `recent` and `load` answered, with no word to GitHub; `null`: none since the server started. */
		lastRecent: method(obj({}), union([RecentSchema, nul()])),
		lastLoad: method(RefSchema, union([SnapshotSchema, nul()])),
		publish: method(PublishSchema, str()),
		readiness: method(RefSchema, ReadinessSchema),
		/** Takes a draft out of draft: GitHub then asks its reviewers. */
		markReady: method(RefSchema),
		/** Merges, or adds to the merge queue, exactly commit `sha`; never past a rule. */
		merge: method(MergeSchema, MergedSchema),
	},
});

/** The most characters a review comment or a review's summary says (GitHub takes 65,536 with what is added to it). */
export const BODY_MAX = 60_000;
export const Body = str({ min: 1, max: BODY_MAX });
export const Sha = str({ min: 40, max: 40 });
export const DraftId = str({ min: 1, max: 64, pattern: "^[0-9a-f-]+$" });

const LineNumber = int({ min: 1, max: Number.MAX_SAFE_INTEGER });

export const DiffSide = oneOf("LEFT", "RIGHT");

/** Lines `startLine` to `line` of a side of the diff: LEFT the old one (removed lines), RIGHT the new one. */
export const RangeSchema = obj({
	path: str({ min: 1, max: 4096 }),
	side: DiffSide,
	startLine: LineNumber,
	line: LineNumber,
});

/** Who writes a draft: a person, or an agent of a session (each of its conversations has drafts of its own). */
export const Who = union([
	obj({ kind: lit("person"), person: PersonId, name: str() }),
	obj({ kind: lit("agent"), session: SessionId, conversation: ConversationKey, name: str() }),
]);
export type Who = Static<typeof Who>;

/** What tells one writer's drafts from another's. */
export function writerKey(who: Who): string {
	return who.kind === "person" ? `person:${who.person}` : `agent:${who.session}:${who.conversation}`;
}

/** A review comment not sent yet, on the commit it was written on (`sha`) with the text of its lines (`quote`). */
export const Draft = obj({
	draft: DraftId,
	who: Who,
	path: str(),
	side: DiffSide,
	startLine: int(),
	line: int(),
	body: str(),
	sha: str(),
	quote: arr(str()),
	at: EpochMs,
	/** The review it is being sent in; `""` while it is free to change. */
	submission: str(),
});
export type Draft = Static<typeof Draft>;

export const ReviewEvent = oneOf("COMMENT", "REQUEST_CHANGES", "APPROVE");
export type ReviewEvent = Static<typeof ReviewEvent>;

/** Only `uncertain` needs a look at GitHub: the request went out and its answer never came. */
export const Submission = obj({
	submission: DraftId,
	who: Who,
	event: ReviewEvent,
	sha: str(),
	state: oneOf("sending", "uncertain", "sent"),
	count: int(),
	url: str(),
	at: EpochMs,
});
export type Submission = Static<typeof Submission>;

const RequestId = DraftId;

/** What a submit did: its review's address, and how many comments went in it. */
export const Submitted = obj({ submission: DraftId, url: str(), sent: int() });
export type Submitted = Static<typeof Submitted>;

/** The owner's side of a PR's review: everyone's drafts, live, and changes to the caller's own. */
export const PrReview = githubPrsPlugin.remote("pr-review", {
	version: 1,
	params: RefFields,
	hostAddress: () => Server(),
	admission: obj({}),
	state: { drafts: listOf(Draft), submissions: listOf(Submission) },
	methods: {
		add: method(obj({ range: RangeSchema, sha: Sha, body: Body }), obj({ draft: DraftId })),
		/** Changes the text, or with `range` and `sha` puts it on other lines (of a newer commit). */
		edit: method(obj({ draft: DraftId, body: opt(Body), to: opt(obj({ range: RangeSchema, sha: Sha })) })),
		/** Removes the caller's own draft, or one an agent left. */
		remove: method(obj({ draft: DraftId })),
		/** Moves the caller's outdated drafts to commit `sha` where their lines still say the same. */
		moveUp: method(obj({ sha: Sha }), obj({ moved: int(), left: int() })),
		submit: method(
			obj({
				requestId: RequestId,
				sha: Sha,
				drafts: arr(DraftId, { max: 200 }),
				event: ReviewEvent,
				body: str({ max: BODY_MAX }),
			}),
			Submitted,
		),
		/** Looks on GitHub whether an uncertain review arrived; when it did not, its drafts are free again. */
		check: method(obj({ submission: DraftId }), obj({ arrived: bool(), url: str() })),
		/** Asks the agent of `session` to make the changes a sent review asks for. */
		ask: method(obj({ submission: DraftId, session: SessionId, requestId: RequestId })),
	},
});

/** The sessions the owner may hand a review to, the newest activity first. */
export const PrSessions = githubPrsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The review tools' switches, in the order Settings shows them: each the last part of its tool's name. */
export const PR_SWITCHES = ["read", "drafts", "comment", "edit", "remove", "submit"] as const;
const { Tool, Disabled } = switchSchemas(PR_SWITCHES);

/** One of the caller's own drafts as the agent's tools answer it; `outdated`: the PR has a newer head than its `sha`. */
export const AgentDraft = obj({
	draft: DraftId,
	path: str(),
	side: DiffSide,
	startLine: int(),
	line: int(),
	body: str(),
	sha: str(),
	outdated: bool(),
});

/** A PR as an agent reads it: what people wrote on GitHub only under `untrusted`. */
export const AgentPr = obj({
	sha: str(),
	base: str(),
	head: str(),
	state: str(),
	draft: bool(),
	warnings: arr(str()),
	notice: str(),
	untrusted: obj({
		title: str(),
		body: str(),
		author: str(),
		files: SnapshotFields.files,
		checks: SnapshotFields.checks,
		comments: SnapshotFields.comments,
	}),
});
export type AgentPr = Static<typeof AgentPr>;

const At = { pr: RefSchema, conversation: ConversationKey };

/**
 * The agents' review tools (`ram4.github-prs.review`), given and switched off by place like every other agent tool. The
 * server checks each call: the thing's switch, and that the session's agents hold Work on This device, whose `gh`
 * account it uses. There is nothing here to approve, request changes or merge with, on purpose.
 */
export const ReviewToolsKind = githubPrsPlugin.thing("review", {
	implements: AgentTools,
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { disabled: Disabled },
	methods: {
		switchTool: method(obj({ tool: Tool, on: bool() }), Disabled),
		readPr: method(obj(At), AgentPr),
		listDrafts: method(obj(At), obj({ sha: str(), drafts: arr(AgentDraft) })),
		addDraft: method(obj({ ...At, range: RangeSchema, sha: Sha, body: Body }), obj({ draft: DraftId })),
		editDraft: method(
			obj({ ...At, draft: DraftId, body: opt(Body), to: opt(obj({ range: RangeSchema, sha: Sha })) }),
		),
		removeDraft: method(obj({ ...At, draft: DraftId })),
		submitDrafts: method(
			obj({ ...At, requestId: RequestId, sha: Sha, summary: str({ max: BODY_MAX }) }),
			obj({ url: str(), sent: int(), outdated: arr(DraftId) }),
		),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["disabled"], atLeast: viewer },
		use: {
			label: messages.message("tickUse"),
			for: "agents",
			gives: ["read", "readPr", "listDrafts", "addDraft", "editDraft", "removeDraft", "submitDrafts"],
			atLeast: viewer,
		},
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "switchTool"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: obj({ disabled: Disabled }),
	seed: { name: "GitHub PR reviews", input: { disabled: [] } },
});
export type ReviewToolsId = IdOf<typeof ReviewToolsKind>;

/** A review sent from here in words, for its owner to give to an agent from the page. */
export const PrReviewText = githubPrsPlugin.remote("pr-review-text", {
	version: 1,
	params: RefFields,
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { of: method(obj({ submission: DraftId }), obj({ text: str(), url: str() })) },
});

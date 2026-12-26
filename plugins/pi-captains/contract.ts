// A captain is a place (`Captain`) holding its own long-lived session, its crew's sessions and its logbook
// (`LogbookKind`): the mission, rules, notes, issues and what the crew reported. Everything the captain must not forget
// lives in the logbook, outside its conversation, so it survives restarts and compactions.

import {
	arr,
	bool,
	EpochMs,
	editor,
	type IdOf,
	int,
	map,
	method,
	nul,
	obj,
	oneOf,
	opt,
	PersonId,
	participant,
	queries,
	Server,
	SessionId,
	type Static,
	str,
	TypedPath,
	union,
	viewer,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ModelChoiceOrNull, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BoardState, PullSeen } from "./board-contract.ts";
import { GithubStatus, IssueAnswer, IssueReading, IssueRef, Repo, Tracker } from "./github-contract.ts";
import { RepoHistory } from "./map-contract.ts";
import { messages } from "./messages.ts";
import { Attend, Attended, Owed, OwedPast, OwedTimes } from "./owed-contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { ROOM_ASKED, StartedOrWaits, WaitingId, WaitingNews, Waitings } from "./waiting-contract.ts";
import {
	DropPage,
	EditPage,
	Page,
	PageName,
	PageSaved,
	PagesRead,
	PageVersion,
	PutPage,
	READ_MAX,
	WikiIndex,
} from "./wiki-contract.ts";

/** The captain's own view: its chat beside its plan and crew. */
export const CaptainView = captainsPlugin.view("captain");

/** The longest text a file of the logbook takes. */
export const TEXT_MAX = 60_000;
/** How many crew sessions a captain may have at once, unless its owner changes it. */
export const DEFAULT_LIMIT = 5;
export const LIMIT_MAX = 50;

const Text = str({ max: TEXT_MAX });

/** What a captain is made with, also by agents' `make`. */
export const CAPTAIN_FIELDS = {
	mission: opt(Text),
	/** Its face, by an icon's name: a collie or an emoji (`avatar.ts`), or one of the library; left out: a collie. */
	icon: opt(str({ min: 1, max: 100 })),
	/** Where it and its crew work: a folder on `machine` (this device's when left out), or a new scratch folder there. */
	folder: opt(TypedPath),
	machine: opt(str<MachineId>({ min: 1, max: 200 })),
	model: opt(ModelChoiceOrNull),
	/** The repositories of GitHub its issues live in. */
	repos: opt(arr(Repo, { max: 20 })),
};
export const CaptainInput = obj(CAPTAIN_FIELDS);
export type CaptainInput = Static<typeof CaptainInput>;

/** A captain's place. */
export const Captain = captainsPlugin.workspace("captain", {
	leaf: false,
	// Agents too: the captain then acts for the person who made their session (`ownerFor`).
	make: { atLeast: editor },
	input: CaptainInput,
	showsThings: true,
});

export const ISSUE_STATUSES = ["todo", "doing", "review", "blocked", "done"] as const;
export const IssueStatus = oneOf(...ISSUE_STATUSES);
export type IssueStatus = Static<typeof IssueStatus>;

/** A piece of work, and the crew session on it. */
export const Issue = obj({ id: int(), title: str(), status: IssueStatus, session: union([SessionId, nul()]) });
export type Issue = Static<typeof Issue>;

export const Outcome = oneOf("answered", "failed", "stopped");
export type Outcome = Static<typeof Outcome>;

/** The newest report of a crew session. */
export const Report = obj({ session: SessionId, outcome: Outcome, text: str(), at: int() });
export type Report = Static<typeof Report>;

/** All a captain keeps. */
export const Book = obj({
	mission: str(),
	rules: str(),
	crew: str(),
	notes: str(),
	limit: int(),
	/** The captain's place and its session (`null` until made). */
	home: union([WorkspaceId, nul()]),
	captain: union([SessionId, nul()]),
	/** The person it acts for. */
	owner: union([PersonId, nul()]),
	issues: arr(Issue),
	nextIssue: int(),
	reports: arr(Report),
});
export type Book = Static<typeof Book>;

export const FILES = ["mission", "rules", "crew", "notes"] as const;
export type BookFile = (typeof FILES)[number];

const CREW_ROW = {
	session: SessionId,
	name: str(),
	state: oneOf("working", "idle", "failed", "needs-you"),
	report: union([obj({ outcome: Outcome, text: str() }), nul()]),
};
const CrewRowV1 = obj(CREW_ROW);

const CrewRoleV5 = oneOf("worker", "verifier", "validation");
const CrewRowV5 = obj({ ...CREW_ROW, role: union([CrewRoleV5, nul()]), machine: union([str(), nul()]) });

/** What a crew session is for. */
export const CrewRole = oneOf("worker", "verifier", "validation", "architect");
export type CrewRole = Static<typeof CrewRole>;

const CREW_ROW_V6 = {
	...CREW_ROW,
	/** The role it was started in; `null`: none was given. */
	role: union([CrewRole, nul()]),
	/** The name of the machine it works on now. */
	machine: union([str(), nul()]),
};
const CrewRowV6 = obj(CREW_ROW_V6);
/** A crew session as the captain lists it. */
export const CrewRow = obj({
	...CREW_ROW_V6,
	/** When its newest entry came, its subagents' too: at work, how long nothing new was seen. */
	lastEntryAt: union([EpochMs, nul()]),
});

const CrewPost = obj({ session: SessionId, role: CrewRole });
/** The role every crew session was started in, by session, of every captain of this Pi: for server code alone. */
export const CrewPosts = captainsPlugin.local("posts", {
	version: 3,
	params: {},
	members: {
		all: method(obj({}), arr(CrewPost)),
		/** The same, live. */
		live: queries(CrewPost, { all: obj({}) }),
		put: method(CrewPost),
		drop: method(obj({ session: SessionId })),
	},
});

/**
 * The role each session at captain's place `workspace` was started in, live, for the panel of whoever sees that place.
 * An object of its own, so the logbook's contract, which sessions at work hold, stays as it is.
 */
export const CrewRoles = captainsPlugin.remote("crew-roles", {
	version: 1,
	params: { workspace: WorkspaceId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { roles: whileFollowed(arr(CrewPost)) },
});

/** What a session's sheep takes of its captain's logbook (`sheep.ts`). */
export const FlockFact = obj({
	session: SessionId,
	role: union([CrewRole, nul()]),
	/** How its newest report came. */
	report: union([Outcome, nul()]),
	/** The states of the issues it is on; `null`: one whose state isn't known. */
	issues: arr(union([GithubStatus, nul()])),
});
export type FlockFact = Static<typeof FlockFact>;

/**
 * Those of the sessions logbook `thing` says anything of, live, for the sidebar, which shows every captain at once: a
 * few words each, where the logbook and its copy of GitHub are long.
 */
export const FlockFacts = captainsPlugin.remote("flock-facts", {
	version: 1,
	params: { workspace: WorkspaceId, thing: str({ min: 1, max: 200 }) },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { facts: whileFollowed(arr(FlockFact)) },
});

const PLACE = {
	/** An id, or a name only one machine has. */
	machine: opt(str({ min: 1, max: 200 })),
	folder: opt(TypedPath),
};
/** Where a crew session is to work, and as what. */
export const PLACE_ASKED = {
	...PLACE,
	/** Kept with the session; Captains itself gives it no meaning. */
	role: opt(CrewRole),
	/** For a balancer alone (`CrewPlacers`): `owner/name`, and for a verifier where its worker ran, an id or a name. */
	repo: opt(str({ min: 3, max: 200 })),
	complexity: opt(oneOf("low", "medium", "high")),
	workerMachine: opt(str({ min: 1, max: 200 })),
};
const PlaceAsked = obj(PLACE_ASKED);
export type PlaceAsked = Static<typeof PlaceAsked>;

/** What `start` answers; `placed`: where a balancer put the session and why, none without one. */
export const Started = obj({
	session: SessionId,
	placed: opt(obj({ machine: str(), why: str(), discarded: arr(obj({ machine: str(), why: str() })) })),
});
export type Started = Static<typeof Started>;

const START = {
	name: str({ min: 1, max: 200 }),
	brief: str({ min: 1, max: TEXT_MAX }),
	model: opt(ModelChoice),
	issue: opt(int({ min: 1 })),
	call: str({ min: 1, max: 200 }),
};

const LogbookKindV1 = captainsPlugin.thing("logbook", {
	version: 1,
	/** `captain`: the book's, apart, so a list of captains reads no whole logbook. */
	state: { book: Book, captain: union([SessionId, nul()]) },
	methods: {
		/** Replaces one file, as a person. */
		setFile: method(obj({ file: oneOf(...FILES), text: Text })),
		setLimit: method(obj({ limit: int({ min: 1, max: LIMIT_MAX }) })),
		/** The captain's own acts; refused for anyone else. */
		write: method(obj({ file: oneOf("rules", "crew", "notes"), text: Text })),
		issue: method(
			obj({
				id: opt(int({ min: 1 })),
				title: opt(str({ min: 1, max: 300 })),
				status: opt(IssueStatus),
				session: opt(union([SessionId, nul()])),
			}),
			Issue,
		),
		start: method(obj(START), obj({ session: SessionId })),
		listCrew: method(obj({}), arr(CrewRowV1)),
		tell: method(
			obj({
				session: SessionId,
				message: str({ min: 1, max: TEXT_MAX }),
				steer: opt(oneOf("now", "after")),
				call: str({ min: 1, max: 200 }),
			}),
		),
		readCrew: method(
			obj({ session: SessionId, entries: opt(int({ min: 1, max: 100 })) }),
			obj({ state: oneOf("working", "idle"), answers: arr(str()) }),
		),
		stopCrew: method(obj({ session: SessionId })),
		letGo: method(obj({ session: SessionId })),
		/** The server's alone: makes the captain's session once, and gives it its mission. */
		launch: method(obj({})),
		/** A crew session's run ended: told to the captain. */
		report: method(obj({ run: str({ min: 1, max: 200 }), outcome: Outcome, text: str() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["book", "captain"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setFile", "setLimit"],
			atLeast: editor,
		},
		work: {
			label: messages.message("tickWork"),
			for: "agents",
			gives: [
				"read",
				"write",
				"issue",
				"start",
				"listCrew",
				"tell",
				"readCrew",
				"stopCrew",
				"letGo",
				"report",
				"launch",
			],
			atLeast: participant,
		},
	},
	input: obj({ mission: str() }),
});

/** The tags an icon is drawn with, and nothing else. */
export const ICON_TAGS = ["path", "rect", "circle", "line", "ellipse", "polyline", "polygon"] as const;
const IconNode = obj({ tag: oneOf(...ICON_TAGS), attrs: map(str()) });

/** A captain's icon: its name in the library, and its drawing, so a page showing it needs no library. */
export const Icon = obj({ name: str(), nodes: arr(IconNode) });
export type Icon = Static<typeof Icon>;

/** An icon to pick: also the English words it is found by. */
export const LibraryIcon = obj({ name: str(), nodes: arr(IconNode), words: str() });
export type LibraryIcon = Static<typeof LibraryIcon>;

/** Version 2: an icon of its own (`null`: the collie its place gives it), picked here or from a library the server keeps. */
const LogbookKindV2 = LogbookKindV1.evolve((e) =>
	e
		.addState("icon", union([Icon, nul()]))
		.addMethod("setIcon", obj({ name: union([str({ min: 1, max: 100 }), nul()]) }), nul())
		// Pages ask `IconLibrary` now; kept for one opened before.
		.addMethod("icons", obj({}), arr(LibraryIcon))
		.changeTick("read", { gives: ["book", "captain", "icon"] })
		.changeTick("edit", { gives: ["read", "setFile", "setLimit", "setIcon", "icons"] }),
);

/** Version 3: made with an icon already. */
const LogbookKindV3 = LogbookKindV2.evolve((e) => e, { input: obj({ mission: str(), icon: opt(str()) }) });

const IssueTitle = str({ min: 1, max: 256 });
const Public = opt(bool());

/** Version 4: issues live in GitHub. `issue` stays as it was, for the logbook's own. */
const LogbookKindV4 = LogbookKindV3.evolve(
	(e) =>
		e
			.addState("tracker", Tracker)
			/** Reads GitHub now, unless it was a moment ago; what went wrong is in `tracker`. */
			.addMethod("refresh", obj({ force: opt(bool()) }), Tracker)
			.addMethod("showIssue", obj({ ref: IssueRef, force: opt(bool()) }), IssueReading)
			/** The captain's: reads, creates or changes an issue, of GitHub or the logbook's own. */
			.addMethod(
				"track",
				obj({
					id: opt(union([int({ min: 1 }), IssueRef])),
					repo: opt(Repo),
					title: opt(IssueTitle),
					description: opt(Text),
					status: opt(GithubStatus),
					session: opt(union([SessionId, nul()])),
					/** The captain knows the repository is public. */
					public: Public,
					call: str({ min: 1, max: 200 }),
				}),
				IssueAnswer,
			)
			/** The captain's: which session works on an issue of GitHub, in the logbook alone. */
			.addMethod("assign", obj({ ref: IssueRef, session: union([SessionId, nul()]) }), nul())
			.addMethod("linkRepo", obj({ repo: Repo }), nul())
			.addMethod("unlinkRepo", obj({ repo: Repo }), nul())
			/** Moves one local issue to GitHub, by a person who saw what goes there. */
			.addMethod(
				"publish",
				obj({ id: int({ min: 1 }), repo: Repo, title: IssueTitle, description: Text, public: Public }),
				obj({ ref: IssueRef }),
			)
			.changeTick("read", { gives: ["book", "captain", "icon", "tracker", "refresh", "showIssue"] })
			.changeTick("edit", {
				gives: ["read", "setFile", "setLimit", "setIcon", "icons", "linkRepo", "unlinkRepo", "publish"],
			})
			.changeTick("work", {
				gives: [
					"read",
					"write",
					"issue",
					"start",
					"listCrew",
					"tell",
					"readCrew",
					"stopCrew",
					"letGo",
					"report",
					"launch",
					"track",
					"assign",
				],
			}),
	{ input: obj({ mission: str(), icon: opt(str()), repos: opt(arr(Repo)) }) },
);

/** Version 5: a crew session starts on a machine and in a role, on an issue of the logbook or of GitHub. */
const LogbookKindV5 = LogbookKindV4.evolve((e) =>
	e
		.args("start", obj({ ...START, issue: opt(union([int({ min: 1 }), IssueRef])), ...PLACE, role: opt(CrewRoleV5) }))
		.result("listCrew", arr(CrewRowV5)),
);

/** Version 6: a balancer may choose where a crew session starts, and an architect is a role. */
const LogbookKindV6 = LogbookKindV5.evolve((e) =>
	e
		.method("start", obj({ ...START, issue: opt(union([int({ min: 1 }), IssueRef])), ...PLACE_ASKED }), Started)
		.result("listCrew", arr(CrewRowV6)),
);

/** Version 7: the way each issue of GitHub came, for the map. */
const LogbookKindV7 = LogbookKindV6.evolve((e) =>
	e
		.addMethod("history", obj({ force: opt(bool()) }), arr(RepoHistory))
		.changeTick("read", { gives: ["book", "captain", "icon", "tracker", "refresh", "showIssue", "history"] }),
);

/**
 * Version 8: the notes are pages, one per topic, with an index and a history. `book.notes` stays, all pages as one text,
 * and `write` and `setFile` still take it: for whoever is on an older version, and to go back to one.
 */
const LogbookKindV8 = LogbookKindV7.evolve((e) =>
	e
		.addState("wiki", WikiIndex)
		/** Whole pages by name, and the files `mission`, `rules` and `crew`. */
		.addMethod("readPages", obj({ pages: arr(PageName, { min: 1, max: READ_MAX }) }), PagesRead)
		/** `seen`: the version of the file the collie had before it; `replaced`: a person's change it had not, now gone. */
		.method(
			"write",
			obj({ file: oneOf("rules", "crew", "notes"), text: Text, seen: opt(int({ min: 0 })) }),
			obj({ replaced: union([Page, nul()]) }),
		)
		.addMethod("putPage", PutPage, PageSaved)
		/** Also of `rules` and `crew`, and by a person of `mission`. */
		.addMethod("editPage", EditPage, PageSaved)
		.addMethod("dropPage", DropPage, PageSaved)
		/** Every version kept of a page or file, the one there is now first. */
		.addMethod("pageHistory", obj({ key: str({ min: 1, max: 100 }) }), arr(PageVersion))
		/** A person's: an earlier version becomes a new one. */
		.addMethod("restorePage", obj({ key: str({ min: 1, max: 100 }), rev: int({ min: 0 }) }), nul())
		.changeTick("read", {
			gives: [
				"book",
				"captain",
				"icon",
				"tracker",
				"refresh",
				"showIssue",
				"history",
				"wiki",
				"readPages",
				"pageHistory",
			],
		})
		.changeTick("edit", {
			gives: [
				"read",
				"setFile",
				"setLimit",
				"setIcon",
				"icons",
				"linkRepo",
				"unlinkRepo",
				"publish",
				"putPage",
				"editPage",
				"dropPage",
				"restorePage",
			],
		})
		.changeTick("work", {
			gives: [
				"read",
				"write",
				"issue",
				"start",
				"listCrew",
				"tell",
				"readCrew",
				"stopCrew",
				"letGo",
				"report",
				"launch",
				"track",
				"assign",
				"putPage",
				"editPage",
				"dropPage",
			],
		}),
);

const READ_V9 = [
	"book",
	"captain",
	"icon",
	"tracker",
	"refresh",
	"showIssue",
	"history",
	"wiki",
	"readPages",
	"pageHistory",
	"board",
] as const;
const WORK_V9 = [
	"read",
	"write",
	"issue",
	"start",
	"listCrew",
	"tell",
	"readCrew",
	"stopCrew",
	"letGo",
	"report",
	"launch",
	"track",
	"assign",
	"putPage",
	"editPage",
	"dropPage",
	"sawPull",
] as const;
const EDIT_V9 = [
	"read",
	"setFile",
	"setLimit",
	"setIcon",
	"icons",
	"linkRepo",
	"unlinkRepo",
	"publish",
	"putPage",
	"editPage",
	"dropPage",
	"restorePage",
	"setBoard",
] as const;
/** Version 9: the board follows the pull requests of its issues by itself, unless a person turns that off. */
const LogbookKindV9 = LogbookKindV8.evolve((e) =>
	e
		.addState("board", BoardState)
		.addMethod("setBoard", obj({ on: bool() }), nul())
		/** Told by the agents' own `gh` as it ran, of the captain or of one of its flock. */
		.addMethod("sawPull", PullSeen, nul())
		.changeTick("read", { gives: [...READ_V9] })
		.changeTick("edit", { gives: [...EDIT_V9] })
		.changeTick("work", { gives: [...WORK_V9] }),
);

/** Version 10: a flock session there is no machine for waits in the balancer's queue. `start` refuses it, as before. */
const LogbookKindV10 = LogbookKindV9.evolve((e) =>
	e
		.addState("waiting", Waitings)
		.addMethod(
			"startOrWait",
			obj({ ...START, issue: opt(union([int({ min: 1 }), IssueRef])), ...PLACE_ASKED, ...ROOM_ASKED }),
			StartedOrWaits,
		)
		.addMethod("cancelWaiting", obj({ id: WaitingId }), nul())
		/** The server's alone. */
		.addMethod("waitingNews", WaitingNews, nul())
		.changeTick("read", { gives: [...READ_V9, "waiting"] })
		.changeTick("work", { gives: [...WORK_V9, "startOrWait", "cancelWaiting", "waitingNews"] }),
);

/** Version 11: a report waits in the logbook until the collie says what became of it. */
export const LogbookKind = LogbookKindV10.evolve((e) =>
	e
		.addState("owed", Owed)
		.result("listCrew", arr(CrewRow))
		/** Those that ended, the newest last. */
		.addMethod("owedPast", obj({}), arr(OwedPast))
		.addMethod("attend", obj({ reports: arr(Attend, { min: 1, max: 100 }) }), arr(Attended))
		/** A person's: the report of `run` is seen to. */
		.addMethod("markAttended", obj({ run: str({ min: 1, max: 200 }) }), nul())
		.addMethod("setOwed", OwedTimes, nul())
		.changeTick("read", { gives: [...READ_V9, "waiting", "owed", "owedPast"] })
		.changeTick("edit", { gives: [...EDIT_V9, "markAttended", "setOwed"] })
		.changeTick("work", { gives: [...WORK_V9, "startOrWait", "cancelWaiting", "waitingNews", "attend"] }),
);
export type LogbookId = IdOf<typeof LogbookKind>;
export const LogbookId = str<LogbookId>();

/** Every captain at or below a place. */
export const Captains = captainsPlugin.selection("captains", {
	kinds: [Captain],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** The sessions of one captain: its own and its crew's. */
export const CaptainSessions = captainsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "here",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

// An automation is a thing of its own (`AutomationKind`): it lives in a place, so it moves, is shared and is archived
// with it. A captain's lives in the captain's place. The desk (`DeskKind`), one in Pi, holds what is everyone's: the
// pause of all of them, and whether this Pi may run any (a restored copy may not until a person says so).

import {
	arr,
	attention,
	bool,
	defineSummary,
	editor,
	type IdOf,
	int,
	lit,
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
	ThingId,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { CaptainPlace } from "./captains.ts";
import { messages } from "./messages.ts";
import { automationsPlugin } from "./plugin.ts";
import { When } from "./schedule.ts";

export const BoardView = automationsPlugin.view("board");
export const AutomationView = automationsPlugin.view("automation");

/** What a run does. `to`: a session, or a captain's place (its captain, whichever session that is then). */
export const Act = union([
	obj({ kind: lit("message"), to: WorkspaceId, toName: str({ max: 200 }), text: str({ min: 1, max: 20_000 }) }),
	obj({ kind: lit("session"), name: str({ min: 1, max: 200 }), brief: str({ min: 1, max: 20_000 }) }),
]);
export type Act = Static<typeof Act>;

const PLAN = {
	when: When,
	act: Act,
	/** Pi was off at its time: run once when it is back, or not at all. */
	missed: oneOf("once", "skip"),
	/** The run before still goes on: skip this one, or run it when that one ends. */
	overlap: oneOf("skip", "wait"),
	/** Tell the person when a run ends. */
	tell: bool(),
};
export const Plan = obj(PLAN);
export type Plan = Static<typeof Plan>;

/** Whose rights it runs with: whoever made it, never whoever changed it since. */
export const Owner = union([
	obj({ kind: lit("person"), person: PersonId }),
	obj({ kind: lit("captain"), session: SessionId, name: str() }),
]);
export type Owner = Static<typeof Owner>;

/** What stands in the way, in a word the page says in the reader's language. */
export const NOTES = [
	"",
	/** The run before still goes on. */
	"previous",
	/** No machine has room now; `text` says more. */
	"room",
	/** Pi was off at its time. */
	"off",
	/** This Pi was a copy, or everything was paused. */
	"held",
	/** Its owner may not do it any more. */
	"access",
	/** Its place or its captain is archived. */
	"archived",
	/** Whom it writes to is gone, or is archived. */
	"gone",
	/** Too many failures in a row. */
	"failures",
	/** A person stopped it. */
	"stopped",
	/** It ended while nobody was told how. */
	"unknown",
] as const;
export const Note = oneOf(...NOTES);
export type Note = Static<typeof Note>;

/**
 * `waiting`: due, and not begun (`note` says why); `starting`: being sent; `running`: its session has it. The rest are
 * ends: `skipped` and `missed` never began.
 */
export const RUN_STATES = ["waiting", "starting", "running", "done", "failed", "stopped", "skipped", "missed"] as const;
export const RunState = oneOf(...RUN_STATES);
export type RunState = Static<typeof RunState>;
export const OPEN_STATES: readonly RunState[] = ["waiting", "starting", "running"];

export const Run = obj({
	id: str(),
	/** When it was due; `null`: tried by hand. */
	due: union([int(), nul()]),
	/** When it began; `null`: it hasn't. */
	at: union([int(), nul()]),
	ended: union([int(), nul()]),
	state: RunState,
	note: Note,
	/** The answer's start, or the failure's words. */
	text: str(),
	session: union([SessionId, nul()]),
});
export type Run = Static<typeof Run>;

/** `stopped`: it paused by itself, and `note` says why. */
export const State = oneOf("on", "paused", "stopped");
export type State = Static<typeof State>;

export const Card = obj({
	...PLAN,
	owner: Owner,
	state: State,
	/** Why it paused by itself. */
	note: Note,
	next: arr(int()),
	runs: arr(Run),
});
export type Card = Static<typeof Card>;

/** What a list shows of an automation, held for every row at once. */
export const AutomationSummary = defineSummary({
	version: 1,
	schema: obj({ next: opt(int()), when: When, owner: Owner, state: State, last: opt(RunState) }),
	fields: ["next"],
});
export type AutomationSummary = Static<(typeof AutomationSummary)["schema"]>;

export const AutomationKind = automationsPlugin.thing("automation", {
	version: 1,
	make: { atLeast: editor, for: "people" },
	state: { card: Card },
	methods: {
		change: method(Plan),
		setOn: method(obj({ on: bool() })),
		tryNow: method(obj({})),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["card"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "change", "setOn", "tryNow"],
			atLeast: editor,
		},
	},
	summary: AutomationSummary,
	/** `captain`: whose it is, from this plugin's server alone. */
	input: obj({ ...PLAN, captain: opt(SessionId) }),
});
export type AutomationId = IdOf<typeof AutomationKind>;

/** The least time between two runs of any automation, whatever is set. */
export const LEAST_MINUTES = 5;
export const Limits = {
	/** The least minutes between two runs of one. */
	minMinutes: int({ min: LEAST_MINUTES, max: 1440 }),
	/** How many failures in a row pause one. */
	maxFailures: int({ min: 1, max: 100 }),
};
export const Desk = obj({
	allPaused: bool(),
	/** This Pi is a copy of another, or was restored: nothing runs until a person says so. */
	held: bool(),
	...Limits,
});
export type Desk = Static<typeof Desk>;

export const DeskKind = automationsPlugin.thing("desk", {
	version: 1,
	state: { desk: Desk },
	methods: {
		pauseAll: method(obj({ on: bool() })),
		confirmHere: method(obj({})),
		setLimits: method(obj({ minMinutes: opt(Limits.minMinutes), maxFailures: opt(Limits.maxFailures) })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["desk"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "pauseAll", "confirmHere", "setLimits"],
			atLeast: editor,
		},
	},
	seed: { name: "Automations", input: {} },
	input: obj({}),
});

/** An automation as its captain's tools show it. */
export const Listed = obj({
	automation: str(),
	name: str(),
	/** Made by this captain: only these can be changed by it. */
	mine: bool(),
	when: When,
	act: Act,
	missed: PLAN.missed,
	overlap: PLAN.overlap,
	state: State,
	note: Note,
	/** The next runs, each as `2026-12-24T09:00-03:00`. */
	next: arr(str()),
	runs: arr(obj({ due: union([str(), nul()]), at: union([str(), nul()]), state: RunState, note: Note, text: str() })),
});
export type Listed = Static<typeof Listed>;

/** Whom a captain's own automation wakes: itself, or a session of its crew. */
export const CaptainAct = union([
	obj({ kind: lit("message"), to: opt(SessionId), text: str({ min: 1, max: 20_000 }) }),
	obj({ kind: lit("session"), name: str({ min: 1, max: 200 }), brief: str({ min: 1, max: 20_000 }) }),
]);

/** For a session's worker alone: the captain's own automations, and how a run it was given ended. */
export const Captaincy = automationsPlugin.remote("captaincy", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	methods: {
		list: method(obj({}), arr(Listed)),
		save: method(
			obj({
				/** Left out: a new one, which needs `name`, `when` and `act`. */
				automation: opt(str()),
				name: opt(str({ min: 1, max: 200 })),
				when: opt(When),
				act: opt(CaptainAct),
				missed: opt(PLAN.missed),
				overlap: opt(PLAN.overlap),
				on: opt(bool()),
			}),
			Listed,
		),
		remove: method(obj({ automation: str() })),
		ended: method(
			obj({ run: str({ max: 200 }), outcome: oneOf("done", "failed", "stopped"), text: str({ max: 4_000 }) }),
		),
	},
});

/** A run's message in a session's transcript. */
export type AutomationRunData = { automation: ThingId; name: string; run: string; text: string };
export const AutomationRun = automationsPlugin.entry<AutomationRunData>("run");

/** What a person is told in their Inbox: they only take note. */
export const Told = automationsPlugin.request("told", {
	version: 1,
	input: obj({
		automation: ThingId,
		place: WorkspaceId,
		name: str(),
		what: oneOf("done", "failed", "stopped", "paused", "waiting"),
		note: Note,
		text: str(),
		session: union([SessionId, nul()]),
	}),
	answer: obj({ seen: lit(true) }),
	answeredBy: { atLeast: viewer },
	title: messages.message("automation"),
	describe: ({ name, what }) => `${name}: ${what}`,
	lasts: 30 * 24 * 60 * 60 * 1000,
});

/** Those at or below a place, the soonest first. */
export const Automations = automationsPlugin.selection("automations", {
	kinds: [AutomationKind],
	depth: "below",
	sort: [{ by: "summary", field: "next", dir: "asc" }],
});
/** Those that ask for a look: paused by themselves, failed, or long waiting for room. */
export const Troubled = automationsPlugin.selection("troubled", {
	kinds: [AutomationKind],
	depth: "below",
	where: attention("failed", "needs-you"),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
/** When the person last opened one: a failure they have seen asks for nothing more. */
export const SeenAt = automationsPlugin.mark("seen-at", int({ min: 0 }), 0, { rises: true });
/** Those of one captain. */
export const AutomationsHere = automationsPlugin.selection("automations-here", {
	kinds: [AutomationKind],
	depth: "here",
	sort: [{ by: "summary", field: "next", dir: "asc" }],
});
/** Whom a message may go to: captains by their place, and sessions. */
export const Targets = automationsPlugin.selection("targets", {
	kinds: [CaptainPlace, SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

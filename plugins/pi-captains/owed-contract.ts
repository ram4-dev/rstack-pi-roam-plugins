// The flock's reports nobody saw to yet: each is kept from the moment its run ended until its collie says what became
// of it, and told again meanwhile.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Session,
	SessionId,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";

/** How long until what nobody saw to is told again, in minutes, and until its owner hears of it; 0: never. */
export const DEFAULT_EVERY = 10;
export const DEFAULT_LATE = 60;
/** How long a session at work may show nothing new, in minutes; 0: any time. */
export const DEFAULT_SILENT = 60;
export const EVERY = [0, 5, DEFAULT_EVERY, 20, 30, 60] as const;
export const LATE = [0, 30, DEFAULT_LATE, 120, 240] as const;
export const SILENT = [0, 30, DEFAULT_SILENT, 120, 240] as const;
const NOTE_MAX = 500;

/** As `Outcome` in `contract.ts`, which reads this file. */
const Ended = oneOf("answered", "failed", "stopped");
/** `open`: the collie owes an answer; else what it waits for. */
export const OWED_STATES = ["open", "owner", "session", "date"] as const;

const OWED = {
	/** The run it is the report of. */
	run: str(),
	session: SessionId,
	name: str(),
	outcome: Ended,
	at: EpochMs,
	/** Its first lines. */
	start: str(),
	state: oneOf(...OWED_STATES),
	/** The collie's own words of what it did or waits for. */
	note: str(),
	/** Since when it is in this state. */
	since: EpochMs,
	/** The session it waits for, and when it comes back. */
	on: union([SessionId, nul()]),
	until: union([EpochMs, nul()]),
	/**
	 * Its collie never had it, and it ends as this once it has: a newer one of its session came, or its session left the
	 * flock or was released. `null`: the newest of its session, which the collie has to see to.
	 */
	after: union([oneOf("replaced", "gone", "released"), nul()]),
};
export const OwedShown = obj(OWED);
export type OwedShown = Static<typeof OwedShown>;

export const OwedKept = obj({
	...OWED,
	/** All that was to go to the collie, until Pi says it got it; `ready`: with what others add to it. */
	full: union([str(), nul()]),
	ready: bool(),
	/** When Pi placed it in the collie's conversation. */
	got: union([EpochMs, nul()]),
	/** The messages it went with and Pi has not placed yet, by their request ids; `sent`: Pi took it. */
	carriers: arr(obj({ id: str(), sent: bool() })),
	/** How often it was told again, and when last. */
	times: int(),
	last: EpochMs,
	/** It came back by itself: told as soon as the collie rests. */
	soon: bool(),
});
export type OwedKept = Static<typeof OwedKept>;

/**
 * How one ended: the collie said so (`done`), wrote to its session (`told`) or released it; a newer report took its
 * place; its session left the flock (`gone`); a person marked it.
 */
export const OwedPast = obj({
	run: str(),
	session: SessionId,
	name: str(),
	outcome: Ended,
	at: EpochMs,
	start: str(),
	how: oneOf("done", "told", "released", "replaced", "gone", "person"),
	note: str(),
	closedAt: EpochMs,
});
export type OwedPast = Static<typeof OwedPast>;

export const OwedAll = obj({
	/** In minutes. */
	every: int(),
	late: int(),
	/** The oldest first; of each session one at most with no `after`. */
	rows: arr(OwedKept),
	past: arr(OwedPast),
	/** The runs its owner was told of: while one of them is left, no other alert. */
	warned: arr(str()),
	/** Other messages of this plugin that a stopped collie gets once somebody wrote to it, by their request ids. */
	held: arr(obj({ id: str(), text: str() })),
});
export type OwedAll = Static<typeof OwedAll>;
export const EMPTY_OWED: OwedAll = {
	every: DEFAULT_EVERY,
	late: DEFAULT_LATE,
	rows: [],
	past: [],
	warned: [],
	held: [],
};

/** What the panel, the Inbox and the collie read. */
export const Owed = obj({ every: int(), late: int(), silent: int(), lift: bool(), rows: arr(OwedShown) });
export type Owed = Static<typeof Owed>;
export const OwedTimes = obj({
	every: opt(int({ min: 0, max: 24 * 60 })),
	late: opt(int({ min: 0, max: 7 * 24 * 60 })),
	silent: opt(int({ min: 0, max: 7 * 24 * 60 })),
	/** Whether a session whose process fell is started again. */
	lift: opt(bool()),
});

export const Attend = obj({
	session: SessionId,
	state: oneOf("done", "owner", "session", "date"),
	note: str({ min: 1, max: NOTE_MAX }),
	on: opt(SessionId),
	/** ISO 8601, with its offset. */
	until: opt(str({ min: 1, max: 40 })),
});
export type Attend = Static<typeof Attend>;
export const Attended = obj({ session: SessionId, ok: bool(), why: opt(str()) });
export type Attended = Static<typeof Attended>;

/** One collie's, for this server's code. */
export const OwedDesk = captainsPlugin.local("owed-desk", {
	version: 1,
	params: { thing: str() },
	members: {
		/** Does all that is due at `now`; how long until the next, `null`: there is nothing to look after. */
		look: method(obj({ home: WorkspaceId, now: EpochMs }), union([int(), nul()])),
	},
});

/** What Pi says of a message sent to a session; `none`: it knows of no such message. */
const Fate = obj({ id: str(), fate: oneOf("none", "queued", "placed", "dropped"), at: union([EpochMs, nul()]) });
/** Where the messages to a collie are, on its session's worker, which alone knows; for the server. */
export const CollieEar = captainsPlugin.remote("ear", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { fates: method(obj({ ids: arr(str()) }), arr(Fate)) },
});

/** Told once to a collie's owner: its flock's reports wait and it doesn't see to them. */
export const Unattended = captainsPlugin.request("unattended", {
	version: 1,
	input: obj({
		home: WorkspaceId,
		collie: SessionId,
		name: str(),
		/** What the collie was doing. */
		doing: oneOf("working", "idle", "stopped", "failed", "down", "away"),
		since: EpochMs,
		reports: arr(obj({ run: str(), session: SessionId, name: str(), at: EpochMs })),
	}),
	answer: obj({ seen: lit(true) }),
	answeredBy: { atLeast: viewer },
	title: messages.message("unattended"),
	// In no language: the form says it in the reader's.
	describe: ({ name, reports }) => `${name} (${reports.length})`,
	lasts: 7 * 24 * 60 * 60 * 1000,
});

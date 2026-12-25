// What a captain's board keeps of the pull requests its flock opened and GitHub merged, so an issue whose work went in
// closes by itself and the captain hears of it once. In the store of the server alone; the page sees `BoardState`.

import {
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { captainsPlugin } from "./plugin.ts";

/** What the page shows and sets. */
export const BoardState = obj({ on: bool() });

/** A command of the flock's that opened or merged a pull request. `repo`, `number`: `null` where it didn't say. */
export const PullSeen = obj({
	what: oneOf("opened", "merged"),
	repo: union([str({ max: 140 }), nul()]),
	number: union([int({ min: 1 }), nul()]),
});
export type PullSeen = Static<typeof PullSeen>;

/** Why an issue is not closed but asked about. */
export const Doubt = oneOf(
	/** Merged into a branch that is not the repository's main one. */
	"branch",
	/** The pull request names the issue, and doesn't say it closes it. */
	"named",
	/** Its session is on several. */
	"several",
	/** That the session opened it is known by its report alone. */
	"report",
);
export type Doubt = Static<typeof Doubt>;

/** What became of one issue with one merged pull request. No text of GitHub is in it. */
export const BoardNote = obj({
	pull: str(),
	/** `owner/name#number`, or the number of one of the logbook. */
	issue: str(),
	what: oneOf("closed", "wasClosed", "boxes", "pulls", "ask", "failed"),
	doubt: opt(Doubt),
	/** Boxes of its description left unchecked. */
	boxes: int(),
	/** Other pull requests of it that are open. */
	pulls: arr(str()),
	/** The sessions that were on it. */
	sessions: arr(SessionId),
	/** Nothing to wake the captain for: it is told with the next thing it hears. */
	quiet: bool(),
	/** The captain did it itself. */
	own: bool(),
	at: int(),
});
export type BoardNote = Static<typeof BoardNote>;

const PullKept = obj({
	ref: str(),
	session: SessionId,
	how: oneOf("opened", "reported"),
	/** The issues that session was on then. */
	issues: arr(str()),
	at: int(),
});

/** How far a repository was looked at: nothing merged before `from` counts, and up to `since` all was seen to. */
const RepoSeen = obj({
	repo: str(),
	from: int(),
	since: int(),
	seen: arr(obj({ number: int(), at: int() })),
});

const Merge = obj({ repo: union([str(), nul()]), number: union([int(), nul()]), at: int() });

export const BoardKept = obj({
	on: bool(),
	repos: arr(RepoSeen),
	pulls: arr(PullKept),
	/** What the captain itself merged and closed, so it isn't told what it did. */
	merges: arr(Merge),
	closes: arr(str()),
	/** Being closed by the board, and how often it was tried. */
	closing: arr(obj({ issue: str(), tries: int() })),
	notes: arr(BoardNote),
	/** On its way to the captain: sent again after a cut, it is placed once. */
	sending: union([obj({ id: str(), text: str() }), nul()]),
	/** Told with a report, by its run: a report sent again takes the same. */
	told: union([obj({ run: str(), text: str() }), nul()]),
});
export type BoardKept = Static<typeof BoardKept>;

export const EMPTY_BOARD: BoardKept = {
	on: true,
	repos: [],
	pulls: [],
	merges: [],
	closes: [],
	closing: [],
	notes: [],
	sending: null,
	told: null,
};

/** A merged pull request, with what it says of issues reduced to their refs. */
export const Merged = obj({
	repo: str(),
	number: int(),
	at: int(),
	/** Whether it went into the repository's main branch. */
	main: bool(),
	/** The issues GitHub has it close (into another branch: those its words say). */
	closes: arr(str()),
	/** Those it names and doesn't close. */
	names: arr(str()),
});
export type Merged = Static<typeof Merged>;

export const Related = obj({
	issues: arr(obj({ id: str(), doubt: union([Doubt, nul()]) })),
	session: union([SessionId, nul()]),
	quiet: bool(),
	own: bool(),
	/** Other pull requests the flocks opened for each of these issues. */
	others: arr(obj({ issue: str(), pull: str() })),
});
export type Related = Static<typeof Related>;

/** What decides whose work a merged pull request is, of each captain. */
export const BoardFacts = obj({
	on: bool(),
	/** The captain has its session: it can be told. */
	aboard: bool(),
	/** The linked repositories. */
	links: arr(str()),
	work: arr(obj({ issue: str(), session: SessionId })),
	/** The issues of GitHub it made. */
	made: arr(str()),
	pulls: arr(PullKept),
	merges: arr(Merge),
	repos: arr(RepoSeen),
});
export type BoardFacts = Static<typeof BoardFacts>;

/** One captain's board, for this server's code: the clock looks at GitHub and says what was merged. */
export const BoardDesk = captainsPlugin.local("board-desk", {
	version: 1,
	params: { thing: str() },
	members: {
		facts: method(obj({}), BoardFacts),
		/** Looks at `repo` from `at` on. */
		begin: method(obj({ repo: str(), at: int() })),
		/** Closes what can be closed, and keeps what to tell; `false`: GitHub gave no answer, it is asked again. */
		settle: method(obj({ merged: Merged, related: Related }), bool()),
		/** Pull requests with nothing to do; `upTo`: all merged until then was seen to. */
		pass: method(obj({ repo: str(), pulls: arr(obj({ number: int(), at: int() })), upTo: union([int(), nul()]) })),
		/** Tells the captain what waits, once it is time; how long until then, `null` when nothing waits. */
		tell: method(obj({ home: WorkspaceId, now: int(), settled: bool() }), union([int(), nul()])),
	},
});

/** The clock, for this server's code. */
export const BoardClock = captainsPlugin.local("board-clock", {
	version: 1,
	params: {},
	members: {
		/** Looks at every repository now; `settled`: and tells at once, without waiting for more to come. */
		look: method(obj({ settled: bool() })),
	},
});

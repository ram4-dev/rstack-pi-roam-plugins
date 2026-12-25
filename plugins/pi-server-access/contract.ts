// What the owner's page holds. Two objects: the desk, a thing in Pi that gives the bar its entry and the page its
// address, and says nothing; and `Access`, which owners alone hold. No agent holds either, so no agent has a call here.

import {
	admin,
	arr,
	bool,
	int,
	method,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { accessPlugin } from "./plugin.ts";

export const DeskView = accessPlugin.view("desk");
export const DeskKind = accessPlugin.thing("desk", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { read: { label: messages.message("tickRead"), for: "people", gives: ["here"], atLeast: admin } },
	seed: { name: "Server access", input: {} },
	input: obj({}),
});

/** How long a loan lasts. */
export const LOAN_MS = 60 * 60_000;

/** Something that runs on Pi's machine. `id` names it to `end`, and names nothing else once it is gone. */
export const Live = obj({
	id: str(),
	kind: oneOf("command", "terminal", "program"),
	name: str(),
	folder: str(),
	/** Epoch ms; 0: not known. */
	since: int(),
	/** An agent of the session started it, for certain. */
	sure: bool(),
});
export type Live = Static<typeof Live>;

export const AgentRow = obj({
	session: SessionId,
	name: str(),
	/** The name of the place it is in; `""`: Pi itself. */
	place: str(),
	/** Pi's own answer now, never what this plugin believes. */
	may: bool(),
	/** `free`: nobody chose for it. The rest is what was chosen here. */
	chosen: oneOf("free", "given", "lent", "cut"),
	since: int(),
	/** When a loan ends; 0: it is none. */
	until: int(),
	working: bool(),
	/** It is Admin of all of Pi, for good or for a while: what is taken here doesn't bind it. */
	admin: bool(),
	/** It was Admin of all of Pi until it was taken here. */
	wasAdmin: bool(),
	/** It was taken, and what it runs is being ended now. */
	ending: bool(),
	/** Known to run still, of one that may not. */
	left: arr(Live),
	/** The MCP servers it may use that run programs on this machine still. */
	doors: arr(str()),
	/** Why the last try to take it back did not end; `""`: it did. */
	trouble: str(),
});
export type AgentRow = Static<typeof AgentRow>;

export const ACTS = [
	"cut",
	"cutAll",
	"given",
	"lent",
	"loanOver",
	"bornCut",
	"heirCut",
	"heirLent",
	"cutAgain",
	"adminGone",
	"adminBack",
	"restored",
	"newAll",
	"newChosen",
	"ended",
	"mcpOff",
	"mcpOn",
] as const;
export const LogRow = obj({
	id: str(),
	at: int(),
	act: oneOf(...ACTS),
	/** Who; `""`: Pi by itself. */
	who: str(),
	/** The session's name then, or the program's. */
	name: str(),
});
export type LogRow = Static<typeof LogRow>;

export const View = obj({
	ready: bool(),
	/** Whether new sessions may use the machine. */
	newOnes: oneOf("all", "chosen"),
	/** While it is taken from everyone; `at` 0: it is not. The rest is what giving it back would do. */
	everyone: obj({
		at: int(),
		/** Those it was not taken from yet, though it should: they are tried again. */
		missing: arr(str()),
		/** Whether new sessions may use it again then. */
		newOnes: oneOf("all", "chosen"),
		/** Those that administer Pi again then. */
		admins: arr(str()),
		/** Those that were without it before, and stay so. */
		stay: arr(str()),
		/** One had the Admin role lent for a while, which doesn't come back. */
		raised: bool(),
	}),
	agents: arr(AgentRow),
	/** Whether `agents` is surely all of them. */
	whole: bool(),
	/** The MCP servers that are off for as long as one without access could use them. */
	mcpOff: arr(str()),
	/** Programs nobody answers for, which an agent may have left. */
	loose: arr(Live),
	/** Whether this system lets us look at what runs, and at its terminals. */
	seesPrograms: bool(),
	seesTerminals: bool(),
	/** The plugins of this Pi that aren't Pi's own. */
	plugins: arr(str()),
	log: arr(LogRow),
	/** What stands in the way of the whole; `""`: nothing. */
	trouble: str(),
});
export type View = Static<typeof View>;

/** What taking it back from some would stop. */
export const Preview = obj({
	/** Those that work on this machine. */
	here: arr(str()),
	working: arr(str()),
	admins: arr(str()),
	commands: int(),
	terminals: int(),
	programs: arr(str()),
	/** The MCP servers with a program here that are turned off, for everyone. */
	mcp: arr(str()),
	/** Those that may use the machine and that the one asked about could have opened. */
	opened: arr(obj({ session: SessionId, name: str() })),
});
export type Preview = Static<typeof Preview>;

const Sessions = obj({ sessions: arr(SessionId, { max: 5_000 }) });

export const Access = accessPlugin.remote("access", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { view: View },
	methods: {
		/** What taking it back from `sessions` would stop; all that may use the machine when it is empty. */
		preview: method(Sessions, Preview),
		/** `lower`: also takes the Admin role over all of Pi from one that has it, without which nothing is taken. */
		cut: method(obj({ sessions: arr(SessionId, { min: 1, max: 5_000 }), lower: bool() })),
		/** Everyone, and whoever comes after. */
		cutAll: method(obj({ lower: bool() })),
		/** `admin`: also the Admin role that was taken from it here. */
		give: method(obj({ session: SessionId, admin: bool() })),
		/** Undoes `cutAll`: everyone has what they had before it, and nobody else has more. */
		restore: method(obj({})),
		/** To all it was taken from here, and to whoever comes after: as Pi is without this plugin. */
		giveAll: method(obj({})),
		lend: method(obj({ session: SessionId })),
		setNew: method(obj({ newOnes: oneOf("all", "chosen") })),
		end: method(obj({ id: str({ max: 200 }) })),
	},
});

/** For a session's worker alone: whether its agents may ask a person to make them Admin of all of Pi. */
export const Asking = accessPlugin.remote("asking", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	methods: { may: method(obj({ workspace: str({ max: 200 }) }), bool()) },
});

/** On every program a session's agents start here, and on what those leave behind: whose it is. */
export const MARK = "RAM4_PI_SESSION";

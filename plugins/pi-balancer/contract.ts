// The balancer's one thing (`BalancerKind`), seeded in Pi: which machines new sessions may open on, as people set it,
// and the agents' two acts on it: opening a session where there is room, and seeing the machines.

import {
	admin,
	arr,
	bool,
	int,
	lit,
	map,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	TypedPath,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { balancerPlugin } from "./plugin.ts";

/** What a session is for. An architect goes where workers go and takes no place. */
export const ROLES = ["worker", "verifier", "validation", "architect"] as const;
export const Role = oneOf(...ROLES);
export type Role = Static<typeof Role>;
/** The roles a machine is given: an architect needs a worker's. */
export const MACHINE_ROLES = ["worker", "verifier", "validation"] as const;
export const MachineRole = oneOf(...MACHINE_ROLES);
export type MachineRole = Static<typeof MachineRole>;

export const COMPLEXITIES = ["low", "medium", "high"] as const;
export const Complexity = oneOf(...COMPLEXITIES);
export type Complexity = Static<typeof Complexity>;

export const PRIORITIES = ["high", "normal", "last"] as const;
export const Priority = oneOf(...PRIORITIES);
export type Priority = Static<typeof Priority>;

/** `off`: not let in yet, as every new machine; `never`: excluded, also under any other name it has in this Pi. */
export const RECEIVES = ["off", "on", "never"] as const;
export const Receives = oneOf(...RECEIVES);
export type Receives = Static<typeof Receives>;

const Limit = union([num({ min: 0, max: 1_000_000 }), nul()]);
const RULE_V1 = {
	receives: Receives,
	/** Keeps what it has, takes no more. */
	paused: bool(),
	priority: Priority,
	/** Sessions at work at once; `null`: no limit. */
	maxSessions: union([int({ min: 1, max: 1_000 }), nul()]),
	roles: arr(MachineRole),
	/** What must stay free, in GB of 1024³ bytes. */
	minRamGb: Limit,
	minDiskGb: Limit,
	/** The most CPU in use, in percent, to take another. */
	maxCpuPercent: union([int({ min: 1, max: 100 }), nul()]),
};
const RULE = {
	...RULE_V1,
	/** `auto`: from its cores and memory (`limits.ts`). */
	maxSessions: union([int({ min: 1, max: 1_000 }), lit("auto"), nul()]),
	/** Takes no more while its CPU or memory has been short for the last minute. */
	brake: bool(),
};
const RuleV1 = obj(RULE_V1);
/** What people set for one machine. */
export const MachineRule = obj(RULE);
export type MachineRule = Static<typeof MachineRule>;

/** `owner/name`; the case is ignored. */
export const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const Repo = str({ min: 3, max: 200 });
/** The only machines a repo uses, each with the highest complexity it takes there. */
export const RepoRule = obj({ repo: Repo, machines: map(Complexity) });
export type RepoRule = Static<typeof RepoRule>;

const CONFIG = {
	/** A verifier goes to another machine than its worker. */
	separateVerifier: bool(),
	repos: arr(RepoRule),
};
/** Before `auto` and the brake (0.1). */
export const ConfigV1 = obj({ machines: map(RuleV1), ...CONFIG });
export type ConfigV1 = Static<typeof ConfigV1>;
export const Config = obj({
	/** By machine id; one that isn't here is `NEW_MACHINE`. */
	machines: map(MachineRule),
	...CONFIG,
});
export type Config = Static<typeof Config>;

export const NEW_MACHINE: MachineRule = {
	receives: "off",
	paused: false,
	priority: "normal",
	maxSessions: "auto",
	roles: [...MACHINE_ROLES],
	minRamGb: 1.5,
	minDiskGb: 3,
	maxCpuPercent: null,
	brake: true,
};
/**
 * When a machine isn't used: while all that is set here holds at once; `null`: that one doesn't count. Both `null`: no
 * rule.
 */
export const BUSY = {
	/** More CPU in use than this, in percent. */
	cpuPercent: union([int({ min: 1, max: 100 }), nul()]),
	/** Less RAM available than this, in GB of 1024³ bytes. */
	ramGb: Limit,
};
export const Busy = obj(BUSY);
export type Busy = Static<typeof Busy>;
/** By machine id; one that isn't here has no such rule. */
export const BusyRules = map(Busy);
export type BusyRules = Static<typeof BusyRules>;

export const NO_CONFIG: Config = { machines: {}, separateVerifier: false, repos: [] };

const ImportPreviewV1 = obj({
	path: str(),
	digest: str(),
	machines: arr(obj({ machine: MachineId, name: str(), rule: RuleV1, kept: bool() })),
	unmatched: arr(str()),
	separateVerifier: bool(),
	repos: arr(RepoRule),
});

const Name = str({ min: 1, max: 200 });
/** What decides where a session goes; all optional. */
export const WANTED = {
	role: opt(Role),
	repo: opt(Repo),
	complexity: opt(Complexity),
	/** For a verifier: where its worker ran, an id or a name. */
	workerMachine: opt(Name),
};
export const Wanted = obj(WANTED);
export type Wanted = Static<typeof Wanted>;

/** A machine not chosen, and why. */
export const Discarded = obj({ machine: str(), why: str() });
export type Discarded = Static<typeof Discarded>;

export const OPEN = {
	workspace: WorkspaceId,
	name: Name,
	model: opt(ModelChoice),
	shared: opt(bool()),
	/** Only this machine, an id or a name; the rules still hold. */
	machine: opt(Name),
	/** A folder the machine must have; left out: a new empty one. */
	folder: opt(TypedPath),
	...WANTED,
};
export const Opened = union([
	obj({
		opened: oneOf("yes"),
		session: SessionId,
		machine: str(),
		folder: union([str(), nul()]),
		why: str(),
		discarded: arr(Discarded),
	}),
	/** Nothing was made. */
	obj({ opened: oneOf("no"), why: str(), discarded: arr(Discarded) }),
]);
export type Opened = Static<typeof Opened>;

/** What a machine has now: percents in use, GB of 1024³ bytes. */
const MEASURED = {
	cores: int(),
	cpuPercent: num(),
	/** Available without swapping, not just unused. */
	ramGb: num(),
	ramTotalGb: num(),
	swapUsedGb: num(),
	/** Whether memory ran short in the last minute. */
	memoryPressure: bool(),
	diskGb: num(),
};
const MeasuredV1 = obj(MEASURED);
export const Measured = obj({
	...MEASURED,
	/** What runs and waits per core, over the last minute. */
	loadPerCore: num(),
	/** Linux: the share of the last minute, in percent, some work stood waiting for CPU; `null`: it doesn't tell. */
	cpuWaitPercent: union([num(), nul()]),
});
export type Measured = Static<typeof Measured>;

const NOW = {
	machine: MachineId,
	name: str(),
	/** The other names this same machine has in this Pi. */
	alsoAs: arr(str()),
	/** Sessions working, waiting for an answer, or being opened. */
	sessions: int(),
	/** Why it takes no session now; `null`: it can. */
	why: union([str(), nul()]),
};
const MachineNowV1 = obj({ ...NOW, rule: RuleV1, measured: union([MeasuredV1, nul()]) });
const NOW_V3 = {
	...NOW,
	rule: MachineRule,
	/** How many sessions it takes at once, `auto` worked out; `null`: no limit, or not known yet. */
	limit: union([int(), nul()]),
	measured: union([Measured, nul()]),
};
export const MachineNow = obj({
	...NOW_V3,
	/** When it isn't used because it is busy: any one of these is enough; empty: it has no such rule. */
	busy: arr(Busy),
});
export type MachineNow = Static<typeof MachineNow>;

const CHANGE_V1 = {
	receives: opt(RULE_V1.receives),
	paused: opt(RULE_V1.paused),
	priority: opt(RULE_V1.priority),
	maxSessions: opt(RULE_V1.maxSessions),
	roles: opt(RULE_V1.roles),
	minRamGb: opt(RULE_V1.minRamGb),
	minDiskGb: opt(RULE_V1.minDiskGb),
	maxCpuPercent: opt(RULE_V1.maxCpuPercent),
};

const BalancerKindV1 = balancerPlugin.thing("sessions", {
	version: 1,
	state: { config: ConfigV1 },
	methods: {
		/** Changes the fields given of one machine. */
		setMachine: method(
			obj({
				machine: MachineId,
				rule: obj(CHANGE_V1),
			}),
		),
		setSeparateVerifier: method(obj({ on: bool() })),
		/** Sets a repo's machines; `null`: no exception, it uses them all. */
		setRepo: method(obj({ repo: Repo, machines: union([map(Complexity), nul()]) })),
		previewImport: method(obj({}), ImportPreviewV1),
		applyImport: method(obj({ digest: str({ max: 200 }) })),
		/** Opens a session as the calling agents, where there is room. */
		open: method(obj(OPEN), Opened),
		/** The machines the caller may use at `workspace` (its own place when left out), measured now. */
		machines: method(obj({ workspace: opt(WorkspaceId), ...WANTED }), arr(MachineNowV1)),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["config"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setMachine", "setSeparateVerifier", "setRepo", "previewImport", "applyImport"],
			atLeast: admin,
		},
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read", "open", "machines"], atLeast: viewer },
	},
	seed: { name: "Balancer", input: {} },
	input: obj({}),
});

/** Version 2: the machines another one answers for now, off until a person says what they are to do. */
const BalancerKindV2 = BalancerKindV1.evolve((e) =>
	e.addState("changed", arr(MachineId)).changeTick("read", { gives: ["config", "changed"] }),
);

/** What a machine is made of, as it last told: what `auto` comes from. */
export const Hardware = obj({ machine: MachineId, cores: int(), ramTotalGb: num() });
export type Hardware = Static<typeof Hardware>;

const CHANGE = { ...CHANGE_V1, maxSessions: opt(RULE.maxSessions), brake: opt(RULE.brake) };

/** What rstack's file says, as `dispatch.ts` reads it. */
export const DispatchView = obj({
	machines: arr(
		obj({
			name: str(),
			roles: arr(oneOf("captain", "worker", "verifier", "validation")),
			maxSessions: union([int(), nul()]),
		}),
	),
	minRamGb: union([num(), nul()]),
	minDiskGb: union([num(), nul()]),
	separateMachine: bool(),
	repos: arr(obj({ repo: str(), machines: map(Complexity) })),
});
export type DispatchView = Static<typeof DispatchView>;

const FILE = {
	path: str(),
	/** `invalid`, `missing`: what it said last still holds. */
	status: oneOf("ok", "invalid", "missing"),
	problem: union([str(), nul()]),
};
/** rstack's file, once there was one: it decides. */
export const FileView = obj({
	...FILE,
	/** The last valid one; `null`: there never was, so nothing opens. */
	dispatch: union([DispatchView, nul()]),
});
export type FileView = Static<typeof FileView>;

/** `null`: no file, the rules are set in the Settings. */
const FileNow = union([obj({ ...FILE, unmatched: arr(str()) }), nul()]);
const MachinesNowV3 = obj({ file: FileNow, machines: arr(obj(NOW_V3)) });
export const MachinesNow = obj({ file: FileNow, machines: arr(MachineNow) });
export type MachinesNow = Static<typeof MachinesNow>;

/** Version 3: rstack's file decides, a limit worked out from the machine, and the brake. */
const BalancerKindV3 = BalancerKindV2.evolve((e) =>
	e
		/** As people set it here; `governed.ts` puts the file over it. */
		.state("config", Config)
		.addState("hardware", arr(Hardware))
		.addState("file", union([FileView, nul()]))
		.args("setMachine", obj({ machine: MachineId, rule: obj(CHANGE) }))
		/** Once the file is gone: what is set here decides again. */
		.addMethod("forgetFile", obj({}), nul())
		.removeMethod("previewImport")
		.removeMethod("applyImport")
		.result("machines", MachinesNowV3)
		.changeTick("read", { gives: ["config", "changed", "hardware", "file"] })
		.changeTick("edit", { gives: ["read", "setMachine", "setSeparateVerifier", "setRepo", "forgetFile"] }),
);

/** Version 4: whether sessions made with no machine chosen, a person's too, start where there is room. */
const BalancerKindV4 = BalancerKindV3.evolve((e) =>
	e
		.addState("spread", bool())
		.addMethod("setSpread", obj({ on: bool() }), nul())
		.changeTick("read", { gives: ["config", "changed", "hardware", "file", "spread"] })
		.changeTick("edit", {
			gives: ["read", "setMachine", "setSeparateVerifier", "setRepo", "forgetFile", "setSpread"],
		}),
);

/** Version 5: when a machine is too busy to be used, by what a person says of it. */
export const BalancerKindV5 = BalancerKindV4.evolve((e) =>
	e
		.addState("busy", BusyRules)
		/** Replaces a machine's; both `null`: it has none. */
		.addMethod("setBusy", obj({ machine: MachineId, when: Busy }), nul())
		.changeTick("read", { gives: ["config", "changed", "hardware", "file", "spread", "busy"] })
		.changeTick("edit", {
			gives: ["read", "setMachine", "setSeparateVerifier", "setRepo", "forgetFile", "setSpread", "setBusy"],
		}),
);

/** Version 6: agents see and say when a machine is too busy; the rest stays people's. */
export const BalancerKind = BalancerKindV5.evolve((e) =>
	e
		/** An agent's `machine` is an id or a name, among those it sees; a person's, an id. */
		.args("setBusy", obj({ machine: Name, when: Busy }))
		.result("machines", MachinesNow)
		.changeTick("use", { gives: ["read", "open", "machines", "setBusy"] }),
);

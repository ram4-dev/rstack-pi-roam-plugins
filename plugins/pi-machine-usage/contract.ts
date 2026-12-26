// What the page reads: how each machine its reader can see is doing. Figures only: never a path, an address, a process
// or what a machine answered when it failed.
import {
	arr,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { usagePlugin } from "./plugin.ts";

/** A chart's column. */
export const SLOT_MS = 10_000;
/** The small chart's columns: 10 minutes. */
export const RECENT_SLOTS = 60;
/** The detail's: one hour. */
export const HOUR_SLOTS = 360;

/** Percents in use, a column each, the oldest first; `null`: nobody measured then, or it didn't answer. */
const Line = arr(union([int(), nul()]));
export type Line = Static<typeof Line>;

/** What a machine has now, MiB for sizes. */
export const Now = obj({
	/** Percent in use of all its cores; `null`: not known yet. */
	cpu: union([int(), nul()]),
	memoryTotal: int(),
	/** What a program can still get without swapping, not just what nobody uses. */
	memoryLeft: int(),
	/** 0: it has none. */
	swapTotal: int(),
	swapUsed: int(),
	/** What runs and waits, over the last minute; `null`: a container is told its host's. */
	load: union([num(), nul()]),
	/** The disk its home is on; `null`: not told yet, or it doesn't answer. */
	disk: union([obj({ total: int(), left: int() }), nul()]),
	/** Those it may use: a container's part may be less than one. */
	cores: num(),
	/** Epoch ms. */
	startedAt: union([int(), nul()]),
});
export type Now = Static<typeof Now>;

export const MachineUsage = obj({
	machine: MachineId,
	name: str(),
	/** `waiting`: being asked. `off`: it doesn't answer. `cannot`: it answers, but its system can't be measured. */
	state: oneOf("waiting", "on", "off", "cannot"),
	/** When it last answered, or when it was first asked if it never did, epoch ms; 0 unless `off`. */
	since: int(),
	/** Only while `on`: an old figure is never told as today's. */
	now: union([Now, nul()]),
	/** What it is really short of. */
	short: arr(oneOf("memory", "disk")),
	/** The CPU of the last 10 minutes; changes once a column. */
	recent: Line,
});
export type MachineUsage = Static<typeof MachineUsage>;

/** The last hour of one machine, up to `until` (epoch ms). */
export const Hour = obj({ until: int(), cpu: Line, memory: Line });
export type Hour = Static<typeof Hour>;

/** The machines its reader sees at `workspace`; they are measured only while someone holds this. */
export const Usage = usagePlugin.remote(
	"usage",
	{
		version: 1,
		params: { workspace: WorkspaceId },
		hostAddress: () => Server(),
		admission: obj({}),
		state: { machines: whileFollowed(arr(MachineUsage)) },
		methods: {
			hour: method(obj({ machine: MachineId }), Hour),
			/** The sessions at work there now, of those the reader sees. */
			sessions: method(obj({ machine: MachineId }), int()),
		},
	},
	// Holding it is what measures: a page that stops looking lets go at once.
	{ linger: false },
);

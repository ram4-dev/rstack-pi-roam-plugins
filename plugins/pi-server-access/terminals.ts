// What this plugin takes from Pi's terminals (`pi.terminals`), copied by name and version because no entry of Pi's API
// exports it: every terminal this Pi keeps on a machine, whichever session it is of. On a Pi where it is another, the
// page says that it can't see terminals.

import {
	bool,
	Caller,
	EpochMs,
	FolderPath,
	int,
	listOf,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	plugin,
	Server,
	SessionId,
	str,
	TypedPath,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Location } from "@earendil-works/pi-roam/v1/harness";

const KeptId = str({ min: 1, max: 200 });
const TerminalRow = obj({
	kept: KeptId,
	owner: union([
		obj({ kind: lit("session"), session: SessionId, live: bool() }),
		/** No session of this Pi has it any more. */
		obj({ kind: lit("lost") }),
	]),
	number: opt(int({ min: 1 })),
	name: str(),
	folder: opt(FolderPath),
	startedAt: EpochMs,
	/** `null`: it runs. */
	exitCode: union([int(), nul()]),
});

export const MachineTerminals = plugin("pi.terminals").remote("machine-terminals", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { terminals: listOf(TerminalRow) },
	methods: { kill: method(obj({ kept: KeptId })) },
});

/** A session's own terminals, whole as Pi has it: Chord takes no part of a contract. Only who opened each is read. */
const TerminalId = str({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" });
const Name = str({ min: 1, max: 60, pattern: "^[^\\n\\r]+$" });
const SIZE = { cols: int({ min: 1, max: 1000 }), rows: int({ min: 1, max: 1000 }) };
const color = int({ min: 0, max: 0xffffff });
export const SessionTerminals = plugin("pi.terminals").remote("terminals", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		terminals: listOf(
			obj({
				terminal: TerminalId,
				number: int({ min: 1 }),
				name: str(),
				location: Location,
				opener: Caller,
				openedAt: EpochMs,
				run: union([
					obj({ kind: lit("running") }),
					obj({ kind: lit("ended"), at: EpochMs, exitCode: union([int(), nul()]) }),
				]),
			}),
		),
		screens: listOf(obj({ terminal: TerminalId, title: str(), reachable: bool(), outputAt: EpochMs })),
	},
	methods: {
		open: method(
			obj({
				at: obj({ machine: MachineId, folder: opt(TypedPath) }),
				name: opt(Name),
				size: obj(SIZE),
				scheme: opt(oneOf("light", "dark")),
			}),
			obj({ terminal: TerminalId }),
		),
		attach: method(obj({ terminal: TerminalId }), obj({ url: str() })),
		close: method(
			obj({ terminal: TerminalId, force: opt(bool()) }),
			union([obj({ kind: lit("closed") }), obj({ kind: lit("busy"), program: str() })]),
		),
		rename: method(obj({ terminal: TerminalId, name: union([Name, lit("")]) })),
		resize: method(
			obj({
				terminal: TerminalId,
				...SIZE,
				by: union([obj({ kind: lit("drive"), drive: int({ min: 1 }) }), obj({ kind: lit("fit") })]),
			}),
		),
		theme: method(obj({ terminal: TerminalId, foreground: color, background: color })),
	},
});

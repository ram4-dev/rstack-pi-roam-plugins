// What this plugin takes from Pi's terminals (`pi.terminals`), copied by name and version because no entry of Pi's API
// exports it: every terminal this Pi keeps on a machine, whichever session it is of. On a Pi where it is another, the
// page says that it can't see terminals.

import {
	bool,
	EpochMs,
	FolderPath,
	int,
	listOf,
	lit,
	method,
	nul,
	obj,
	opt,
	plugin,
	Server,
	SessionId,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";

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

// What must outlive a restart: the places held for sessions being opened, the sessions that take none (captains and
// architects), and who each machine last said it is. A machine's id in Pi may come to stand for another machine (a Pi
// restored on another computer: its This device), so what is stored of one only tells that it changed: it never makes
// two machines one.

import {
	arr,
	bool,
	EpochMs,
	epochNow,
	type FacetHost,
	int,
	lit,
	method,
	num,
	obj,
	oneOf,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type FileView, Hardware } from "./contract.ts";
import { isAnother } from "./measure.ts";
import { balancerPlugin } from "./plugin.ts";

/** A place kept for a session being opened: `session` once it is made, `""` before. */
export const Hold = obj({ id: str(), machine: MachineId, session: union([SessionId, lit("")]), at: EpochMs });

const HoldTable = balancerPlugin.table("holds", {
	version: 1,
	columns: { id: str(), machine: str<MachineId>(), session: str(), at: EpochMs },
	key: ["id"],
});
const LeadTable = balancerPlugin.table("leads", { version: 1, columns: { session: SessionId }, key: ["session"] });
const IdentityTable = balancerPlugin.table("identities", {
	version: 1,
	columns: { machine: str<MachineId>(), identity: str() },
	key: ["machine"],
});

/** Machines set by a person that another machine answers for now, until a person sets them again. */
const ChangeTable = balancerPlugin.table("changes", {
	version: 1,
	columns: { machine: str<MachineId>(), at: EpochMs },
	key: ["machine"],
});

/** rstack's file, one row once there was one (`id` is always the same): `last`, its last valid text, `""` for none. */
const FileTable = balancerPlugin.table("file", {
	version: 1,
	columns: { id: str(), path: str(), last: str(), status: str<FileStatus>(), problem: str() },
	key: ["id"],
});
const THE_FILE = "dispatch";
type FileStatus = FileView["status"];
const FileRow = obj({ path: str(), last: str(), status: oneOf("ok", "invalid", "missing"), problem: str() });

/** What each machine is made of, as it last told: the Settings show the limit that comes from it. */
const HardwareTable = balancerPlugin.table("hardware", {
	version: 1,
	columns: { machine: str<MachineId>(), cores: int(), ramTotalGb: num() },
	key: ["machine"],
});

/** `""`: it answered, with no identity to tell. */
const Identity = obj({ machine: MachineId, identity: str() });

export const BalancerStore = balancerPlugin.local("store", {
	version: 3,
	params: {},
	members: {
		all: method(obj({}), obj({ holds: arr(Hold), leads: arr(SessionId), changed: arr(MachineId) })),
		/** The machines another one answers for now, live. */
		changes: queries(MachineId, { all: obj({}) }),
		/** Keeps a place on `machine` from now. */
		hold: method(obj({ id: str(), machine: MachineId })),
		/** The session `id`'s place was kept for is made; `lead`: it takes none. */
		made: method(obj({ id: str(), session: SessionId })),
		drop: method(obj({ ids: arr(str()) })),
		lead: method(obj({ session: SessionId })),
		/**
		 * Notes who each machine says it is. One that is another machine than before loses the places held on it, and is
		 * `changed` when a person had set it (`set`).
		 */
		confirm: method(obj({ told: arr(Identity), set: arr(MachineId), hardware: arr(Hardware) })),
		file: queries(FileRow, { all: obj({}) }),
		/** What reading the file gave; one missing that never was there, nor `named` by RSTACK_DISPATCH, is no file. */
		noteFile: method(
			obj({
				path: str(),
				named: bool(),
				read: union([
					obj({ kind: lit("ok"), text: str() }),
					obj({ kind: lit("invalid"), problem: str() }),
					obj({ kind: lit("missing") }),
				]),
			}),
		),
		forgetFile: method(obj({})),
		hardware: queries(Hardware, { all: obj({}) }),
		/** A person said what these are to do. */
		settle: method(obj({ machines: arr(MachineId) })),
		/** A session deleted for good. */
		forget: method(obj({ session: SessionId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(BalancerStore, (_params, self) => {
		const holds = self.table(HoldTable);
		const leads = self.table(LeadTable);
		const identities = self.table(IdentityTable);
		const changes = self.table(ChangeTable);
		const hardware = self.table(HardwareTable);
		const files = self.table(FileTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all = { holds: [], leads: [], changed: [] } as {
						holds: { id: string; machine: MachineId; session: SessionId | ""; at: EpochMs }[];
						leads: SessionId[];
						changed: MachineId[];
					};
					for await (const row of tx.rows(holds, query(HoldTable)))
						all.holds.push({ ...row, session: row.session as SessionId | "" });
					for await (const { session } of tx.rows(leads, query(LeadTable))) all.leads.push(session);
					for await (const { machine } of tx.rows(changes, query(ChangeTable))) all.changed.push(machine);
					return all;
				}, ctx),
			changes: self.queries(
				changes,
				{ map: ({ machine }) => machine, reads: ["machine"] },
				{ all: (_args: Record<never, never>) => query(ChangeTable) },
			),
			file: self.queries(
				files,
				{
					map: ({ path, last, status, problem }) => ({ path, last, status, problem }),
					reads: ["path", "last", "status", "problem"],
				},
				{ all: (_args: Record<never, never>) => query(FileTable) },
			),
			noteFile: ({ path, named, read }, ctx) =>
				self.tx(async (tx) => {
					const before = await tx.get(files, { id: THE_FILE });
					if (read.kind === "missing" && before === undefined && !named) return null;
					const next = {
						id: THE_FILE,
						path,
						// What it said last holds until it says something else that is valid.
						last: read.kind === "ok" ? read.text : (before?.last ?? ""),
						status: read.kind,
						problem: read.kind === "invalid" ? read.problem : "",
					};
					if (
						before?.path !== next.path ||
						before.last !== next.last ||
						before.status !== next.status ||
						before.problem !== next.problem
					)
						tx.put(files, next);
					return null;
				}, ctx),
			forgetFile: (_args, ctx) =>
				self.tx(async (tx) => {
					tx.delete(files, { id: THE_FILE });
					return null;
				}, ctx),
			hardware: self.queries(
				hardware,
				{ map: (row) => row, reads: ["machine", "cores", "ramTotalGb"] },
				{ all: (_args: Record<never, never>) => query(HardwareTable) },
			),
			hold: ({ id, machine }, ctx) =>
				self.tx(async (tx) => {
					tx.put(holds, { id, machine, session: "", at: epochNow() });
					return null;
				}, ctx),
			made: ({ id, session }, ctx) =>
				self.tx(async (tx) => {
					tx.update(holds, { id }, { session });
					return null;
				}, ctx),
			drop: ({ ids }, ctx) =>
				self.tx(async (tx) => {
					for (const id of ids) tx.delete(holds, { id });
					return null;
				}, ctx),
			lead: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.put(leads, { session });
					return null;
				}, ctx),
			confirm: ({ told, set, hardware: made }, ctx) =>
				self.tx(async (tx) => {
					for (const row of made) {
						const before = await tx.get(hardware, { machine: row.machine });
						if (before?.cores !== row.cores || before.ramTotalGb !== row.ramTotalGb) tx.put(hardware, row);
					}
					for (const { machine, identity } of told) {
						const before = await tx.get(identities, { machine });
						if (before?.identity === identity) continue;
						tx.put(identities, { machine, identity });
						if (before === undefined || !isAnother(before.identity, identity)) continue;
						if (set.includes(machine)) tx.put(changes, { machine, at: epochNow() });
						for await (const hold of tx.rows(holds, query(HoldTable)))
							if (hold.machine === machine) tx.delete(holds, { id: hold.id });
					}
					return null;
				}, ctx),
			settle: ({ machines }, ctx) =>
				self.tx(async (tx) => {
					for (const machine of machines) tx.delete(changes, { machine });
					return null;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(leads, { session });
					return null;
				}, ctx),
		};
	});
}

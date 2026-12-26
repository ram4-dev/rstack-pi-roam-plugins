// The flock's sessions that wait for a machine, as the logbook shows them. The balancer keeps their order; this is what
// it last said of each.

import {
	arr,
	EpochMs,
	int,
	lit,
	nul,
	num,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";

export const WaitingId = str({ min: 1, max: 300 });
/** `place`: 1 for the next; `why`: what is missing on each machine. */
const QUEUED = { id: WaitingId, place: int(), why: str() };
export const Queued = obj(QUEUED);
export type InQueue = Static<typeof Queued>;
export const Waiting = obj({ ...QUEUED, name: str(), issue: union([str(), nul()]), at: EpochMs });
export type Waiting = Static<typeof Waiting>;
export const Waitings = arr(Waiting);

/** What `start` may ask besides, of a balancer that has a queue. */
export const ROOM_ASKED = {
	/** What its work will need, in GB: its machine is one it fits in, and keeps it for it. */
	ramGb: opt(num({ min: 0, max: 10_000 })),
	priority: opt(oneOf("normal", "high")),
};
/** Either it is open, or it waits and nothing was made yet. */
export const StartedOrWaits = obj({
	session: opt(SessionId),
	placed: opt(obj({ machine: str(), why: str(), discarded: arr(obj({ machine: str(), why: str() })) })),
	queued: opt(Queued),
});
export type StartedOrWaits = Static<typeof StartedOrWaits>;

/** What the balancer tells of one that waits; the server's alone. */
export const WaitingNews = obj({
	id: WaitingId,
	news: union([
		obj({ kind: lit("granted") }),
		obj({ kind: lit("moved"), place: int(), why: str() }),
		obj({ kind: lit("ended"), how: oneOf("expired", "cancelled", "refused"), why: str() }),
	]),
});

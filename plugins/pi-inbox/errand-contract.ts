// Asking an agent to see to something of the Inbox. For people alone: an agent gets a copy of what its person gave it,
// as an input of theirs, and no way in here.

import {
	arr,
	bool,
	type Ctx,
	int,
	method,
	obj,
	oneOf,
	opt,
	type PersonId,
	type PiRoamPrincipal,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import { inboxPlugin } from "./plugin.ts";

/** `starting`: it is being given; `stopped`: whoever had it was stopped, or is gone, and said nothing. */
export const ERRAND_STATES = ["starting", "working", "answered", "failed", "stopped"] as const;
const About = { source: str({ min: 1, max: 40 }), conversation: str({ min: 1, max: 2_000 }) };
export const Whom = obj({ to: oneOf("new", "session", "collie"), id: str({ max: 200 }), name: str({ max: 400 }) });
export type Whom = Static<typeof Whom>;
/** What is kept of one: who has it and how it goes. Of what it is about, only who and what, as its row says. */
export const ERRAND = {
	...{ id: str({ min: 1, max: 80 }), ...About, session: str(), name: str() },
	...{ who: str(), subject: str(), draft: bool(), state: oneOf(...ERRAND_STATES) },
	/** When it was given, and when it was answered, failed or was stopped (0: not yet). */
	...{ at: int(), ended: int() },
	/** The person saw how it ended: it asks for nothing more. */
	seen: bool(),
};
export const Errand = obj(ERRAND);
export type Errand = Static<typeof Errand>;
export const Asked = obj({
	...{ id: ERRAND.id, ...About, whom: Whom, wants: str({ min: 1, max: 20_000 }), draft: bool() },
	...{ who: str({ max: 400 }), subject: str({ max: 1_000 }) },
	given: obj({ text: str({ max: 60_000 }), link: opt(str({ max: 4_000 })), files: opt(arr(str({ max: 400 }))) }),
});
export type Asked = Static<typeof Asked>;
export const Errands = inboxPlugin.remote("errands", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		mine: obj({
			errands: arr(Errand),
			/** Whom the last of each kind was asked of. */
			last: arr(obj({ source: str(), whom: Whom })),
		}),
	},
	methods: {
		/** The same `id` is one errand, however many times it is asked. */
		give: method(Asked, Errand),
		/** What whoever has it said at the end; `""`: nothing. */
		answer: method(obj({ id: ERRAND.id }), obj({ text: str() })),
		/** The person saw how it ended, or wants it to ask again. */
		see: method(obj({ id: ERRAND.id, seen: bool() })),
	},
});

/** In the transcript, what the person gave: drawn as theirs, with what it is about folded. */
export type ErrandData = { id: string; about: string; wants: string; given: string };
export const ErrandEntry = inboxPlugin.entry<ErrandData>("errand");
/** On the session's worker, for the server alone: how an errand goes there. */
export const Heard = inboxPlugin.remote("heard", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		of: method(
			obj({ id: ERRAND.id }),
			obj({ state: oneOf("waiting", "working", "answered", "ended", "unknown"), text: str() }),
		),
	},
});

type Root = Ctx<PiRoamPrincipal>;
/** Who chooses the machine of a session made for an errand (Balancer), from a copy of this. Without one, Pi's own way. */
export type ErrandPlacer = {
	place(
		asked: { readonly home: WorkspaceId; readonly owner: PersonId; readonly usual: LocationChoiceInput | null },
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Root,
	): Promise<{ readonly session: SessionId } | string | null>;
};
export const ErrandPlacers = inboxPlugin.registry<ErrandPlacer, ErrandPlacer | undefined>("placers", { version: 1 });
/** Whose session is the collie's at a place of Collies, from a copy of this. */
export type ErrandCaptains = {
	captainAt(place: WorkspaceId, root: Root): Promise<{ readonly captain: SessionId } | null>;
};
export const ErrandCaptainsRegistry = inboxPlugin.registry<ErrandCaptains, ErrandCaptains | undefined>("captains", {
	version: 1,
});

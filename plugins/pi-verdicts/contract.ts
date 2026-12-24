// The one thing of the plugin, seeded in Pi: the App it speaks as, and what it said last. The App's key is in Pi's vault
// and goes back to nobody.

import {
	admin,
	arr,
	int,
	method,
	nul,
	obj,
	oneOf,
	type PersonId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { verdictsPlugin } from "./plugin.ts";

export const RESULTS = ["passed", "failed", "waived", "failedBefore", "nowhere", "error"] as const;
export const Said = obj({
	at: int(),
	/** `""`: in none. */
	repo: str(),
	sha: str(),
	result: oneOf(...RESULTS),
	/** What went wrong. */
	note: str(),
	/** Who let it in; `null`: a verifier spoke. */
	by: union([str<PersonId>(), nul()]),
});
export type Said = Static<typeof Said>;

export const Status = obj({
	/** The App's number and its name on GitHub; `null`: none is set up. */
	app: union([obj({ id: int(), slug: str() }), nul()]),
	recent: arr(Said),
});
export type Status = Static<typeof Status>;

export const VerdictsKind = verdictsPlugin.thing("check", {
	version: 1,
	state: { status: Status },
	methods: {
		connect: method(obj({ app: int({ min: 1 }), key: str({ min: 100, max: 10_000 }) })),
		disconnect: method(obj({})),
		/** Lets a pull request in without a verifier, at its commit now: a person's word, said as such on GitHub. */
		waive: method(obj({ pull: str({ min: 5, max: 300 }) }), Said),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["status"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "connect", "disconnect", "waive"],
			atLeast: admin,
		},
	},
	seed: { name: "Verdicts", input: {} },
	input: obj({}),
});

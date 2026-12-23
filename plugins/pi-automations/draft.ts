// What a person typed in the form and hasn't saved: kept in the browser, so changing tabs, going elsewhere or a reload
// loses none of it.

import {
	arr,
	bool,
	checkValue,
	int,
	map,
	nul,
	obj,
	oneOf,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { automationsPlugin } from "./plugin.ts";

export const UNITS = { minutes: 1, hours: 60, days: 1440 } as const;
export type Unit = keyof typeof UNITS;

/** Every kind's fields at once: a change of kind and back loses nothing. */
const Times = obj({
	kind: oneOf("weekly", "every", "once", "cron"),
	zone: str(),
	date: str(),
	time: str(),
	days: arr(int()),
	count: str(),
	unit: oneOf("minutes", "hours", "days"),
	from: int(),
	expression: str(),
});
export type Times = Static<typeof Times>;
export const Draft = obj({
	name: str(),
	times: Times,
	kind: oneOf("message", "session"),
	to: union([obj({ id: WorkspaceId, name: str() }), nul()]),
	text: str(),
	session: str(),
	brief: str(),
	missed: oneOf("once", "skip"),
	overlap: oneOf("skip", "wait"),
	tell: bool(),
});
export type Draft = Static<typeof Draft>;

const Kept = map(Draft);
type Drafts = Readonly<Record<string, Draft>>;
/** By tab, for each place the section is seen from. */
export const Drafts = plugin(automationsPlugin.name).pageSlot<Drafts>("drafts", {
	initial: {},
	stored: {
		version: 1,
		evict: "last",
		parse: (value) => (checkValue(Kept, value) === undefined ? (value as Drafts) : undefined),
	},
});

import { arr, int, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";

/** Many more than there ever are at once: the oldest are let go. */
export const MOST_ASIDE = 500;
const Put = obj({ key: str({ min: 1, max: 400 }), at: int() });
/** One the person put aside: `key`, its service and its id; `at`: a later one asks again (notices.ts). */
export type Put = Static<typeof Put>;
const Rows = obj({ rows: arr(Put) });
/** For ever: a request never comes again. */
export const EVER = Number.MAX_SAFE_INTEGER;
/** What the person put aside of services that don't keep it themselves (`asides`, source.web.ts). */
export const Aside = inboxPlugin.preference<Static<typeof Rows>>("requests-aside", {
	version: 2,
	schema: Rows,
	default: { rows: [] },
	// Of 0.3.0: only requests, by their ids.
	migrate: (old: unknown) => ({
		rows: ((old as { requests?: string[] }).requests ?? []).map((id) => ({ key: `agents ${id}`, at: EVER })),
	}),
});

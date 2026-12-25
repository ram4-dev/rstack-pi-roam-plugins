import { obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";
import { VIEWS } from "./services.ts";

/** The filter the person used last, on all of their pages. Never what they looked for, nor whom. */
const Kept = obj({ view: oneOf(...VIEWS), service: str({ max: 40 }) });
export type Kept = Static<typeof Kept>;
export const Last = inboxPlugin.preference<Kept>("last-filter", {
	version: 1,
	schema: Kept,
	default: { view: "all", service: "" },
});

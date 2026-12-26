import { arr, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";

/** Pi keeps a request for some days: many more than are ever open at once. */
export const MOST_ASIDE = 500;
const Requests = obj({ requests: arr(str({ min: 1, max: 80 })) });
/** What agents ask and the person put aside (aside.ts). */
export const Aside = inboxPlugin.preference<Static<typeof Requests>>("requests-aside", {
	version: 1,
	schema: Requests,
	default: { requests: [] },
});

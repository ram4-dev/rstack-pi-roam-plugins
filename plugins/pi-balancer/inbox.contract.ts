// The contract with the Inbox, for the sessions a person opens from there: a registry it owns, bound by name and version,
// of the same shape as Automations'. Without that plugin the contribution waits unread.

import { plugin } from "@earendil-works/pi-roam/v1";
import type { AutomationPlacer } from "./automations.ts";

export const ErrandPlacers = plugin("ram4.inbox").registry<AutomationPlacer, AutomationPlacer | undefined>("placers", {
	version: 1,
});

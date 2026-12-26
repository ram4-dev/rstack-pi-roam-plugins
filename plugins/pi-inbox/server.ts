import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { DeskKind } from "./contract.ts";
import { Aside } from "./kept.ts";

export default defineFacet((host, self) => {
	self.contribute(Preferences, [Aside]);
	thingServer(host, DeskKind, {
		implement: ({ self: desk }) => {
			const here = desk.writable(true);
			return { here: () => desk.derive([here], ([value]) => value) };
		},
	});
});

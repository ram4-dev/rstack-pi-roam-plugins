import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { DeskKind } from "./contract.ts";
import { Last } from "./last.ts";

export default defineFacet((host, self) => {
	self.contribute(Preferences, [Last]);
	thingServer(host, DeskKind, {
		implement: ({ self: desk }) => {
			const here = desk.writable(true);
			return { here: () => desk.derive([here], ([value]) => value) };
		},
	});
});

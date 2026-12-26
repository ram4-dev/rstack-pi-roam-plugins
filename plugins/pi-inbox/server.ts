import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { CaptainPlaces, DeskKind, Unseen } from "./contract.ts";
import { Aside } from "./kept.ts";
import { serveSorting } from "./sorting.ts";

export default defineFacet((host, self) => {
	serveSelections(host, [Unseen, CaptainPlaces]);
	self.contribute(Preferences, [Aside]);
	serveSorting(host);
	thingServer(host, DeskKind, {
		implement: ({ self: desk }) => {
			const here = desk.writable(true);
			return { here: () => desk.derive([here], ([value]) => value) };
		},
	});
});

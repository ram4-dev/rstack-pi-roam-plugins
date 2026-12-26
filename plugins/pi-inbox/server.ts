import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Askable, CaptainPlaces, DeskKind, Unseen } from "./contract.ts";
import { serveErrands } from "./errands.server.ts";
import { Aside } from "./kept.ts";
import { serveSorting } from "./sorting.ts";

export default defineFacet((host, self) => {
	serveSelections(host, [Unseen, CaptainPlaces, Askable]);
	self.contribute(Preferences, [Aside]);
	serveSorting(host);
	serveErrands(host);
	thingServer(host, DeskKind, {
		implement: ({ self: desk }) => {
			const here = desk.writable(true);
			return { here: () => desk.derive([here], ([value]) => value) };
		},
	});
});

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveForAutomations } from "./automations.ts";
import { serveCaptain } from "./captain.ts";
import { CrewPlacers } from "./contract.server.ts";
import { CaptainSessions, Captains } from "./contract.ts";
import { serveIconLibrary } from "./icon-library.ts";
import { library } from "./library.ts";
import { serveLogbook } from "./logbook.ts";
import { servePosts } from "./posts.ts";

export default defineFacet((host) => {
	serveCaptain(host);
	serveLogbook(host);
	servePosts(host);
	serveForAutomations(host);
	host.serve(CrewPlacers, { compose: ([first]) => first?.value });
	serveIconLibrary(host, () => [...library().values()]);
	serveSelections(host, [Captains, CaptainSessions]);
});

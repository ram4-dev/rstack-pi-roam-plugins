import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveForAutomations } from "./automations.ts";
import { serveBoardClock } from "./board-clock.ts";
import { serveBoardDesk } from "./board-desk.ts";
import { serveCaptain } from "./captain.ts";
import { CrewListeners, CrewPlacers } from "./contract.server.ts";
import { CaptainSessions, Captains } from "./contract.ts";
import { serveFlock } from "./flock.ts";
import { serveIconLibrary } from "./icon-library.ts";
import { emojis, library } from "./library.ts";
import { serveLobby } from "./lobby.ts";
import { serveLogbook } from "./logbook.ts";
import { servePosts } from "./posts.ts";

export default defineFacet((host) => {
	serveCaptain(host);
	serveLogbook(host);
	servePosts(host);
	serveFlock(host);
	serveLobby(host);
	serveBoardDesk(host);
	serveBoardClock(host);
	serveForAutomations(host);
	host.serve(CrewPlacers, { compose: ([first]) => first?.value });
	host.serve(CrewListeners, { compose: (table) => table.map(({ value }) => value) });
	serveIconLibrary(host, () => [...library().values(), ...emojis().values()]);
	serveSelections(host, [Captains, CaptainSessions]);
});

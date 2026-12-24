import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveArchivedSessions } from "./archived.ts";
import { CaptainPlaces, Sleeping, SleepingSessions, SleepUntil, WorkingSessions } from "./contract.ts";

export default defineFacet((host) => {
  serveMarks(host, [Sleeping, SleepUntil]);
  serveSelections(host, [WorkingSessions, SleepingSessions, CaptainPlaces]);
  serveArchivedSessions(host);
});

import {
  attention,
  bool,
  int,
  type KindName,
  marked,
  obj,
  plugin,
  Server,
  whileFollowed,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

export const workingSessions = plugin("r4code.working-sessions");

export const WorkingSessions = workingSessions.selection("active", {
  kinds: [SessionWorkspace],
  depth: "below",
  where: attention("working"),
  sort: [{ by: "touchedAt", dir: "desc" }],
});

/**
 * The captains' places (the Captains plugin's kind, by name: this plugin works without it). Their sessions show in
 * their captain's section, never in Working.
 */
export const CaptainPlaces = workingSessions.selection("captain-places", {
  kinds: [{ name: "ram4.captains.captain" as KindName }],
  depth: "below",
  sort: [{ by: "touchedAt", dir: "desc" }],
});

/** Whether the person put a session to sleep: the Sleep section lists these rows. */
export const Sleeping = workingSessions.mark("sleeping", bool(), false);

/** When a sleeping session wakes (epoch ms); 0 means it is not sleeping. */
export const SleepUntil = workingSessions.mark("sleep-until", int({ min: 0 }), 0);

/** The sessions the person put to sleep, the next one to wake first. */
export const SleepingSessions = workingSessions.selection("sleeping", {
  kinds: [SessionWorkspace],
  depth: "below",
  where: marked(Sleeping, true),
  sort: [{ by: "mark", mark: SleepUntil.name, dir: "asc" }],
});

/**
 * How many archived sessions a restore brings back below `workspace`, for whoever asks: the sessions Pi's Archive lists
 * for them. Archived places count as none, and neither does what is inside one: it comes back with its place.
 */
export const ArchivedSessions = workingSessions.remote("archived-sessions", {
  version: 1,
  params: { workspace: WorkspaceId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: { sessions: whileFollowed(int({ min: 0 })) },
});

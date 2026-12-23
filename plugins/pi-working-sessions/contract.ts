import { attention, bool, int, type KindName, marked, plugin } from "@earendil-works/pi-roam/v1";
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

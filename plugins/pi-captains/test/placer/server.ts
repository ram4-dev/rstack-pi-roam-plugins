import { contribute, defineFacet, forbidden, plugin } from "@earendil-works/pi-roam/v1";

/** What the test says: a folder of this device's to work in, `full`, or `off` (not set up). */
type Says = { folder: string; machine: string } | "full" | "off" | "queue";
const shared = globalThis as { captainsTestPlacer?: { says: Says; asked: unknown[] } };
type Placer = {
	place(asked: unknown, make: (location: unknown) => Promise<unknown>): Promise<unknown>;
};

type Queue = { place(asked: unknown): Promise<unknown>; cancel(ticket: string): Promise<void> };

export default defineFacet((host) => {
	contribute(host, plugin("ram4.test-placer").id("placer"), (self) => {
		self.contribute(plugin("ram4.captains").registry<Placer, Placer | undefined>("crew-placer", { version: 1 }), {
			place: async (asked, make) => {
				const { says, asked: all } = shared.captainsTestPlacer!;
				all.push(asked);
				if (says === "off") return null;
				if (says === "full") throw forbidden("no machine can take it now");
				await make({ kind: "folder", location: says });
				return { machine: "Chosen", why: "it was free", discarded: [{ machine: "Other", why: "excluded" }] };
			},
		});
		self.contribute(plugin("ram4.captains").registry<Queue, Queue | undefined>("crew-queue", { version: 1 }), {
			place: async () =>
				shared.captainsTestPlacer!.says === "queue" ? { queued: { place: 1, why: "no room" } } : null,
			cancel: async () => {},
		});
	});
});

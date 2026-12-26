// What a plugin whose sessions wait here plugs into: with a session's turn come, the balancer tells it, and it asks
// again with the same ticket to make it there. Such a plugin copies this file: the registry's name and version bind
// them. With no balancer here nobody reads what it contributes.

import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { balancerPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

/** How one stopped waiting with nothing made: a day went by, a person cancelled it, or it can't open any more. */
export type WaitEnd = "expired" | "cancelled" | "refused";

export type Waiter = {
	/** The plugin's name, as it asked with. */
	readonly origin: string;
	/**
	 * The session of `ticket` has a machine, kept for it for two minutes: `place` with that ticket now makes it there.
	 * Told again after a restart until it does. Rejecting gives the machine back, and it waits on.
	 */
	granted(ticket: string, root: Root): Promise<void>;
	/** It waits no more. Told again after a restart in the middle of it: whoever hears it acts once. */
	ended(ticket: string, how: WaitEnd, why: string, root: Root): Promise<void>;
	/** Its place in the queue, 1 for the next, or what it waits for changed. */
	moved?(ticket: string, now: { readonly place: number; readonly why: string }, root: Root): Promise<void>;
};

/** Contributors: whoever has sessions waiting here; consumer: the balancer's queue. */
export const Waiters = balancerPlugin.registry<Waiter, readonly Waiter[]>("waiters", { version: 1 });

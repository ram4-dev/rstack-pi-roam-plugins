// The tools Captains lets another plugin give its captains (its `contract.worker.ts`), copied: bound by name and version.

import type { HarnessTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { captainsPlugin } from "./captains.ts";

export type CaptainToolSet = {
	/** What they are for, after "Lead your crew: …" where an agent sees which tools there are. */
	readonly about: string;
	/** A line of the captain's instructions, saying when to use them. */
	readonly prompt: string;
	/** `named`: the full name of a kebab-case verb. */
	readonly tools: (named: (verb: string) => string) => readonly HarnessTool[];
};

export const CaptainToolSets = captainsPlugin.registry<CaptainToolSet, readonly CaptainToolSet[]>("captain-tools", {
	version: 1,
});

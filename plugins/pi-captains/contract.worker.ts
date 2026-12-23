// Tools another plugin gives captains, and captains alone: they come with the captain's own, under its namespace. A
// plugin copies this file: the registry's name and version bind them.

import type { HarnessTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { captainsPlugin } from "./plugin.ts";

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

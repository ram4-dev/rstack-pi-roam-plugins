// What this plugin asks of others on the server, each optional. A message plugin contributes a `Source`, and Captains
// says who is captain where, from a copy of this file: the registries' names and versions bind them.

import type { Ctx, PersonId, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { accessPlugin } from "./plugin.ts";

/** What of a source can be read: `scope` is its own word for it, and means nothing without its person. */
export type SourceScope = { readonly scope: string; readonly name: string; readonly account: string };
export type SourceMessage = {
	readonly who: string;
	readonly at: number;
	readonly text: string;
	readonly unread: boolean;
	/** The source's own name for it, for an answer to know which it answers; it isn't told to a model. */
	readonly key?: string;
};

/** Every call names the person whose messages they are: a source answers nothing of anybody else's. */
export type Source = {
	/** Short and fixed: it is kept with each access. */
	readonly id: string;
	/** What people call it. */
	readonly name: string;
	/** The folders, labels or channels that can be opened as a whole. */
	scopes(person: PersonId): Promise<readonly SourceScope[]>;
	/** One of those, or a single conversation; `undefined`: not that person's, or gone. */
	describe(person: PersonId, scope: string): Promise<SourceScope | undefined>;
	/** The newest `limit`, oldest first; `before`: nothing newer. `left`: how many it left out. */
	read(
		person: PersonId,
		scope: string,
		asked: { readonly unread: boolean; readonly before?: number; readonly limit: number },
	): Promise<{ readonly messages: readonly SourceMessage[]; readonly left: number }>;
	/** With it a person can send a draft from here; `to` says who it goes out as and where. `once`: the same is one. */
	readonly send?: {
		to(person: PersonId, scope: string): string;
		run(person: PersonId, scope: string, text: string, once: string): Promise<void>;
	};
};
export const Sources = accessPlugin.registry<Source, ReadonlyMap<string, Source>>("sources", { version: 1 });

export type AccessCaptains = {
	/** The captain whose place `place` is; `null`: it is no captain's, or it has none yet. */
	captainAt(
		place: WorkspaceId,
		root: Ctx<PiRoamPrincipal>,
	): Promise<{ readonly captain: SessionId; readonly name: string } | null>;
};
export const Captains = accessPlugin.registry<AccessCaptains, AccessCaptains | undefined>("captains", { version: 1 });

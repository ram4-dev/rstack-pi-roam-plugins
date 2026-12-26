// Mail as agents may read it: through the Agent access plugin alone, which knows whom its person let in. A scope is a
// conversation (`thread:`) or a whole folder or label (`place:`) of one account.

import {
	allow,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	type PersonId,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { Sources } from "./agent-access.contract.ts";
import { Given } from "./contract.ts";
import type { Hub } from "./hub.ts";
import { IncomingSources } from "./inbox.contract.ts";
import { mailPlugin } from "./plugin.ts";
import { parsed, SOURCE } from "./scope.ts";

/** `running`: the hub, once it is there; it throws before. */
export function serveForAgents(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	contribute(host, mailPlugin.id("agents"), (self) => {
		self.contribute(Sources, {
			id: SOURCE,
			name: "Mail",
			scopes: async (person: PersonId) => running().openable(person),
			describe: async (person, scope) => {
				const at = parsed(scope);
				return at === undefined ? undefined : running().described(person, at, scope);
			},
			read: async (person, scope, asked) => running().said(person, parsed(scope)!, asked),
		});
	});
}

/** What a person gives an agent of a conversation of theirs, by their own hand. */
export function serveGiven(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	host.serve(
		Given,
		(_params, principal) => {
			if (principal.kind !== "person") throw forbidden("mail: a person's own");
			return { of: ({ account, thread, whole }) => running().given(principal.person, account, thread, whole) };
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({}) : deny("mail: a person's own")),
			untraced: true,
		},
	);
}

/** What isn't read, for the Inbox to say what needs the person: only while they have it sort (`inbox.contract.ts`). */
export function serveForInbox(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	contribute(host, mailPlugin.id("incoming"), (self) => {
		self.contribute(IncomingSources, {
			id: "mail",
			unread: async (person, since) => running().unreadSince(person, since),
			one: async (person, { message }) => running().unreadOne(person, message),
			known: async (person, who) => running().knows(person, who),
		});
	});
}

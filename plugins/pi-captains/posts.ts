// The role each crew session was started in, apart from the logbooks: one table for every captain, so other server code
// (a balancer's) reads them all at once (`CrewPosts`). A session deleted for good takes its role with it.

import {
	type Admission,
	type Admit,
	allow,
	contribute,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	query,
	SessionId,
	str,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { CrewPosts, type CrewRole, CrewRoles } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";

const PostTable = captainsPlugin.table("posts", {
	version: 1,
	columns: { session: SessionId, role: str<CrewRole>() },
	key: ["session"],
});

/** More sessions than captains ever led: a bound, as a live read needs one. */
const MOST = 10_000;

const PRESENT = allow({});
const NOT_PRESENT: Admission<never> = deny("collies: not present there");
/** Whoever is present at the captain's place, live. */
const admitPresent: Admit<typeof CrewRoles, PiRoamPrincipal> = ({ workspace }, principal, self) =>
	self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) =>
		// `workspace` is the caller's text (an inherited property of the answers object is no row).
		Object.hasOwn(answers, workspace) ? PRESENT : NOT_PRESENT,
	);

export function servePosts(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(CrewPosts, (_params, self) => {
		const table = self.table(PostTable);
		return {
			live: self.queries(
				table,
				{ map: ({ session, role }) => ({ session, role }), reads: ["session", "role"] },
				{ all: (_args: Record<never, never>) => query(PostTable) },
			),
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all = [];
					for await (const row of tx.rows(table, query(PostTable))) all.push(row);
					return all;
				}, ctx),
			put: (post, ctx) =>
				self.tx(async (tx) => {
					tx.put(table, post);
					return null;
				}, ctx),
			drop: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(table, { session });
					return null;
				}, ctx),
		};
	});
	host.serve(
		CrewRoles,
		({ workspace }, _principal, _admitted, self) => {
			const posts = self.liveQuery(self.get(CrewPosts, {}).live.all, {}, { first: MOST });
			// Held as the caller: of the sessions they see there, and of no other captain's.
			const { children } = self.get(Workspace, { workspace });
			return {
				roles: self.derive([posts, children], ([{ rows }, here]) => {
					const sessions = new Set<string>(here.rows.map((each) => each.workspace));
					return rows.filter(({ session }) => sessions.has(session));
				}),
			};
		},
		{ admit: admitPresent },
	);
	contribute(host, captainsPlugin.id("posts-removed"), (self) => {
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(CrewPosts, {})).drop({ session }, ctx);
		});
	});
}

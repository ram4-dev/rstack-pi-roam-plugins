// The role each crew session was started in, apart from the logbooks: one table for every captain, so other server code
// (a balancer's) reads them all at once (`CrewPosts`). A session deleted for good takes its role with it.

import { contribute, type FacetHost, type PiRoamPrincipal, query, SessionId, str } from "@earendil-works/pi-roam/v1";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { CrewPosts, type CrewRole } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";

const PostTable = captainsPlugin.table("posts", {
	version: 1,
	columns: { session: SessionId, role: str<CrewRole>() },
	key: ["session"],
});

export function servePosts(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(CrewPosts, (_params, self) => {
		const table = self.table(PostTable);
		return {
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
	contribute(host, captainsPlugin.id("posts-removed"), (self) => {
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(CrewPosts, {})).drop({ session }, ctx);
		});
	});
}

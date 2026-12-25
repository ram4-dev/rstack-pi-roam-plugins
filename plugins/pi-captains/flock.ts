// What the sidebar draws each session of a flock by, for every captain at once: a few words of its logbook and of the
// roles, computed here, so no page holds every captain's logbook whole.

import {
	type Admission,
	type Admit,
	allow,
	deny,
	type FacetHost,
	type IdOf,
	type PiRoamPrincipal,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";
import { CrewRoles, type FlockFact, FlockFacts, LogbookKind } from "./contract.ts";
import { Books } from "./logbook.ts";
import { factOf } from "./sheep.ts";
import { Copies, Links } from "./tracker.ts";

const READS = allow({});
const NOT_THERE: Admission<never> = deny("collies: no logbook to read there");
/** Whoever may read that logbook at that place, live: what the facts are made of is in it. */
const admitReader: Admit<typeof FlockFacts, PiRoamPrincipal> = ({ workspace, thing }, principal, self) =>
	self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) => {
		// `thing` is the caller's text: an inherited property of the answers is no answer.
		const answer = Object.hasOwn(answers, thing) ? answers[thing] : undefined;
		return answer?.kind === LogbookKind.name && answer.ticks.includes("read") ? READS : NOT_THERE;
	});

export function serveFlock(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		FlockFacts,
		({ workspace, thing }, _principal, _admitted, self) => {
			const logbook = thing as IdOf<typeof LogbookKind>;
			const values = [Books.at(self, logbook), Links.at(self, logbook), Copies.at(self, logbook)] as const;
			const { roles } = self.get(CrewRoles, { workspace });
			// A logbook changes far more often than these: the same facts are the same value, so no page hears of them.
			let last: FlockFact[] = [];
			return {
				facts: self.derive(
					[roles, values[0].value, values[1].value, values[2].value],
					([posts, book, { work }, { repos }]): FlockFact[] => {
						const role = new Map(posts.map((each) => [each.session, each.role]));
						const known = new Set<SessionId>([
							...role.keys(),
							...[...book.issues, ...book.reports, ...work].flatMap(({ session }) => session ?? []),
						]);
						const next = [...known].map((session) =>
							factOf(session, book, { work, repos }, role.get(session) ?? null),
						);
						if (JSON.stringify(next) !== JSON.stringify(last)) last = next;
						return last;
					},
				),
			};
		},
		{ admit: admitReader },
	);
}

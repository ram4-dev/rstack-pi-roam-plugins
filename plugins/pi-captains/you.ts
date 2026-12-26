// Who may do what in a collie's chat with its owner. Whoever reads the logbook reads it. Only the collie's own session
// shows and takes away, none of its flock; only a person who may write to that session answers and says something, never
// an agent. Who they are is always the caller's, and no argument says it.

import {
	type Admission,
	type Admit,
	allow,
	type Ctx,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo, ThingCleanups, ThingRecords } from "@earendil-works/pi-roam/v1/server";
import { type LogbookId, LogbookKind } from "./contract.ts";
import { Books } from "./logbook.ts";
import { captainsPlugin } from "./plugin.ts";
import { You, YouStore } from "./you-contract.ts";
import { inOrder, readPiece } from "./you-pieces.ts";
import { mayWrite } from "./you-post.ts";
import { LIVE, MOST_PIECES, recordOf, serveYouStore } from "./you-store.ts";

const READS = allow({});
const NOT_THERE: Admission<never> = deny("collies: no logbook to read there");
/** Whoever may read that logbook at that place, live. */
const admitReader: Admit<typeof You, PiRoamPrincipal> = ({ workspace, thing }, principal, self) =>
	self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) => {
		// `thing` is the caller's text: an inherited property of the answers is no answer.
		const answer = Object.hasOwn(answers, thing) ? answers[thing] : undefined;
		return answer?.kind === LogbookKind.name && answer.ticks.includes("read") ? READS : NOT_THERE;
	});

export function serveYou(host: FacetHost<PiRoamPrincipal>): void {
	serveYouStore(host);
	host.serve(
		You,
		({ thing: logbook }, principal, _admitted, self) => {
			const store = self.get(YouStore, {});
			const book = Books.at(self, logbook);
			const checkCollie = () => {
				const { captain } = book.value.value;
				if (principal.kind !== "worker" || captain === null || principal.session !== captain)
					throw forbidden("collies: only the collie itself shows its owner something");
			};
			/** Who speaks, and to which session. */
			const speaker = async (ctx: Ctx<PiRoamPrincipal>) => {
				const { captain } = book.value.value;
				if (principal.kind !== "person") throw forbidden("collies: only a person answers a collie here");
				if (captain === null) throw invalid("args", "collies: this collie is not on board yet");
				if (!(await mayWrite(captain, principal.person, ctx)))
					throw forbidden("collies: you may not write to this collie");
				return { logbook, captain, person: principal.person, name: principal.name };
			};
			const waiting = self.liveQuery(store.pieces.waiting, { logbook }, { first: MOST_PIECES });
			const newest = self.liveQuery(store.pieces.newest, { logbook }, { first: LIVE });
			const talk = self.liveQuery(store.talk.newest, { logbook }, { first: LIVE });
			return {
				pieces: self.derive([waiting, newest], ([all, some]) => {
					const waits = new Set(all.rows.map(({ piece }) => piece.id));
					return inOrder([...all.rows, ...some.rows.filter(({ piece }) => !waits.has(piece.id))]);
				}),
				talk: self.derive([talk], ([{ rows }]) => rows),
				pastPieces: (past, ctx) => store.pastPieces({ logbook, past }, ctx),
				pastTalk: (past, ctx) => store.pastTalk({ logbook, past }, ctx),
				show: async ({ piece: given }, ctx) => {
					checkCollie();
					const read = readPiece(given);
					if ("wrong" in read)
						throw invalid("args", `Not shown. Fix this and call again:\n${read.wrong.join("\n")}`);
					const { piece, about } = read;
					if (about === undefined) return store.show({ logbook, piece }, ctx);
					await store.reply({ logbook, about, piece }, ctx);
					return { answer: null };
				},
				drop: async ({ id }, ctx) => {
					checkCollie();
					return store.drop({ logbook, id }, ctx);
				},
				settle: async (ended, ctx) => {
					checkCollie();
					return store.settle({ logbook, ...ended }, ctx);
				},
				answer: async (given, ctx) => store.answer({ ...given, ...(await speaker(ctx)) }, ctx),
				say: async (given, ctx) => store.say({ ...given, ...(await speaker(ctx)) }, ctx),
				later: async (given, ctx) => {
					await speaker(ctx);
					return store.later({ logbook, ...given }, ctx);
				},
				seen: async (given, ctx) => {
					await speaker(ctx);
					return store.seen({ logbook, ...given }, ctx);
				},
			};
		},
		{ admit: admitReader },
	);
	// Alive while the server is: what was not sent when it stopped goes on as it starts.
	contribute(host, captainsPlugin.id("you-kept"), (self) => {
		const store = self.get(YouStore, {});
		const records = self.get(ThingRecords, {});
		self.contribute(ThingCleanups, {
			owner: captainsPlugin.name,
			retire: async (thing, ctx) => {
				const logbook = thing as LogbookId;
				await store.forget({ logbook }, ctx);
				await records.remove(recordOf(logbook), ctx);
				// A write that ran beside it: from now on each finds the record gone, and clears its own.
				await store.forget({ logbook }, ctx);
			},
		});
	});
}

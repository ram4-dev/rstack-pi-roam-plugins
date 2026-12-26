// Every collie's chat with its owner, as the server keeps it. What a person says is written first and then sent by a
// job that outlives a failure and a restart, in the order they said it. It checks no caller: `you.ts` does.

import {
	and,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	invalid,
	json,
	lt,
	matchesWords,
	nul,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	reportError,
	SessionId,
	sleep,
	str,
	type Tx,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, ThingRecords } from "@earendil-works/pi-roam/v1/server";
import { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { Answer, type Exchange, Piece, type PieceRow, Reply, YouStore } from "./you-contract.ts";
import { CHAT, choicesOf, cut, groupOf, isSameMatter, LIMITS, pieceWords, talkWords } from "./you-pieces.ts";
import { deliver } from "./you-post.ts";

/** What each collie keeps. */
export const MOST_PIECES = 500;
export const MOST_TALK = 1_000;
/** What a holder of the chat gets live, besides all that waits. */
export const LIVE = 50;
const PAGE = 30;
/** The waits before another try to send: doubled from the first up to the longest, for as long as it takes. */
const FIRST_MS = 1_000;
const LONGEST_MS = 60_000;

const Pieces = captainsPlugin.table("you-pieces", {
	version: 1,
	columns: {
		logbook: LogbookId,
		id: str(),
		rev: str(),
		/** It asks its owner something and has no answer. */
		waits: bool(),
		piece: json(Piece, { version: 1 }),
		bornAt: EpochMs,
		changedAt: EpochMs,
		answer: json(union([Answer, nul()]), { version: 1 }),
		seen: bool(),
		later: bool(),
	},
	key: ["logbook", "id"],
	indexes: { by_rev: ["logbook", "rev"], by_waits: ["logbook", "waits", "rev"] },
});

const Talk = captainsPlugin.table("you-talk", {
	version: 1,
	columns: {
		logbook: LogbookId,
		id: str(),
		how: str<Exchange["how"]>(),
		piece: str(),
		title: str(),
		text: str(),
		person: PersonId,
		name: str(),
		at: EpochMs,
		/** The page's: the same one again is the same thing said once. */
		request: str(),
		sent: bool(),
		reply: json(union([Reply, nul()]), { version: 1 }),
	},
	key: ["logbook", "id"],
	indexes: { by_request: ["logbook", "person", "request"], by_sent: ["logbook", "person", "sent"] },
});

/** One person's words to one collie, all that wait, one after another. */
const Post = captainsPlugin.job("you-post", {
	version: 1,
	args: obj({ logbook: LogbookId, captain: SessionId, person: PersonId }),
	result: obj({}),
	persist: { resume: "rerun" },
});

type Book = { readonly logbook: LogbookId };
type Past = { readonly before?: string | undefined; readonly words?: string | undefined };

const newestPieces = ({ logbook }: Book) =>
	query(Pieces)
		.where((row) => eq(row.logbook, logbook))
		.orderBy((row) => row.rev, "desc");
const newestTalk = ({ logbook }: Book) =>
	query(Talk)
		.where((row) => eq(row.logbook, logbook))
		.orderBy((row) => row.id, "desc");

const pieceRow = ({ piece, rev, bornAt, changedAt, answer, seen, later }: PieceRow): PieceRow => ({
	...{ piece, rev, bornAt, changedAt, answer, seen, later },
});
const PIECE_READS = ["piece", "rev", "bornAt", "changedAt", "answer", "seen", "later"] as const;
const exchange = ({ id, how, piece, title, text, person, name, at, sent, reply }: Exchange): Exchange => ({
	...{ id, how, piece, title, text, person, name, at, sent, reply },
});
const TALK_READS = ["id", "how", "piece", "title", "text", "person", "name", "at", "sent", "reply"] as const;

/** A page of `rows` with all of `words`, and where the next one starts. */
async function pageOf<R, T>(
	rows: AsyncIterable<R>,
	{ words }: Past,
	{ row, said, place }: { row: (each: R) => T; said: (each: R) => string; place: (each: R) => string },
): Promise<{ rows: T[]; before?: string }> {
	const found: R[] = [];
	for await (const each of rows) {
		if (words !== undefined && !matchesWords(said(each), words)) continue;
		if (found.length === PAGE) return { rows: found.map(row), before: place(found.at(-1)!) };
		found.push(each);
	}
	return { rows: found.map(row) };
}

/**
 * Of `newestFirst`, the one that goes for another to come in: the oldest its owner is done with, else the oldest that
 * waits for nobody. None while there is room; refused where all wait.
 */
async function leaving<R>(
	newestFirst: AsyncIterable<R>,
	most: number,
	is: { done: (row: R) => boolean; waits: (row: R) => boolean },
): Promise<R | undefined> {
	const all: R[] = [];
	for await (const row of newestFirst) all.push(row);
	if (all.length < most) return undefined;
	const goes = all.findLast((row) => is.done(row) && !is.waits(row)) ?? all.findLast((row) => !is.waits(row));
	if (goes === undefined) throw invalid("args", `collies: ${most} wait already, and none of them may go`);
	return goes;
}

export function serveYouStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(YouStore, (_params, self) => {
		const pieces = self.table(Pieces);
		const talk = self.table(Talk);
		const records = self.get(ThingRecords, {});
		const runtime = self.registry(ServerRuntime);

		const nextToSend = async (tx: Tx, { logbook, person }: Book & { person: PersonId }) =>
			(
				await tx.page(
					talk,
					query(Talk).where((row) => and(eq(row.logbook, logbook), eq(row.person, person), eq(row.sent, false))),
					1,
				)
			).items[0];
		const post = self.job(Post, {
			run: async (line, ctx) => {
				for (let failed = 0; ; ) {
					const said = await self.tx((tx) => nextToSend(tx, line), ctx);
					if (said === undefined) return {};
					try {
						await runtime.value.host.root((root) => deliver(line.captain, exchange(said), root), ctx);
						await self.tx(async (tx) => {
							tx.update(talk, { logbook: said.logbook, id: said.id }, { sent: true });
						}, ctx);
						failed = 0;
					} catch (error) {
						ctx.abortSignal?.throwIfAborted();
						if (failed === 0) reportError("collies: what a person said waits to reach their collie", error, ctx);
						await sleep(Math.min(FIRST_MS * 2 ** failed, LONGEST_MS), ctx);
						failed++;
					}
				}
			},
			// Something said as it ended, or it was cut off too often: it goes on.
			finish: async ({ args }, tx) => {
				if ((await nextToSend(tx, args)) !== undefined)
					tx.start(post, args, { key: `${args.logbook}:${args.person}` });
			},
		});

		const forget = ({ logbook }: Book, ctx: Ctx<PiRoamPrincipal>) =>
			self.tx(async (tx) => {
				tx.deleteWhere(pieces, (row) => eq(row.logbook, logbook));
				tx.deleteWhere(talk, (row) => eq(row.logbook, logbook));
				return null;
			}, ctx);
		/** Runs `write`, whose rows then go with the logbook; refused, with nothing left, for one that is gone. */
		const keptWith = async <T>(
			logbook: LogbookId,
			write: () => Promise<T>,
			ctx: Ctx<PiRoamPrincipal>,
		): Promise<T> => {
			const record = recordOf(logbook);
			const gone = () => invalid("args", "collies: this collie is gone");
			if (!(await records.isBound(record, ctx))) {
				if ((await records.reserve(record, ctx)).kind !== "changed") await records.commit(record, ctx);
				// Whoever did it.
				if (!(await records.isBound(record, ctx))) throw gone();
			}
			const written = await write();
			if (await records.isBound(record, ctx)) return written;
			// It went meanwhile, maybe after its rows were cleared.
			await forget({ logbook }, ctx);
			throw gone();
		};

		type Said = Pick<Exchange, "how" | "piece" | "title" | "text" | "person" | "name">;
		type Told = Book & { readonly captain: SessionId; readonly person: PersonId; readonly requestId: string };
		const wasSaid = async (tx: Tx, { logbook, person, requestId }: Told) => {
			const same = query(Talk).where((row) =>
				and(eq(row.logbook, logbook), eq(row.person, person), eq(row.request, requestId)),
			);
			return (await tx.page(talk, same, 1)).items.length > 0;
		};
		/** Writes it down and has it sent, both or neither. */
		const add = async (tx: Tx, { logbook, captain, person, requestId }: Told, said: Said) => {
			const goes = await leaving(tx.rows(talk, newestTalk({ logbook })), MOST_TALK, {
				done: ({ reply }) => reply !== null,
				waits: ({ sent }) => !sent,
			});
			if (goes !== undefined) tx.delete(talk, { logbook, id: goes.id });
			const written = {
				...said,
				logbook,
				id: uuidv7(),
				at: epochNow(),
				request: requestId,
				sent: false,
				reply: null,
			};
			tx.put(talk, written);
			tx.start(post, { logbook, captain, person }, { key: `${logbook}:${person}` });
		};
		const pieceIn = async (tx: Tx, key: Book & { readonly id: string }) => {
			const row = await tx.get(pieces, { logbook: key.logbook, id: key.id });
			if (row === undefined) throw invalid("args", `collies: there is no piece "${key.id}" any more`);
			return row;
		};

		return {
			pieces: self.queries(
				pieces,
				{ map: pieceRow, reads: PIECE_READS },
				{
					waiting: ({ logbook }: Book) =>
						query(Pieces)
							.where((row) => and(eq(row.logbook, logbook), eq(row.waits, true)))
							.orderBy((row) => row.rev, "desc"),
					newest: newestPieces,
				},
			),
			talk: self.queries(talk, { map: exchange, reads: TALK_READS }, { newest: newestTalk }),
			pastPieces: ({ logbook, past }, ctx) =>
				self.tx((tx) => {
					const all = newestPieces({ logbook });
					const { before } = past;
					const rows = before === undefined ? all : all.where((row) => lt(row.rev, before));
					return pageOf(tx.rows(pieces, rows), past, { row: pieceRow, said: pieceWords, place: ({ rev }) => rev });
				}, ctx),
			pastTalk: ({ logbook, past }, ctx) =>
				self.tx((tx) => {
					const all = newestTalk({ logbook });
					const { before } = past;
					const rows = before === undefined ? all : all.where((row) => lt(row.id, before));
					return pageOf(tx.rows(talk, rows), past, { row: exchange, said: talkWords, place: ({ id }) => id });
				}, ctx),
			show: ({ logbook, piece }, ctx) =>
				keptWith(
					logbook,
					() =>
						self.tx(async (tx) => {
							const { id } = piece;
							const before = await tx.get(pieces, { logbook, id });
							// Nothing new, so nothing to look at again.
							if (before !== undefined && JSON.stringify(before.piece) === JSON.stringify(piece))
								return { answer: before.answer };
							if (before === undefined) {
								const goes = await leaving(tx.rows(pieces, newestPieces({ logbook })), MOST_PIECES, {
									done: ({ seen }) => seen,
									waits: ({ waits }) => waits,
								});
								if (goes !== undefined) tx.delete(pieces, { logbook, id: goes.id });
							}
							const same = before !== undefined && isSameMatter(before.piece, piece);
							const answer = same ? before.answer : null;
							const now = epochNow();
							tx.put(pieces, {
								...{ logbook, id, piece, answer, rev: uuidv7(), seen: false },
								waits: groupOf({ piece, answer }) === "waits",
								bornAt: before?.bornAt ?? now,
								changedAt: now,
								later: same && before.later,
							});
							return { answer };
						}, ctx),
					ctx,
				),
			reply: ({ logbook, about, piece }, ctx) =>
				self.tx(async (tx) => {
					for await (const { id, piece: on, sent } of tx.rows(talk, newestTalk({ logbook }))) {
						// What has not reached the collie, it does not answer.
						if (on !== about || !sent) continue;
						tx.update(talk, { logbook, id }, { reply: { piece, at: epochNow() } });
						return null;
					}
					throw invalid(
						"args",
						`about: your owner wrote nothing about "${about}"; leave it out to show a text of its own`,
					);
				}, ctx),
			settle: ({ logbook, said, text }, ctx) =>
				self.tx(async (tx) => {
					const settled = new Set<string>();
					for await (const row of tx.rows(talk, newestTalk({ logbook }))) {
						// The newest on each piece speaks for those before it.
						if (!said.includes(row.id) || settled.has(row.piece)) continue;
						settled.add(row.piece);
						const on = row.piece === CHAT ? undefined : await tx.get(pieces, { logbook, id: row.piece });
						// Answered, or by what became of the piece itself.
						if (row.reply !== null || (on !== undefined && on.changedAt > row.at)) continue;
						const piece: Piece = { id: "", kind: "text", text: cut(text, LIMITS.plain) };
						tx.update(talk, { logbook, id: row.id }, { reply: { piece, at: epochNow() } });
					}
					return null;
				}, ctx),
			drop: ({ logbook, id }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(pieces, { logbook, id });
					return null;
				}, ctx),
			answer: ({ id, rev, choice, person, name, ...told }, ctx) =>
				keptWith(
					told.logbook,
					() =>
						self.tx(async (tx) => {
							const { logbook } = told;
							if (await wasSaid(tx, { ...told, person })) return { kind: "taken" as const };
							const row = await pieceIn(tx, { logbook, id });
							if (row.answer !== null) return { kind: "already" as const, answer: row.answer };
							// They said yes to what they had in front of them, and to nothing else.
							if (row.rev !== rev) return { kind: "changed" as const };
							if (!choicesOf(row.piece).includes(choice))
								throw invalid("args", `collies: "${choice}" is none of the answers of "${id}"`);
							const answer = { what: choice, person, name, at: epochNow() };
							const now = { answer, rev: uuidv7(), waits: false, seen: true, later: false };
							tx.update(pieces, { logbook, id }, now);
							const title = row.piece.title ?? "";
							await add(
								tx,
								{ ...told, person },
								{ how: "answer", piece: id, title, text: choice, person, name },
							);
							return { kind: "taken" as const };
						}, ctx),
					ctx,
				),
			say: ({ id, text, person, name, ...told }, ctx) =>
				keptWith(
					told.logbook,
					() =>
						self.tx(async (tx) => {
							if (await wasSaid(tx, { ...told, person })) return null;
							const on = id === undefined ? undefined : (await pieceIn(tx, { logbook: told.logbook, id })).piece;
							const title = on?.title ?? "";
							await add(tx, { ...told, person }, { how: "say", piece: id ?? CHAT, title, text, person, name });
							return null;
						}, ctx),
					ctx,
				),
			later: ({ logbook, id, later }, ctx) =>
				self.tx(async (tx) => {
					tx.update(pieces, { logbook, id }, { later });
					return null;
				}, ctx),
			seen: ({ logbook, id, rev }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(pieces, { logbook, id }))?.rev === rev)
						tx.update(pieces, { logbook, id }, { seen: true });
					return null;
				}, ctx),
			forget,
		};
	});
}

/** By which the things layer has a logbook's rows cleared as it is deleted (`ThingCleanups`, `you.ts`). */
export const recordOf = (logbook: LogbookId) => ({
	owner: captainsPlugin.name,
	token: `${captainsPlugin.name}.you:${logbook}`,
	thing: logbook,
});

// The captains, as Automations and Agent access need them: who is captain where, and a crew session opened for one.

import {
	type Ctx,
	contribute,
	type FacetHost,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { AccessCaptainsRegistry } from "./agent-access.contract.ts";
import { AutomationHosts, type CaptainThere } from "./automations.contract.ts";
import { type Book, LogbookKind } from "./contract.ts";
import { crewOf, nameOf } from "./logbook.ts";
import { captainsPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

/**
 * The starts asked by this server's code, by their `call`: they get no brief (whoever asked sends the first message),
 * and `full` says why there was no room. In memory: a start lives no longer than the server that runs it.
 */
export const asked = new Map<string, Asked>();
/** `over`: it waited for a machine and waits no more; `full` says why. */
type Asked = { full?: string; over?: "expired" | "cancelled" | "refused" };

/** The nearest logbook seen from `at`, with its book. */
async function bookAt(at: WorkspaceId, root: Root): Promise<{ thing: string; book: Book } | undefined> {
	const { list } = await root.get(ThingsList, { workspace: at, kind: LogbookKind.name, from: "" });
	const { rows } = await until(list, () => true, root);
	const row = rows.at(-1);
	if (row === undefined) return undefined;
	const thing = idOf(LogbookKind, row)!;
	const held = await root.get(LogbookKind.contract, { workspace: at, thing });
	return { thing, book: await until(withTicks(held, "read")!.book, () => true, root) };
}

/** The captain whose place `place` is; `null`: it is no captain's, or it has none yet. */
export async function captainAt(place: WorkspaceId, root: Root): Promise<CaptainThere | null> {
	const found = await bookAt(place, root);
	if (found === undefined || found.book.home !== place || found.book.captain === null) return null;
	return { captain: found.book.captain, owner: found.book.owner, name: await nameOf(place, root) };
}

export function serveForAutomations(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("automations"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(AccessCaptainsRegistry, { captainAt });
		self.contribute(AutomationHosts, {
			captainAt,
			placeOf: async (session, root) => {
				const book = (await bookAt(session, root))?.book;
				return book?.captain === session ? book.home : null;
			},
			inCrew: async (place, session, root) => {
				const book = (await bookAt(place, root))?.book;
				if (book?.home !== place || book.captain === null) return false;
				return (await crewOf(place, book.captain, root)).some((row) => row.workspace === session);
			},
			open: async ({ place, name, call }, root) => {
				const found = await bookAt(place, root);
				const captain = found?.book.captain as SessionId | null | undefined;
				if (found === undefined || captain == null) throw new Error(`collies: no collie at ${place}`);
				const note: Asked = {};
				asked.set(call, note);
				try {
					// As the captain itself, so its own rules decide.
					return await runtime.value.host.root(
						async (own) => {
							const book = await own.get(LogbookKind.contract, {
								workspace: captain,
								thing: found.thing as never,
							});
							// With no machine for it now it waits in the queue under this call, and `full` says so.
							const { session } = await withTicks(book, "work")!.startOrWait({ name, brief: "-", call }, own);
							return { opened: true as const, session: session! };
						},
						root,
						{ principal: { kind: "worker", session: captain } },
					);
				} catch (error) {
					if (note.full === undefined) throw error;
					return {
						opened: false as const,
						why: note.full,
						...(note.over === undefined ? {} : { over: note.over }),
					};
				} finally {
					asked.delete(call);
				}
			},
		});
	});
}

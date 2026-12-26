// The world of `world.ts` with the owner's chat connected, by a plugin of the tests' own beside the collies (`you/`).
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { drawnInput } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ROOT_CONVERSATION, within } from "@earendil-works/pi-roam/v1/testing";
import { type Exchange, OwnerSaid, type PieceRow, type SaidData, You, YouStore } from "../you-contract.ts";
import { type Aboard, asServer, one, open, owner, t } from "./world.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Not the chat's code, or what would make the copy a plugin of its own. */
const LEFT_OUT = ["node_modules", "docs", "test", "plugin.json"];

let copy: string;

/** Starts it. A plugin takes code from its own folder alone, so the chat's comes with a copy of the collies'. */
export async function openYou(): Promise<void> {
	copy = await mkdtemp(join(tmpdir(), "captains-you-"));
	const code = join(copy, "collies");
	await cp(ROOT, code, { recursive: true, filter: (from) => !LEFT_OUT.includes(basename(from)) });
	await symlink(join(ROOT, "node_modules"), join(copy, "node_modules"));
	for (const file of ["plugin.json", "server.ts", "worker.ts"]) {
		const text = await readFile(join(ROOT, "test", "you", file), "utf8");
		await writeFile(join(copy, file), text.replace('"../../', '"./collies/'));
	}
	await open([copy]);
}
export const clearCopy = () => rm(copy, { recursive: true, force: true });

type Root = Ctx<PiRoamPrincipal>;
const chatOf = (who: Aboard, workspace: WorkspaceId, ctx: Root) => ctx.get(You, { workspace, thing: who.logbook });
type Chat = Awaited<ReturnType<typeof chatOf>>;

/** Runs `fn` on the chat of `who` as session `session`'s agents hold it: the collie's own unless named. */
export const asAgents = <T>(fn: (you: Chat, ctx: Root) => Promise<T>, session?: SessionId, who: Aboard = one) => {
	const at = session ?? who.captain;
	return t.host.root(async (ctx) => fn(await chatOf(who, at, ctx), ctx), context, {
		principal: { kind: "worker", session: at },
	});
};
/** The same as a person: the owner of this Pi unless named. */
export const asPerson = <T>(
	fn: (you: Chat, ctx: Root) => Promise<T>,
	{ person = owner, who = one }: { person?: typeof owner; who?: Aboard } = {},
) => t.host.root(async (ctx) => fn(await chatOf(who, who.home, ctx), ctx), context, { principal: person });
/** The same as this server's own code. */
export const asCode = <T>(fn: (you: Chat, ctx: Root) => Promise<T>, who: Aboard = one) =>
	asServer(async (ctx) => fn(await chatOf(who, who.home, ctx), ctx));
/** What is stored, past every check. */
export const inStore = <T>(fn: (store: Awaited<ReturnType<typeof storeOf>>, ctx: Root) => Promise<T>) =>
	asServer(async (ctx) => fn(await storeOf(ctx), ctx));
const storeOf = (ctx: Root) => ctx.get(YouStore, {});

export const show = (piece: Record<string, unknown>, who: Aboard = one) =>
	asAgents((you, ctx) => you.show({ piece }, ctx), undefined, who);
export const pieces = (who: Aboard = one): Promise<readonly PieceRow[]> =>
	asPerson((you, ctx) => until(you.pieces, () => true, ctx), { who });
export const pieceOf = async (id: string, who: Aboard = one): Promise<PieceRow> => {
	const found = (await pieces(who)).find(({ piece }) => piece.id === id);
	if (found === undefined) throw new Error(`no piece ${id}`);
	return found;
};
export const talk = (who: Aboard = one): Promise<readonly Exchange[]> => talkWhen(() => true, "the talk", who);
/** The talk, once it is as `ready` wants it. */
export const talkWhen = (ready: (talk: readonly Exchange[]) => boolean, what: string, who: Aboard = one) =>
	asPerson((you, ctx) => until(you.talk, ready, within(what, ctx)), { who });

/** Takes `choice` as the answer to `id` as it is now. */
export const answer = async (id: string, choice: string, requestId: string, who: Aboard = one) => {
	const { rev } = await pieceOf(id, who);
	return asPerson((you, ctx) => you.answer({ id, rev, choice, requestId }, ctx), { who });
};
export const say = (text: string, requestId: string, id?: string, who: Aboard = one) =>
	asPerson((you, ctx) => you.say({ text, requestId, ...(id === undefined ? {} : { id }) }, ctx), { who });

/**
 * What the collie's own conversation holds of its owner's chat, once that is `count` things: who said each, what came
 * with it, and what its model read. A message taken while it works is placed a moment later.
 */
export async function heard(count: number, who: Aboard = one) {
	for (let tries = 0; ; tries++) {
		const all = await heardNow(who);
		if (all.length >= count) return all;
		if (tries === 300) throw new Error(`the collie heard ${all.length} of ${count}`);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}
const heardNow = (who: Aboard) =>
	asServer(async (ctx) => {
		const conversation = await ctx.get(AgentConversation, { session: who.captain, conversation: ROOT_CONVERSATION });
		const { items } = await withTicks(conversation, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		type Entry = { kind: string; data?: unknown; model?: readonly { content: unknown }[] };
		return (items as unknown as readonly Entry[]).flatMap((entry) => {
			if (entry.kind !== OwnerSaid.kind) return [];
			const { author, data } = drawnInput(entry)!;
			return [{ author, data: data as SaidData, read: JSON.stringify(entry.model?.[0]?.content) }];
		});
	});

// What a person said in "You" on its way to the collie: as a message of that person's, which the harness signs with
// their name. The person is always the one of the call that said it, kept with it.

import { type Ctx, type PersonId, type PiRoamPrincipal, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { type Exchange, OwnerSaid } from "./you-contract.ts";
import { CHAT } from "./you-pieces.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Whether `person` may write to session `captain` now, as its own composer lets them. */
export async function mayWrite(captain: SessionId, person: PersonId, ctx: Root): Promise<boolean> {
	const key = callerKey({ kind: "person", person, name: "" });
	const { answer } = await ctx.get(SessionAccess, { session: captain, callerKey: key });
	return (await until(answer, (now) => now !== undefined, ctx))?.ticks.includes("send") === true;
}

const escaped = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** What the collie's model reads: what they said, marked as theirs, and the piece it is about. */
export function saidText({ how, piece, title, text }: Pick<Exchange, "how" | "piece" | "title" | "text">): string {
	const tag = how === "answer" ? "owner-answer" : "owner-message";
	const about = piece === CHAT ? "" : ` piece="${escaped(piece)}" title="${escaped(title)}"`;
	return (
		`<${tag}${about}>${escaped(text)}</${tag}>\n` +
		`They wrote it in their own chat, where they see only what you show: answer with show, kind text, about "${piece}".`
	);
}

/** Puts it in front of the collie; safe to repeat: the harness takes each once. */
export async function deliver(captain: SessionId, said: Exchange, root: Root): Promise<void> {
	const { id, how, piece, title, text, person, name } = said;
	// Asked again each time: it may be long since they said it.
	if (!(await mayWrite(captain, person, root)))
		throw new Error("collies: they can't write to this collie now, or it is archived");
	await (await root.get(SessionControl, { session: captain })).send(
		{
			text: saidText(said),
			author: { kind: "person", person, name },
			entry: { kind: OwnerSaid.kind, data: { id, how, piece, title, text } },
			requestId: `you:${id}`,
			whenBusy: "steer",
		},
		root,
	);
}

// What the collie itself gets for its chat with its owner: the tool `show`, and a safety net for a run that was told
// something there and ended without it. Only the collie of a flock gets either.

import {
	AssistantEntry,
	arr,
	bool,
	type Context,
	contribute,
	described,
	type FacetHost,
	int,
	isChordError,
	num,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	reportError,
	sessionOf,
	str,
} from "@earendil-works/pi-roam/v1";
import { drawnInput } from "@earendil-works/pi-roam/v1/harness";
import { chord, defineExtension, type EntryId, GenerationTask, hook } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins, type HeldThing, HeldThings } from "@earendil-works/pi-roam/v1/worker/harness";
import { LogbookKind } from "./contract.ts";
import { CaptainToolSets } from "./contract.worker.ts";
import { plainStart } from "./plain.ts";
import { captainsPlugin } from "./plugin.ts";
import { OwnerSaid, SAID_MAX, type SaidData, You } from "./you-contract.ts";
import { KINDS, STAGES } from "./you-pieces.ts";

/** The rule and the tool in one text: it is sent with every request, so each word of it is paid for each time. */
export const DESCRIPTION = `Puts one piece in your owner's chat ("You"), the only thing they see. Your plain text, the flock's reports and your steps stay in the flock's chat.
Show only what they must decide, what they can look at or try, and what changed the plan. Never a step, a routine check or a report retold. A job has one card: call again with the same \`id\` and it changes in place. Hold news for their return unless it needs them.
Prefer a picture, a video or a number to words. Titles of up to 6 words, text of up to 20, in their language, no jargon, no ids or paths.
\`decision\` waits pinned on top until answered; ask one thing. Their answer comes back as their message, naming the piece.`;

type Held = Pick<HeldThing<typeof LogbookKind>, "thing" | "workspace">;

/** Loose on purpose: the server says in words what doesn't fit (`readPiece`). `own`: the logbook of this collie. */
export const showTool = (own: () => Held | undefined) =>
	defineTool({
		name: "show",
		// The model's alone, as what it shows is.
		direct: true,
		callers: ["model"],
		scope: "main",
		description: DESCRIPTION,
		parameters: obj({
			id: described(str(), "Yours; the same id replaces the piece"),
			kind: oneOf(...KINDS),
			title: opt(str()),
			text: opt(str()),
			stage: opt(described(oneOf(...STAGES), "job")),
			session: opt(described(str(), "The flock session behind it")),
			files: opt(
				described(
					arr(obj({ path: str(), label: opt(str()) })),
					"Images or a video on your machine. compare: before, after; choice: one each; decision, question, try, trouble, text: may have one image",
				),
			),
			actions: opt(described(arr(str()), "The buttons. decision, question: 2 or 3; try: 1")),
			pick: opt(described(int(), "choice: the one you recommend, from 1")),
			spends: opt(described(bool(), "decision: costs money or can't be undone")),
			value: opt(described(str(), "number, trouble: short, with its unit")),
			series: opt(described(arr(obj({ label: str(), value: num() })), "number: 2 to 8")),
			url: opt(described(str(), "try: https")),
			report: opt(described(str(), "Where the detail is: the flock message or file")),
			short: opt(described(str(), 'How you call it in passing: "the logo"')),
			about: opt(described(str(), 'text: answers what your owner wrote about that piece, or about "chat"')),
		}),
		// The same piece again changes nothing.
		replay: "safe",
		execute: async (piece, _api, context) => {
			const held = own();
			if (held === undefined) throw new Error("collies: your logbook can't be reached now; try again");
			const { answer } = await chord(
				async (ctx) => (await ctx.get(You, { workspace: held.workspace, thing: held.thing })).show({ piece }, ctx),
				context,
			);
			const text = answer === null ? "Shown." : `Shown. They answered it already: "${answer.what}".`;
			return { output: [{ type: "text", text }] };
		},
	});

/** The waits before each further try: a server restarting is back within them. */
const RETRY_MS = [1_000, 5_000, 20_000, 60_000];

type AfterRun = NonNullable<Parameters<typeof hook<typeof GenerationTask>>[1]["afterRun"]>;
type Api = Parameters<AfterRun>[1];

/** What the run was told from the owner's chat, also while it worked. */
async function saidIn(api: Api, first: EntryId, last: EntryId, context: Context): Promise<string[]> {
	const said: string[] = [];
	const range = { minEntryId: first, maxEntryId: last, order: "ascending" } as const;
	for (let cursor: Parameters<Api["entries"]>[2]; ; ) {
		const page = await api.entries(range, 100, cursor, context);
		for (const entry of page.items)
			if (entry.kind === OwnerSaid.kind) said.push((drawnInput(entry)?.data as SaidData).id);
		cursor = page.next;
		if (cursor === undefined) return said;
	}
}

/**
 * A run that was told something in the owner's chat and showed no answer to it: its last words are one. Asked again
 * after a restart, it changes nothing more.
 */
const netHook = (own: () => Held | undefined) =>
	hook(GenerationTask, {
		afterRun: async (run, api, context) => {
			const held = own();
			if (held === undefined) return undefined;
			const said = await saidIn(api, run.first, run.last, context);
			if (said.length === 0) return undefined;
			const message = (await api.entry(AssistantEntry, run.answer, context))?.model?.[0];
			const words =
				message?.role === "assistant"
					? message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("")
					: "";
			// They read words, not Markdown.
			const text = plainStart(words, SAID_MAX - 1);
			if (text === "") return undefined;
			for (let attempt = 0; ; attempt++)
				try {
					await chord(
						async (ctx) =>
							(await ctx.get(You, { workspace: held.workspace, thing: held.thing })).settle({ said, text }, ctx),
						context,
					);
					return undefined;
				} catch (error) {
					context.abortSignal?.throwIfAborted();
					const wait = RETRY_MS[attempt];
					if (wait === undefined || isChordError(error, "forbidden")) {
						reportError("collies: a collie's last words did not reach its owner's chat", error, context);
						return undefined;
					}
					await new Promise((resolve) => setTimeout(resolve, wait));
				}
		},
	});

export function serveYouTools(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("you-tools"), (self) => {
		const things = self.registry(HeldThings);
		/** The nearest logbook, when this session is its collie. */
		const own = (): Held | undefined => {
			const held = things.value?.things.get(LogbookKind.name)?.at(-1) as HeldThing<typeof LogbookKind> | undefined;
			if (held === undefined) return undefined;
			return held.ref.book?.value.captain === sessionOf(held.workspace) ? held : undefined;
		};
		self.contribute(CaptainToolSets, {
			about: "What your owner sees goes through `show`, a tool of its own.",
			prompt:
				"Your owner reads their own chat, not this one: only what you `show` is there. An `<owner-message>` or " +
				"`<owner-answer>` comes from it.",
			tools: () => [showTool(own)],
		});
		self.contribute(HarnessPlugins, [defineExtension({ name: captainsPlugin.id("you"), hooks: [netHook(own)] })]);
	});
}

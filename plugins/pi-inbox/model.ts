// One question to a model of the person's, any of those a new session of theirs could use, asked by a session of the
// Inbox's own (engine.ts): the login never comes here. Only a provider of a kind Pi itself has is used, a compatible
// endpoint too, which asks over the network by its own API: another program's harness would bring tools, and rules, of its own.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { type Api, callerKey, type Model, Things } from "@earendil-works/pi-roam/v1/server";
import { answered, asked, RULES } from "./ask.ts";
import { engineOf } from "./engine.server.ts";
import { Asking } from "./engine.ts";
import type { Label } from "./labels.ts";
import type { Sent } from "./private.ts";
import { Cut, NotSent } from "./sorter.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Choice = { readonly provider: string; readonly model: string };
const LIST_MS = 15_000;
const WAIT_MS = 20_000;
/** One word, and room for how some count it. */
const MOST_TOKENS = 16;
/**
 * Of one whose price Pi doesn't know, as a compatible endpoint's, in dollars for a million: over what a small model
 * costs, so that the day's most still means something.
 */
const PRICE = { input: 0.35, output: 1.4, cacheRead: 0.035, cacheWrite: 0.35 };
/** Letters that make a token, at the fewest: what it may cost is never told short. */
const LETTERS = 2.5;

const priceOf = ({ cost }: Model<Api>) => (cost.input > 0 ? cost : PRICE);
/** The kind `provider` is of, if Pi itself has it. */
async function kindOf(provider: string, ctx: Root): Promise<string | undefined> {
	const kind = await (await ctx.get(Things, {})).kindOf({ thing: provider as ThingId }, ctx);
	return kind?.startsWith("pi.") === true ? kind : undefined;
}
/** Whether `person` could make a session there: whose models those are. */
export async function mayUse(person: PersonId, place: WorkspaceId, root: Root): Promise<boolean> {
	const key = callerKey({ kind: "person", person, name: "" } as never);
	const answer = await (await root.get(Things, {})).answerOf({ workspace: place, thing: place, callerKey: key }, root);
	return answer?.ticks.includes("make") === true;
}
async function offered(place: WorkspaceId, signal: AbortSignal, ctx: Root) {
	const models = await ctx.get(SessionModels, { workspace: place, agents: "new" });
	const within = withAbortSignal(AbortSignal.any([AbortSignal.timeout(LIST_MS), signal]), ctx);
	await until(models.complete!, (complete) => complete, within);
	const { list, definition } = models;
	if (list === undefined || definition === undefined) throw new NotSent("login");
	return {
		list: () => list({}, ctx),
		definition: ({ provider, model }: Choice) => definition({ provider, model } as never, ctx),
	};
}
export type Offer = {
	readonly provider: string;
	readonly name: string;
	/** Its kind: `deepseek`. */
	readonly type: string;
	readonly models: string[];
};
/** The providers that can be asked from here, with their models. */
export async function offers(place: WorkspaceId, ctx: Root): Promise<Offer[]> {
	const { list } = await offered(place, AbortSignal.timeout(LIST_MS), ctx);
	const all = await Promise.all(
		(await list()).map(async ({ provider, name, models }) => {
			const kind = await kindOf(provider, ctx);
			return kind === undefined
				? []
				: [{ provider, name, type: kind.split(".").at(-1)!, models: models.map(({ model }) => model) }];
		}),
	);
	return all.flat();
}
async function modelOf(place: WorkspaceId, choice: Choice, signal: AbortSignal, ctx: Root) {
	if ((await kindOf(choice.provider, ctx)) === undefined) throw new NotSent("login");
	const { list, definition } = await offered(place, signal, ctx).catch(() => {
		throw new NotSent("login");
	});
	const row = (await list()).find(({ provider }) => provider === choice.provider);
	if (row === undefined || !row.models.some(({ model }) => model === choice.model)) throw new NotSent("login");
	const model = (await definition(choice)) as Model<Api>;
	return { name: row.name, model };
}
/** The machine that gets the words, for the person to agree to; `""`: it isn't known. */
const hostOf = ({ baseUrl }: Model<Api>): string => {
	try {
		return new URL(baseUrl).host;
	} catch {
		return "";
	}
};
export async function whereTo(place: WorkspaceId, choice: Choice, ctx: Root): Promise<{ name: string; host: string }> {
	const { name, model } = await modelOf(place, choice, AbortSignal.timeout(LIST_MS), ctx);
	return { name, host: hostOf(model) };
}

/** It answers, but not to this: it is of the message, and the others need not wait. */
const REFUSED = /finish_reason|content|policy|risk|safety|moderat|filter/i;

/** Sorts one message, in the person's own session. Nothing goes out before `may`, nor to another machine than `host`. */
export async function sortOne(
	{ person, choice, host, place }: { person: PersonId; choice: Choice; host: string; place: WorkspaceId },
	sent: Sent,
	signal: AbortSignal,
	may: (micros: number) => Promise<void>,
	ctx: Root,
): Promise<{ label: Label | undefined; micros: number | undefined }> {
	const { model } = await modelOf(place, choice, signal, ctx);
	if (host === "" || hostOf(model) !== host) throw new NotSent("host");
	const within = withAbortSignal(signal, ctx);
	// What a provider says, bad or good, is an answer: any other end is of Pi's own, as when it updates its plugins.
	const cut = (error: unknown) => {
		signal.throwIfAborted();
		throw new Cut("inbox: cut", { cause: error });
	};
	const { session } = await engineOf(person, choice, ctx);
	const asking = await ctx.get(Asking, { session }).catch(cut);
	// It can take a while to start: all of that is before the last look at the message.
	if (!(await asking.ready(choice, within).catch(cut))) throw new NotSent("login");
	const price = priceOf(model);
	const text = asked(sent);
	await may(Math.ceil(((RULES.length + text.length) / LETTERS) * price.input + MOST_TOKENS * price.output));
	const said = await asking
		.ask({ ...choice, host, rules: RULES, text, most: MOST_TOKENS, waitMs: WAIT_MS }, within)
		.catch(cut);
	signal.throwIfAborted();
	if (said.elsewhere) throw new NotSent("host");
	if (said.missing) throw new NotSent("login");
	const odd = { label: undefined, micros: undefined };
	if (said.stop === "error" || said.stop === "aborted") {
		const its = said.stop === "error" && (said.status === 200 || said.status === 400);
		if (its && REFUSED.test(said.failed) && !/network/i.test(said.failed)) return odd;
		throw new Error(said.failed || "no answer");
	}
	// It spent it all thinking: so it would of any other.
	if (said.stop === "length" && said.said.trim() === "") throw new Error("inbox: it only thinks");
	const { input, output, cacheRead, cacheWrite } = said;
	const micros = Math.ceil(
		input * price.input + output * price.output + cacheRead * price.cacheRead + cacheWrite * price.cacheWrite,
	);
	return { label: answered(said.said), micros: input + output + cacheRead + cacheWrite > 0 ? micros : undefined };
}

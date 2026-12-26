// One question to a model of the person's, as a new session of theirs could make it. Its login is asked of its provider
// for that one request and stays in the server. Only a provider Pi itself has is used, which asks over the network by
// its own API: another program's harness would bring tools, and rules, of its own.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type ModelProvider, type ProviderId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	type Api,
	callerKey,
	createModels,
	loadProvider,
	type Model,
	type Provider,
	Things,
	type thingAs,
} from "@earendil-works/pi-roam/v1/server";
import { answered, asked, RULES } from "./ask.ts";
import type { Label } from "./labels.ts";
import type { Sent } from "./private.ts";
import { NotSent, type Trouble } from "./sorter.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
export type AsProvider = ReturnType<typeof thingAs<typeof ModelProvider>>;
export type Choice = { readonly provider: string; readonly model: string };
const LIST_MS = 15_000;
const WAIT_MS = 20_000;
/** One word, and room for how some count it. */
const MOST_TOKENS = 16;
/** Of one whose price isn't known, in dollars for a million: DeepSeek's own, so that the day's most still means something. */
const PRICE = { input: 0.3, output: 1.2, cacheRead: 0.3, cacheWrite: 0.3 };
/** Letters that make a token, at the fewest: what it may cost is never told short. */
const LETTERS = 2.5;

const priceOf = ({ cost }: Model<Api>) => (cost.input > 0 ? cost : PRICE);
/** Whether `provider` is of a kind Pi itself has. */
async function isOwn(provider: string, ctx: Root): Promise<boolean> {
	const kind = await (await ctx.get(Things, {})).kindOf({ thing: provider as ThingId }, ctx);
	return kind?.startsWith("pi.") === true;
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
export async function offers(place: WorkspaceId, asProvider: AsProvider, ctx: Root): Promise<Offer[]> {
	const { list } = await offered(place, AbortSignal.timeout(LIST_MS), ctx);
	const all = await Promise.all(
		(await list()).map(async ({ provider, name, models }) => {
			if (!(await isOwn(provider, ctx))) return [];
			const held = await asProvider({ workspace: place, thing: provider }, ctx).catch(() => undefined);
			try {
				const type = held?.info?.value.providerType;
				const code = world().provider ?? (type === undefined ? undefined : await loadProvider(type));
				return code === undefined
					? []
					: [{ provider, name, type: type ?? "", models: models.map(({ model }) => model) }];
			} finally {
				held?.release();
			}
		}),
	);
	return all.flat();
}
async function modelOf(place: WorkspaceId, choice: Choice, signal: AbortSignal, ctx: Root) {
	if (!(await isOwn(choice.provider, ctx))) throw new NotSent("login");
	const { list, definition } = await offered(place, signal, ctx).catch(() => {
		throw new NotSent("login");
	});
	const row = (await list()).find(({ provider }) => provider === choice.provider);
	if (row === undefined || !row.models.some(({ model }) => model === choice.model)) throw new NotSent("login");
	const model = (await definition(choice)) as Model<Api>;
	return { name: row.name, model: world().model?.(model) ?? model };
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

/** Asks that machine and no other: whoever answers from there can't send the words on to somebody else. */
const onlyTo =
	(host: string, heard: (response: Response) => void): typeof fetch =>
	async (to, init) => {
		const url = new URL(to instanceof Request ? to.url : to);
		if (url.host !== host) throw new NotSent("host");
		const response = await fetch(to, { ...init, redirect: "error" });
		heard(response);
		return response;
	};
/** It answers, but not to this: it is of the message, and the others need not wait. */
const REFUSED = /finish_reason|content|policy|risk|safety|moderat|filter/i;

/** Sorts one message. Nothing goes out before `may`, nor to another machine than `host`. */
export async function sortOne(
	{ choice, host, place }: { choice: Choice; host: string; place: WorkspaceId },
	sent: Sent,
	asProvider: AsProvider,
	signal: AbortSignal,
	may: (micros: number) => Promise<void>,
	ctx: Root,
): Promise<{ label: Label | undefined; micros: number | undefined }> {
	const stop = (trouble: Trouble) => () => {
		signal.throwIfAborted();
		throw new NotSent(trouble);
	};
	const { name, model } = await modelOf(place, choice, signal, ctx);
	if (host === "" || hostOf(model) !== host) throw new NotSent("host");
	const held = await asProvider({ workspace: place, thing: choice.provider as ProviderId }, ctx).catch(stop("login"));
	let code: Provider | undefined;
	let auth: Awaited<ReturnType<NonNullable<typeof held.authorize>>>;
	try {
		code = world().provider ?? (await loadProvider(held.info!.value.providerType));
		if (code === undefined || held.authorize === undefined) throw new NotSent("login");
		// One with settings of its own answers only to a session.
		auth = await held.authorize({}, withAbortSignal(signal, ctx)).catch(stop("login"));
	} finally {
		held.release();
	}
	const requests = code;
	const models = createModels();
	models.setProvider({
		id: choice.provider,
		name,
		auth: { apiKey: { name, resolve: async () => auth } },
		getModels: () => [model],
		stream: (one, context, options) => requests.stream({ ...one, provider: requests.id }, context, options),
		streamSimple: (one, context, options) =>
			requests.streamSimple({ ...one, provider: requests.id }, context, options),
	});
	const price = priceOf(model);
	const text = asked(sent);
	await may(Math.ceil(((RULES.length + text.length) / LETTERS) * price.input + MOST_TOKENS * price.output));
	let status = 0;
	const said = await models.completeSimple(
		{ ...model, provider: choice.provider },
		{ systemPrompt: RULES, messages: [{ role: "user", content: text, timestamp: Date.now() }], tools: [] },
		{
			signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]),
			maxTokens: MOST_TOKENS,
			maxRetries: 0,
			fetch: onlyTo(host, (response) => {
				status = response.status;
			}),
		},
	);
	signal.throwIfAborted();
	if (said.stopReason === "error" || said.stopReason === "aborted") {
		const why = said.errorMessage ?? "no answer";
		if (
			said.stopReason === "error" &&
			(status === 200 || status === 400) &&
			REFUSED.test(why) &&
			!/network/i.test(why)
		)
			return { label: undefined, micros: undefined };
		throw new Error(why);
	}
	const { input, output, cacheRead, cacheWrite } = said.usage;
	const micros = Math.ceil(
		input * price.input + output * price.output + cacheRead * price.cacheRead + cacheWrite * price.cacheWrite,
	);
	const words = said.content.map((part) => (part.type === "text" ? part.text : "")).join("");
	return { label: answered(words), micros: input + output + cacheRead + cacheWrite > 0 ? micros : undefined };
}

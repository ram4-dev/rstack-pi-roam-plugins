// One request to a model of the person's, as a new session of theirs there could make it. Its login is asked of its
// provider for that one request and stays in the server. Only a provider reached over the network by its own API is
// used: another program's harness would bring tools of its own.

import {
	type Ctx,
	type PiRoamPrincipal,
	type ThingId,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	type Api,
	createModels,
	loadProvider,
	type Model,
	type Provider,
	Things,
	type thingAs,
} from "@earendil-works/pi-roam/v1/server";
import type { Trouble } from "./contract.ts";
import type { Asks } from "./reader.ts";
import { world } from "./world.ts";

export type AsProvider = ReturnType<typeof thingAs<typeof ModelProvider>>;
const WAIT_MS = 120_000;

/** Why there is no answer, as a word: what the provider said may hold what isn't to be shown. */
export class NoAnswer extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`agent-access: ${trouble}`);
		this.trouble = trouble;
	}
}

/**
 * Whether `provider` is of a kind Pi itself has, which asks a model over the network. Another plugin's may be anything:
 * a program with tools of its own, today's or one nobody has written yet. So it is named what may, not what may not.
 */
export async function isOwn(provider: string, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const kind = await (await ctx.get(Things, {})).kindOf({ thing: provider as ThingId }, ctx);
	return kind?.startsWith("pi.") === true;
}

export async function askModel(
	choice: ModelChoice,
	workspace: WorkspaceId,
	asProvider: AsProvider,
	{ system, messages, tools }: Parameters<Asks>[0],
	signal: AbortSignal,
	ctx: Ctx<PiRoamPrincipal>,
): ReturnType<Asks> {
	if (!(await isOwn(choice.provider, ctx))) throw new NoAnswer("provider");
	const offered = await ctx.get(SessionModels, { workspace, agents: "new" });
	await until(
		offered.complete!,
		(complete) => complete,
		withAbortSignal(AbortSignal.any([AbortSignal.timeout(15_000), signal]), ctx),
	).catch(() => {
		signal.throwIfAborted();
		throw new NoAnswer("noModel");
	});
	const { list, definition } = offered;
	if (list === undefined || definition === undefined) throw new NoAnswer("provider");
	const row = (await list({}, ctx)).find(({ provider }) => provider === choice.provider);
	if (row === undefined || !row.models.some(({ model }) => model === choice.model)) throw new NoAnswer("noModel");
	const model = (await definition({ provider: choice.provider, model: choice.model }, ctx)) as Model<Api>;

	let code: Provider | undefined;
	let auth: Awaited<ReturnType<NonNullable<Awaited<ReturnType<AsProvider>>["authorize"]>>>;
	const held = await asProvider({ workspace, thing: choice.provider }, ctx).catch(() => {
		throw new NoAnswer("noModel");
	});
	try {
		code = world().provider ?? (await loadProvider(held.info!.value.providerType));
		if (code === undefined || held.authorize === undefined) throw new NoAnswer("provider");
		auth = await held.authorize({}, withAbortSignal(signal, ctx));
	} catch (error) {
		world().heard?.(error);
		signal.throwIfAborted();
		// An address of the person's own, or a login with settings: only a session can use it.
		throw new NoAnswer("provider");
	} finally {
		held.release();
	}
	const requests = code;
	const models = createModels();
	models.setProvider({
		id: choice.provider,
		name: row.name,
		auth: { apiKey: { name: row.name, resolve: async () => auth } },
		getModels: () => [model],
		stream: (one, context, options) => requests.stream({ ...one, provider: requests.id }, context, options),
		streamSimple: (one, context, options) =>
			requests.streamSimple({ ...one, provider: requests.id }, context, options),
	});
	const said = await models.completeSimple(
		{ ...model, provider: choice.provider },
		{ systemPrompt: system, messages: [...messages], tools: [...tools] },
		{
			signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]),
			...(choice.thinking === "off" || !model.reasoning ? {} : { reasoning: choice.thinking }),
		},
	);
	signal.throwIfAborted();
	if (said.stopReason === "error" || said.stopReason === "aborted") {
		world().heard?.(said.errorMessage);
		throw new NoAnswer("model");
	}
	return said;
}

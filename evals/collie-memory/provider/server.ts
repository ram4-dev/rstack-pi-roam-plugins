// The provider on the server: where its runner listens, and its one model. As Pi Roam's own test provider.

import { constant, defineFacet, invalid, method, obj, str, ThingId } from "@earendil-works/pi-roam/v1";
import { DEFAULT_PROMPT_CACHE, type ModelsRefreshedAt, PromptCache } from "@earendil-works/pi-roam/v1/providers";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions, ModelRows, modelRows, setPromptCache } from "@earendil-works/pi-roam/v1/server/providers";
import { EVAL_MODEL, EVAL_PROVIDER, EvalModelProvider, evalPlugin, URL_ENV } from "./contract.ts";

const Urls = evalPlugin.table("urls", { version: 1, columns: { thing: ThingId, url: str() }, key: ["thing"] });
const UrlStore = evalPlugin.local("store", {
	version: 1,
	params: {},
	members: { put: method(obj({ thing: ThingId, url: str() })), get: method(obj({ thing: ThingId }), str()) },
});
const Cache = evalPlugin.thingValue(EvalModelProvider, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});
const Rows = evalPlugin.local("model-rows", { version: 1, params: {}, members: { rows: ModelRows } });
const { id, name, reasoning, contextWindow, cost } = EVAL_MODEL;

export default defineFacet((host, self) => {
	host.serve(Rows, (_params, object) => ({
		rows: modelRows(object, constant([{ model: id, name, reasoning, contextWindow, cost }])),
	}));
	host.serve(UrlStore, (_params, object) => {
		const urls = object.table(Urls);
		return {
			put: (row, ctx) =>
				object.tx(async (tx) => {
					tx.put(urls, row);
					return null;
				}, ctx),
			get: (key, ctx) => object.tx(async (tx) => (await tx.get(urls, key))?.url ?? "", ctx),
		};
	});
	thingServer(host, EvalModelProvider, {
		values: [Cache],
		implement: ({ thing, self: object }) => {
			const cache = Cache.at(object, thing);
			const urls = object.get(UrlStore, {});
			return {
				info: constant({
					providerType: EVAL_PROVIDER,
					providerName: "Eval",
					method: "api_key" as const,
					status: "signedIn" as const,
					catalog: { kind: "listed" as const },
				}),
				models: object.list("models", object.get(Rows, {}).rows).value,
				authorize: async (_args, ctx) => ({
					auth: { apiKey: "none" },
					env: { [URL_ENV]: await urls.get({ thing }, ctx) },
				}),
				signInAgain: async () => {
					throw invalid("args", "eval: nothing to sign in to");
				},
				modelsRefreshedAt: constant<ModelsRefreshedAt>({ kind: "none" }),
				refreshModels: async () => {
					throw invalid("args", "eval: nothing to refresh");
				},
				promptCache: cache.value,
				setPromptCache: (change, ctx) => setPromptCache(cache, change, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			await (await ctx.get(UrlStore, {})).put({ thing, url: input.url }, ctx);
		},
	});
	self.contribute(ModelDefinitions, [
		{
			kind: EvalModelProvider.name,
			definition: async (_thing, model) => (model === EVAL_MODEL.id ? EVAL_MODEL : undefined),
		},
	]);
});

// The provider on a session's worker: each request goes whole to the evals' runner, and its answer becomes the model's.

import { defineFacet, type JsonObject, type Provider } from "@earendil-works/pi-roam/v1";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { EVAL_PROVIDER, EvalModelProvider, type Reply, URL_ENV } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingHarness(self, EvalModelProvider);
	self.contribute(ModelProviderCode, [{ kind: EvalModelProvider.name, load: async () => bridged() }]);
});

function bridged(): Provider {
	const faux = fauxProvider({ provider: EVAL_PROVIDER, api: "eval" });
	return {
		...faux.provider,
		streamSimple: (model, context, options) => {
			faux.setResponses([
				async () => {
					const answer = await fetch(options?.env?.[URL_ENV] ?? "", {
						method: "POST",
						body: JSON.stringify({ messages: context.messages }),
						...(options?.signal === undefined ? {} : { signal: options.signal }),
					});
					if (!answer.ok) throw new Error(`eval runner: ${answer.status} ${await answer.text()}`);
					const { text, calls } = (await answer.json()) as Reply;
					return fauxAssistantMessage(
						[
							...(text === "" ? [] : [fauxText(text)]),
							...calls.map(({ tool, args }) => fauxToolCall(tool, args as JsonObject)),
						],
						{ stopReason: calls.length > 0 ? "toolUse" : "stop" },
					);
				},
			]);
			return faux.provider.streamSimple(model, context, options);
		},
	};
}

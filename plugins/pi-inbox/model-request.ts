// What is changed of a request on its way out. Neither looks at its headers, where the key is.

/** Asks that machine and no other: whoever answers from there can't send the words on to somebody else. */
export const onlyTo =
	(host: string, on: { heard: (response: Response) => void; refused: () => void }): typeof fetch =>
	async (to, init) => {
		const url = new URL(to instanceof Request ? to.url : to);
		if (url.host !== host) {
			on.refused();
			throw new Error("inbox: another machine");
		}
		const response = await fetch(to, { ...init, redirect: "error" });
		on.heard(response);
		return response;
	};

const THINKS = ["reasoning_effort", "reasoning", "thinking", "enable_thinking", "chat_template_kwargs"] as const;
/**
 * A model that thinks first would spend on it the few tokens there are for one word. Pi says nothing of it to an endpoint
 * it doesn't know: this does, in the way of that API, where nothing was said.
 */
export function quiet(payload: unknown, model: { readonly api: string; readonly reasoning?: boolean }): unknown {
	if (model.api !== "openai-completions" || model.reasoning !== true) return undefined;
	if (payload === null || typeof payload !== "object" || THINKS.some((key) => key in payload)) return undefined;
	return { ...payload, reasoning_effort: "none" };
}

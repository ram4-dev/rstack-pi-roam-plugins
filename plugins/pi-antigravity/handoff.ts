// The handoff: the conversation as a harness's CLI reads it at the start of its turn. It is made anew from the transcript
// each time, so it always includes what other engines did meanwhile, and nothing external has to be resumed.
import type { Message } from "@earendil-works/pi-roam/v1/worker";

const RESULT_CHARS = 4_000;
const CALL_CHARS = 1_500;
/** The most history a model of `contextWindow` tokens is handed: some 60% of it, the rest for its own prompt and work. */
const historyChars = (contextWindow: number) => Math.min(480_000, Math.floor(contextWindow * 2.4));

const cut = (text: string, max: number) =>
	text.length <= max ? text : `${text.slice(0, max)}\n[… ${text.length - max} characters left out]`;

function words(content: Message["content"] | null | undefined): string {
	if (typeof content === "string") return content;
	return (content ?? [])
		.map((part) => (part.type === "text" ? part.text : part.type === "image" ? "[image: not passed on]" : ""))
		.filter(Boolean)
		.join("\n");
}

function entryOf(message: Message): string | undefined {
	switch (message.role) {
		case "user":
			return `## User\n${words(message.content)}`;
		case "assistant": {
			// Private reasoning stays with the engine that made it.
			const parts = message.content.flatMap((part) =>
				part.type === "text"
					? [part.text]
					: part.type === "toolCall"
						? [`[tool ${part.name}] ${cut(JSON.stringify(part.arguments), CALL_CHARS)}`]
						: [],
			);
			return parts.length === 0 ? undefined : `## Assistant (${message.provider}/${message.model})\n${parts.join("\n")}`;
		}
		case "toolResult":
			return `## Result of ${message.toolName}${message.isError ? " (failed)" : ""}\n${cut(words(message.content), RESULT_CHARS)}`;
		default:
			return undefined;
	}
}

/** The instructions of a request without tools (a summary, a title): it is a plain question, not a turn. */
export function instructionsOf(messages: readonly Message[]): string {
	return messages
		.flatMap((message) =>
			message.role === "system" ? [words(message.content), ...Object.values(message.sections ?? {})] : [],
		)
		.filter((text): text is string => typeof text === "string" && text !== "")
		.join("\n\n");
}

export function handoffPrompt(messages: readonly Message[], folder: string | undefined, contextWindow = 200_000): string {
	const most = historyChars(contextWindow);
	const talk = messages.filter((message) => message.role !== "system");
	const lastUser = talk.findLastIndex((message) => message.role === "user");
	// The turn is the newest message; with work after it (the engine changed mid-turn) the whole talk is history.
	const fresh = lastUser === talk.length - 1 ? talk[lastUser] : undefined;
	const kept: string[] = [];
	let size = 0;
	let dropped = 0;
	for (const message of (fresh === undefined ? talk : talk.slice(0, -1)).toReversed()) {
		const entry = entryOf(message);
		if (entry === undefined) continue;
		if (dropped > 0 || size + entry.length > most) dropped++;
		else {
			kept.unshift(entry);
			size += entry.length;
		}
	}
	const history = [...(dropped > 0 ? [`[${dropped} earlier entries left out]`] : []), ...kept].join("\n\n");
	const task =
		fresh === undefined
			? "Continue the work above where it stopped."
			: `Answer the user's newest message:\n\n${words(fresh.content)}`;
	if (folder === undefined) return [instructionsOf(messages), history, task].filter(Boolean).join("\n\n");
	if (history === "") return words(fresh?.content);
	return [
		`You are taking over a conversation in ${folder}. Below is what was said and done so far, by you or by other agents; their tools may differ from yours. Use it as context: don't redo finished work, and check files before relying on what it says about them.`,
		`<conversation>\n${history}\n</conversation>`,
		task,
	].join("\n\n");
}

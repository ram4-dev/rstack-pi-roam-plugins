import { invalid } from "@earendil-works/pi-roam/v1";
import { GithubError } from "./github.ts";
import { english, say } from "./messages.ts";

/** `run`, its failure in words a person or an agent may read; what isn't one of ours says nothing of itself. */
export async function safely<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		// A refusal of Pi's own already speaks for itself.
		if (error instanceof Error && !(error instanceof GithubError) && "code" in error) throw error;
		// The words in English, and as data for the page to write in the reader's language.
		const [text, more] = error instanceof GithubError ? [error.text, error.more] : [say("opFailed"), []];
		throw invalid("args", [text, ...more].map(english).join(" "), { message: text, more: [...more] });
	}
}

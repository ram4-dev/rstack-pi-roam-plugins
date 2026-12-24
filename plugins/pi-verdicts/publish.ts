// What is put on GitHub, and what is not: a commit that failed never passes later, and one in a merge queue passes only
// if its pull request did. No Pi here: the App and nothing else.

import type { Conclusion, GithubApp } from "./github-app.ts";
import type { Verdict } from "./verdict.ts";

export type Done =
	| { readonly kind: "said"; readonly repo: string; readonly result: "passed" | "failed" }
	/** It passed now, and had failed: rstack asks for another commit. */
	| { readonly kind: "failedBefore"; readonly repo: string }
	/** None of the repositories has the commit where the App may write. */
	| { readonly kind: "nowhere" };

const held = (said: readonly Conclusion[]) => said.includes("failure");
/** Whether what was said of a commit lets it in. */
const goes = (said: readonly Conclusion[]) => !held(said) && (said.includes("success") || said.includes("neutral"));

/** Puts `verdict` on its commit, in the first of `repos` that has it. */
export async function publish(
	app: GithubApp,
	repos: readonly string[],
	{ passed, sha }: Verdict,
	run: string,
	report: string,
): Promise<Done> {
	for (const repo of repos) {
		const said = await app.said(repo, sha);
		if (said === undefined) continue;
		if (passed && held(said)) return { kind: "failedBefore", repo };
		// GitHub keeps the newest of a name: said twice after a restart changes nothing.
		await app.say(repo, sha, passed ? "success" : "failure", {
			run,
			title: passed ? "PASS" : "FAIL",
			// The report is written for the captain, and may name what a public repository should not show.
			summary: `${passed ? "An independent verifier passed" : "An independent verifier failed"} this commit. Its findings (${report.length} characters) are with its captain.`,
		});
		return { kind: "said", repo, result: passed ? "passed" : "failed" };
	}
	return { kind: "nowhere" };
}

/** Lets the commits a merge queue made go, for the pull requests that may. Answers how many it said now. */
export async function followQueue(app: GithubApp, repo: string): Promise<number> {
	let count = 0;
	for (const { commit, head } of await app.queue(repo)) {
		if (commit === head) continue;
		if (((await app.said(repo, commit)) ?? []).length > 0) continue;
		if (!goes((await app.said(repo, head)) ?? [])) continue;
		await app.say(repo, commit, "success", {
			run: `queue:${head}`,
			title: "PASS",
			summary: `In the merge queue: its pull request passed at ${head}.`,
		});
		count++;
	}
	return count;
}

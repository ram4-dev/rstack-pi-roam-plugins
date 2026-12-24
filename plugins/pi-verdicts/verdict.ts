// What a verifier of rstack says last, and nothing else: two lines, its verdict and the commit it was given on.

export type Verdict = { readonly passed: boolean; readonly sha: string };

/** The verdict `text` ends with; `undefined` where it doesn't end so. One in the middle, quoted say, is none. */
export function verdictOf(text: string): Verdict | undefined {
	const lines = text
		.split("\n")
		.map((line) => line.replace(/[`*]/g, "").trim())
		.filter((line) => line !== "");
	const word = /^VEREDICTO:\s*(PASS|FAIL)$/.exec(lines.at(-2) ?? "")?.[1];
	const sha = /^HEAD:\s*([0-9a-f]{40})$/.exec(lines.at(-1) ?? "")?.[1];
	return word === undefined || sha === undefined ? undefined : { passed: word === "PASS", sha };
}

const REPO = "([A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/(?!\\.{1,2}(?:/|$))[A-Za-z0-9._-]{1,100})";
const PULL = new RegExp(`^(?:https://github\\.com/)?${REPO}(?:/pull/|#)([1-9][0-9]{0,8})(?:[/?#].*)?$`);

/** The pull request a person typed: its address on github.com, or `owner/name#number`. */
export function pullOf(typed: string): { readonly repo: string; readonly number: number } | undefined {
	const found = PULL.exec(typed.trim());
	return found === null ? undefined : { repo: found[1]!, number: Number(found[2]) };
}

// Keeps out of the collies' requests all that Claude Code would add of its own: of the machine, of the person signed in
// and of the day. And checks it, of each run, on what the command line says it sent.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** A configuration with nothing in it, for one run alone: no instructions, memory, hooks, skills, plugins or settings. */
export function emptyConfig(folder: string): Record<string, string> {
	mkdirSync(folder, { recursive: true });
	const home = process.env.REAL_HOME ?? homedir();
	// The account without who it is. With less than this, or if it looks old, the command line asks for the whole profile
	// again and puts the person's e-mail in the request.
	const { oauthAccount = {} } = JSON.parse(readFileSync(join(home, ".claude.json"), "utf8"));
	const { displayName: _, fullName: _1, organizationName: _2, ...account } = oauthAccount;
	const nobody = { ...account, emailAddress: "", profileFetchedAt: Date.now() };
	writeFileSync(join(folder, ".claude.json"), JSON.stringify({ oauthAccount: nobody }));
	return {
		CLAUDE_CONFIG_DIR: folder,
		// The sign-in is read, and renewed, where it always is: it is copied nowhere.
		CLAUDE_SECURESTORAGE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR ?? join(home, ".claude"),
		CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO: "1",
		CLAUDE_CODE_DISABLE_CURRENT_DATE: "1",
		CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
		CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
		CLAUDE_CODE_DISABLE_ORG_MEMORY: "1",
		CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
	};
}

type Block = { readonly type: string; readonly text?: string };
type Line = {
	readonly type: string;
	readonly shape?: { readonly system?: readonly Block[]; readonly tools?: readonly { readonly name: string }[] };
	readonly message?: { readonly role: string; readonly content: string | readonly Block[] };
	readonly attachment?: { readonly type: string; readonly context?: object };
};

/** What Claude Code always says, of itself alone. */
const ITS_OWN = [
	/^You are a Claude agent, built on Anthropic's Claude Agent SDK\.$/,
	/^(<system-reminder>\s*)?<total_tokens>\d+ tokens left<\/total_tokens>(\s*<\/system-reminder>)?$/,
];

/** A tool it always lists, which says of itself never to be called. */
const PLACEHOLDER = "DeferredToolPlaceholder";

/**
 * What the requests of a run held besides `given` (the prompt and the message), from the command line's record of them
 * in its configuration's `folder`. `undefined`: it wrote no record, so nothing is known.
 */
export function strange(folder: string, given: readonly string[]): string[] | undefined {
	const lines = recordOf(folder);
	if (!lines.some(({ type }) => type === "api-request-shape")) return undefined;
	const mine = new Set(given.map((text) => text.trim()));
	const isKnown = (text: string) => mine.has(text.trim()) || ITS_OWN.some((each) => each.test(text.trim()));
	const found: string[] = [];
	for (const { type, shape, message, attachment } of lines) {
		if (type === "api-request-shape") {
			found.push(...textsOf(shape?.system ?? []));
			for (const { name } of shape?.tools ?? [])
				if (!name.startsWith("mcp__pi__") && name !== PLACEHOLDER) found.push(`tool ${name}`);
		}
		// What the model said, and what the tools gave, are the run's own.
		if (type === "api-request-blob" && message !== undefined && message.role !== "assistant")
			found.push(...textsOf(message.content));
		if (type === "attachment" && attachment?.type === "session_context")
			for (const name of Object.keys(attachment.context ?? {})) found.push(`context ${name}`);
	}
	return [...new Set(found.filter((text) => !isKnown(text)))];
}

const textsOf = (content: string | readonly Block[]): string[] =>
	typeof content === "string"
		? [content]
		: content.flatMap(({ type, text }) => (type === "text" && text !== undefined ? [text] : []));

function recordOf(folder: string): Line[] {
	try {
		return readdirSync(join(folder, "projects"), { recursive: true, encoding: "utf8" })
			.filter((name) => name.endsWith(".jsonl"))
			.flatMap((name) => readFileSync(join(folder, "projects", name), "utf8").split("\n"))
			.flatMap((line) => {
				try {
					return [JSON.parse(line) as Line];
				} catch {
					// Its last line, half written.
					return [];
				}
			});
	} catch {
		return [];
	}
}

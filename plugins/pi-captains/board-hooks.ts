// What the captain's and the flock's own `gh` does to pull requests, told to the board as it happens: that a session
// opened one is known from its command, not from what it says of itself.

import { reportError } from "@earendil-works/pi-roam/v1";
import { chord, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import type { PullSeen } from "./board-contract.ts";
import { type LogbookId, LogbookKind } from "./contract.ts";

const LINE = /^\s*https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/pull\/([1-9]\d{0,8})\s*$/gm;
const REPO = /(?:-R|--repo)[ =]["']?(?:https:\/\/github\.com\/|github\.com\/)?([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)/;

/** What a command that went well did to pull requests, by it and what it printed. */
export function pullsSeen(command: string, printed: string): PullSeen[] {
	const seen: PullSeen[] = [];
	if (/\bgh\s+pr\s+create\b/.test(command)) {
		// `gh` ends with the new one's address, alone in its line. Several: no telling which is new.
		const made = new Map([...printed.matchAll(LINE)].map((each) => [each[0].trim(), each]));
		const [only] = made.values();
		if (made.size === 1) seen.push({ what: "opened", repo: only![1]!, number: Number(only![2]) });
	}
	for (const [, rest = ""] of command.matchAll(/\bgh\s+pr\s+merge\b([^\n;&|]*)/g)) {
		const url = /github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/pull\/(\d+)/.exec(rest);
		const number = url?.[2] ?? /(?:^|\s)["']?#?([1-9]\d{0,8})["']?(?=\s|$)/.exec(rest)?.[1];
		seen.push({
			what: "merged",
			repo: url?.[1] ?? REPO.exec(rest)?.[1] ?? null,
			number: number === undefined ? null : Number(number),
		});
	}
	for (const [, repo, number] of command.matchAll(
		/\brepos\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/pulls\/([1-9]\d{0,8})\/merge\b/g,
	))
		if (/\bPUT\b/.test(command)) seen.push({ what: "merged", repo: repo!, number: Number(number) });
	return seen;
}

/** Every text in a result, wherever the tool put it. */
function textOf(value: unknown): string {
	if (typeof value === "string") return value;
	if (typeof value !== "object" || value === null) return "";
	return Object.values(value).map(textOf).join("\n");
}

export const boardHooks = (thing: LogbookId) => [
	hook(ToolTask, {
		afterTool: async (call, result, _api, context) => {
			const command = call.arguments.command;
			if (call.name !== "bash" || result.isError === true || typeof command !== "string") return undefined;
			const seen = pullsSeen(command, textOf([result.output, result.structuredOutput]));
			for (const each of seen)
				try {
					await chord(
						async (ctx) => (await getThingWith(LogbookKind, thing, "work", ctx)).sawPull(each, ctx),
						context,
					);
				} catch (error) {
					// The tool did its work: only the board knows less.
					reportError("collies: the board did not hear of a pull request", error, context);
				}
			return undefined;
		},
	}),
];

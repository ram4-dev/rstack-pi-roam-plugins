// A GitHub of the test's own: puts `fake-gh.mjs` first in the path as `gh`, so no test reaches the real one.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

type FakeIssue = {
	number: number;
	title: string;
	body: string;
	state: "OPEN" | "CLOSED";
	labels: string[];
	author: string;
	url: string;
	updatedAt: string;
	createdAt?: string;
	closedAt?: string;
	/** When each label was put on. */
	labelled?: [at: string, label: string][];
	comments?: object[];
	blockedBy?: object[];
	pulls?: object[];
};
/** A pull request; `closes`: the issues GitHub has it close, by `number` or `owner/name#number`. */
type FakePull = {
	number: number;
	title?: string;
	body?: string;
	state: "OPEN" | "MERGED";
	mergedAt?: string;
	updatedAt?: string;
	base?: string;
	closes?: (number | string)[];
};
type FakeRepo = { visibility: "PUBLIC" | "PRIVATE"; labels: string[]; issues: FakeIssue[]; pulls: FakePull[] };
export type FakeMode = "" | "heavy" | "offline" | "auth" | "limit" | "forbidden" | "lost";

export const RSTACK_LABELS = ["agent:ready", "agent:running", "agent:question", "agent:review", "agent:failed"];

export function fakeIssue(repo: string, number: number, more: Partial<FakeIssue> = {}): FakeIssue {
	return {
		number,
		title: `Issue ${number}`,
		body: "",
		state: "OPEN",
		labels: [],
		author: "octocat",
		url: `https://github.com/${repo}/issues/${number}`,
		updatedAt: "2026-12-20T10:00:00Z",
		...more,
	};
}

export function fakeGithub(repos: Record<string, Partial<FakeRepo>>) {
	const folder = mkdtempSync(join(tmpdir(), "fake-gh-"));
	const file = join(folder, "state.json");
	const calls = join(folder, "calls.jsonl");
	const full = Object.fromEntries(
		Object.entries(repos).map(([name, repo]) => [
			name,
			{ visibility: "PRIVATE", labels: [...RSTACK_LABELS], issues: [], pulls: [], ...repo } satisfies FakeRepo,
		]),
	);
	writeFileSync(file, JSON.stringify({ mode: "", repos: full }));
	const script = fileURLToPath(new URL("./fake-gh.mjs", import.meta.url));
	writeFileSync(join(folder, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
	chmodSync(join(folder, "gh"), 0o755);
	const before = process.env.PATH;
	process.env.PATH = `${folder}:${before}`;
	process.env.FAKE_GH = folder;
	const read = () => JSON.parse(readFileSync(file, "utf8")) as { mode: FakeMode; repos: Record<string, FakeRepo> };
	const change = (fn: (state: ReturnType<typeof read>) => void) => {
		const state = read();
		fn(state);
		writeFileSync(file, JSON.stringify(state));
	};
	const asked = () =>
		existsSync(calls)
			? readFileSync(calls, "utf8")
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line) as string[])
			: [];
	return {
		repo: (name: string) => read().repos[name]!,
		mode: (mode: FakeMode) =>
			change((state) => {
				state.mode = mode;
			}),
		change,
		/** The calls that write, each as one line. */
		writes: () => asked().flatMap((args) => (args.includes("--method") ? [args.join(" ")] : [])),
		calls: () => asked().length,
		/** The readings of merged pull requests. */
		looks: () => asked().filter((args) => args.some((arg) => arg.includes("states:[MERGED]"))).length,
		/** Nothing ever put `agent:ready` on, in any call; and gives the path back. */
		close: ({ readyAsked = false } = {}) => {
			process.env.PATH = before;
			delete process.env.FAKE_GH;
			const put = asked().filter((args) => args.includes("POST") && args.join(" ").includes("agent:ready"));
			rmSync(folder, { recursive: true, force: true });
			if (!readyAsked) assert.deepEqual(put, []);
		},
	};
}

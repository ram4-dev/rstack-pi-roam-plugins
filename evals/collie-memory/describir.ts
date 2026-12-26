// Writes `casos/indice.json`: the line each page has in the index, `about` and `when`, by a model that gets that page alone
// and what the plugin's own tool says of the two: nothing of the cases, nor of the other pages. Only for pages that have none: run it after
// adding some. Its result is kept in the repository, so every run compares the same index.

import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { WORLDS } from "./casos/todos.ts";
import { lineKey } from "./memoria.ts";
import { filler } from "./relleno.ts";

const FILE = new URL("./casos/indice.json", import.meta.url);
const kept = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, { about: string; when: string }>;
const source = readFileSync(new URL("../../plugins/pi-captains/wiki-tools.ts", import.meta.url), "utf8");
const said = /"(`about`: in a line[\s\S]*?)you see of it later\./.exec(source)?.[1]?.replace(/" \+\s+"/g, "");
if (said === undefined) throw new Error("wiki-tools.ts no longer says what about and when are");

const all = [
	...WORLDS.flatMap((world) => world.pages.map((page) => ({ ...page, key: lineKey(world, page.name) }))),
	...filler(40).map((page) => ({ ...page, key: page.name })),
].filter(({ key }) => kept[key] === undefined);
const system = `You keep a memory of pages, one per topic, in Spanish. You just wrote the page you are given; now you write its line in the index: ${said}you see of it later. Each takes at most 300 characters. Answer with JSON alone, no code fence: {"about": "…", "when": "…"}`;
const args = [
	...["-p", "--model", "claude-opus-5-6", "--effort", "low", "--tools", "", "--setting-sources", ""],
	...["--strict-mcp-config", "--no-session-persistence", "--output-format", "json", "--system-prompt", system],
];
let usd = 0;
const describe = ({ name, text, key }: (typeof all)[number], again = 3): Promise<void> =>
	new Promise((done, fail) => {
		const env = { ...process.env, HOME: process.env.REAL_HOME ?? process.env.HOME };
		const cli = execFile("claude", args, { env, timeout: 120_000 }, (error, out) => {
			if (error !== null) return fail(error);
			const { result, total_cost_usd } = JSON.parse(out);
			const { about, when } = JSON.parse(result.replace(/^```\w*\n|\n```$/g, ""));
			usd += total_cost_usd;
			// The plugin would refuse it, and the collie write it again.
			if (Math.max(about.length, when.length) > 300)
				return again > 0
					? describe({ name, text, key } as never, again - 1).then(done, fail)
					: fail(new Error(`${name}: longer than the plugin takes`));
			kept[key] = { about, when };
			done();
		});
		cli.stdin!.end(`<page name="${name}">\n${text}\n</page>`);
	});
try {
	for (let at = 0; at < all.length; at += 4) await Promise.all(all.slice(at, at + 4).map(describe));
} finally {
	writeFileSync(FILE, `${JSON.stringify(kept, null, "\t")}\n`);
	console.log(`${Object.keys(kept).length} pages described; ${usd.toFixed(3)} USD at the list price`);
}

// The Hex of whoever runs the tests must never be found, nor asked. Before any server starts, this process has a home of
// its own, and there a stand-in for Hex that answers as its CLI does (`fake-hex.mjs`), told by files what to do.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const HOME = mkdtempSync(join(tmpdir(), "dictation-home-"));
process.env.HOME = HOME;
process.env.TMPDIR = join(HOME, "tmp");
process.env.PATH = `${dirname(process.execPath)}:/usr/bin:/bin`;
delete process.env.XDG_DATA_HOME;
process.once("exit", () => rmSync(HOME, { recursive: true, force: true }));
mkdirSync(process.env.TMPDIR);

const BIN = join(HOME, ".local/bin/argenhex");
const MODEL = join(HOME, ".local/share/hex/models/cleanup-es");
/** Puts the stand-in where Hex is installed. */
export function installHex(): void {
	mkdirSync(dirname(BIN), { recursive: true });
	mkdirSync(MODEL, { recursive: true });
	writeFileSync(join(MODEL, "runtime.json"), "{}");
	const fake = fileURLToPath(new URL("fake-hex.mjs", import.meta.url));
	writeFileSync(BIN, `#!/bin/sh\nexec "${process.execPath}" --disable-warning=ExperimentalWarning "${fake}" "$@"\n`);
	chmodSync(BIN, 0o755);
}
export const removeHex = (): void => rmSync(BIN, { force: true });

export type Told = {
	/** What it hears. */
	readonly says?: string;
	/** Answers "busy" this many times first. */
	readonly busy?: number;
	/** Takes this long to transcribe. */
	readonly takes?: number;
	/** Its error, in place of a transcript. */
	readonly code?: string;
};
export function tellHex(told: Told): void {
	writeFileSync(join(HOME, "told.json"), JSON.stringify(told));
	writeFileSync(join(HOME, "asked.jsonl"), "");
}
export type Asked = { readonly args: readonly string[]; readonly bytes?: number; readonly mode?: string };
/** What it was asked to transcribe. */
export const askedOfHex = (): Asked[] =>
	readFileSync(join(HOME, "asked.jsonl"), "utf8")
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as Asked);

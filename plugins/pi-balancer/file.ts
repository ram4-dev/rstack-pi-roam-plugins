// rstack's file, followed: read as the server starts, when it changes, and before each choice, so none is made by an old
// one. What it last said that was valid is kept (`store.ts`), through a restart too: a file half written, broken or
// deleted never lets in more than it did.

import { unwatchFile, watchFile } from "node:fs";
import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { FileView } from "./contract.ts";
import { dispatchPath, readDispatch, viewOf } from "./dispatch.ts";
import { lines } from "./lines.ts";
import { BalancerStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
/** How often it is looked at: by its date, so an editor that replaces it is no different. */
const LOOK_MS = 2_000;

// One read at a time: an older one never lands on a newer.
const line = lines<"file">();

/** Reads the file under `home` now, and notes what it gave. */
export const refresh = (home: string, root: Root): Promise<void> =>
	line("file", async () => {
		const { path, named } = dispatchPath(home);
		const read = await readDispatch(path);
		await (await root.get(BalancerStore, {})).noteFile({ path, named, read }, root);
	});

/** Calls `changed` whenever the file under `home` does, until the answer is called. */
export function follow(home: string, changed: () => void): () => void {
	const { path } = dispatchPath(home);
	watchFile(path, { interval: LOOK_MS, persistent: false }, changed);
	return () => unwatchFile(path, changed);
}

/** The file as stored; `null`: there never was one. */
export function fileOf(
	rows: readonly { path: string; last: string; status: FileView["status"]; problem: string }[],
): FileView | null {
	const row = rows[0];
	if (row === undefined) return null;
	const { path, status, last, problem } = row;
	return { path, status, problem: problem === "" ? null : problem, dispatch: last === "" ? null : viewOf(last) };
}

// What was given to a mail server, on disk before its first byte goes. Pi's store may lose its last writes when the
// power goes, and it comes back older from a backup: this doesn't, and nothing in it is ever sent again by itself.

import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import { join } from "node:path";

/** `given`: nobody knows yet; `sent`: the server took it. */
export type Fate = "given" | "sent";
export class Given {
	readonly #folder: string;
	constructor(folder: string) {
		this.#folder = folder;
	}
	/** Makes its folder, and answers all there is. */
	open(): Map<string, { readonly fate: Fate; readonly at: number }> {
		const found = new Map<string, { fate: Fate; at: number }>();
		mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
		for (const name of readdirSync(this.#folder)) {
			const id = /^([\w-]+)\.json$/.exec(name)?.[1];
			if (id === undefined) continue;
			try {
				const { fate, at } = JSON.parse(readFileSync(join(this.#folder, name), "utf8")) as Record<string, unknown>;
				found.set(id, { fate: fate === "sent" ? "sent" : "given", at: Number(at) || 0 });
			} catch {
				// There, and not to be read: all it can say is that it was given.
				found.set(id, { fate: "given", at: 0 });
			}
		}
		return found;
	}
	async say(id: string, fate: Fate, at: number): Promise<void> {
		const path = join(this.#folder, `${id}.json`);
		const file = await open(`${path}.tmp`, "w", 0o600);
		try {
			await file.writeFile(JSON.stringify({ fate, at }));
			await file.sync();
		} finally {
			await file.close();
		}
		await rename(`${path}.tmp`, path);
		await this.#settle();
	}
	/** It didn't go, and the server said so. */
	async forget(id: string): Promise<void> {
		await rm(join(this.#folder, `${id}.json`), { force: true });
	}
	/** The names too: without it a new file may not be there after a cut. */
	async #settle(): Promise<void> {
		// Windows opens no folder; there the file's own flush is all there is.
		if (process.platform === "win32") return;
		const folder = await open(this.#folder, "r");
		try {
			await folder.sync();
		} finally {
			await folder.close();
		}
	}
}

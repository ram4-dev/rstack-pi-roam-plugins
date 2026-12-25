// WhatsApp 0.1.2 as it was published, taken from this repository's history, and a copy made by it: never one made by
// hand to look like it.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import type { Line } from "../line.ts";
import { ANA, BRUNO, GROUP, HISTORY, ME, message, type Outside, outside, ROOT } from "./world.ts";

export const OLD = "2c7fe77";
export const ID = "00000000-0000-4000-8000-000000000001";
/** Its files, as in a folder of a person's plugins. */
export function oldPlugin(): { work: string; folder: string } {
	const work = mkdtempSync(join(tmpdir(), "wa-012-"));
	const folder = join(work, "pi-whatsapp");
	mkdirSync(folder);
	execSync(`git -C "${ROOT}" archive ${OLD} | tar x -C "${folder}"`);
	symlinkSync(join(ROOT, "node_modules"), join(work, "node_modules"));
	return { work, folder };
}
/** In place of what is there, as an update does. */
export const newFiles = (folder: string): void =>
	void execSync(
		`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
	);
export async function oldLine(plugin: string) {
	const { Line: OldLine } = (await import(pathToFileURL(join(plugin, "line.ts")).href)) as {
		Line: typeof import("../line.ts").Line;
	};
	return OldLine;
}
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
export const naming = (text: string, who: string, more: object = {}) =>
	message(GROUP, { extendedTextMessage: { text, contextInfo: { mentionedJid: [ME] } } }, { who, ...more });

/** Linked by 0.1.2, with chats, a mention not read and the keys of some hundred sessions; and stopped. */
export async function madeByOld(plugin: string) {
	const OldLine = await oldLine(plugin);
	const folder = mkdtempSync(join(tmpdir(), "wa-copy-"));
	const key = randomBytes(32);
	const out = outside();
	const line = new OldLine({ folder, id: ID, key, changed: () => undefined });
	await line.start(true);
	await out.scan();
	await out.emit("messaging-history.set", HISTORY());
	await out.arrive(naming("@Nadie ¿venís el sábado?", BRUNO, { id: "NOMBRE" }));
	await out.arrive(message(ANA, "¿Lo viste?", { id: "ANA9" }));
	const session = Object.fromEntries(Array.from({ length: 300 }, (_, at) => [`p${at}.0`, randomBytes(400)]));
	await out.state.config!.auth.keys.set({ session });
	await wait();
	await line.stop();
	out.end();
	return { folder, key };
}
export const pathOf = (folder: string) => join(folder, `${ID}.db`);
/** All that 0.1.2 has in its file, read by nobody's code but SQLite's. */
export function contents(folder: string): Record<string, unknown[]> {
	const db = new DatabaseSync(pathOf(folder), { readOnly: true });
	try {
		return Object.fromEntries(
			["sealed", "alias", "person", "chat", "msg", "reaction"].map((table) => [
				table,
				db.prepare(`select * from ${table}`).all(),
			]),
		);
	} finally {
		db.close();
	}
}
/** Whether `Made`, of whichever version, comes back linked, with its chats and its keys whole, and can send. */
export async function works(Made: new (parts: never) => Line, folder: string, key: Buffer) {
	const out: Outside = outside();
	const line = new Made({ folder, id: ID, key, changed: () => undefined } as never);
	try {
		await line.resume();
		await wait();
		const keys = await out.state.config?.auth.keys.get(
			"session",
			Array.from({ length: 300 }, (_, at) => `p${at}.0`),
		);
		return {
			state: line.status.state,
			sockets: out.state.sockets,
			keys: Object.values(keys ?? {}).filter((each) => (each as Uint8Array).length === 400).length,
			chats: line.copy.list("all", "", 50).chats.map(({ name }) => name),
			sent: (await line.send(ANA, "Hola", undefined)) !== "" && out.sent.length,
			heard: out.heard,
		};
	} finally {
		await line.stop();
		out.end();
	}
}

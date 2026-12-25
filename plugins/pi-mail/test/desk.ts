// Letters without a Pi around them: the store and the accounts, invented; the server, `smtp-server.ts`. Run as a
// program it is a Pi that dies: `desk.ts <folder> <address> <step> <send|look>`.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { Letters, type LettersKeep, type LettersPace, type Post } from "../letters.ts";
import type { Tried, Written } from "../letters-store.ts";
import { setWorld } from "../network.ts";

export const NADIE = "nadie" as PersonId;
export const FROM = "nadie.de.prueba@icloud.com";
export const PASS = "abcd-efgh-ijkl-mnop";
export const QUICK: LettersPace = {
	undo: 40,
	copy: [40, 80],
	look: [40, 80],
	patience: 1_500,
	grace: 200,
	kept: [40, 80],
	mend: 60,
	ask: 500,
};

/** The rows in a file, whole at each change: what a real store has after a commit. */
export function keepIn(folder: string) {
	const path = join(folder, "rows.json");
	const read = (): Written[] => {
		try {
			return JSON.parse(readFileSync(path, "utf8")) as Written[];
		} catch {
			return [];
		}
	};
	const write = (rows: readonly Written[]) => {
		writeFileSync(`${path}.tmp`, JSON.stringify(rows));
		renameSync(`${path}.tmp`, path);
	};
	const froms = new Map<string, Tried>();
	return {
		...{ read, write },
		froms: async () => [...froms.values()],
		mark: async (row: Tried) => void froms.set(`${row.account} ${row.address}`, row),
		all: async () => read(),
		one: async (id: string) => read().find((row) => row.id === id),
		swap: async (was: number, row: Written) => {
			const rows = read();
			if ((rows.find(({ id }) => id === row.id)?.stamp ?? 0) !== was) return false;
			write([...rows.filter(({ id }) => id !== row.id), row]);
			return true;
		},
		drop: async (id: string, was: number) => {
			const rows = read();
			if (rows.find((row) => row.id === id)?.stamp !== was) return false;
			write(rows.filter((row) => row.id !== id));
			return true;
		},
	};
}
export function postOf(more: Partial<Post> = {}) {
	/** What is among the sent, by its `Message-ID`. */
	const sent = new Map<string, string[]>();
	const post: Post = {
		senders: () => [{ account: "a", address: FROM, name: "Nadie" }],
		mine: () => [FROM],
		may: (owner, account, address) => owner === NADIE && account === "a" && address === FROM,
		signedAs: () => "Nadie",
		way: async () => ({
			way: { host: "smtp.mail.me.com", port: 587, later: true },
			users: [FROM],
			login: async () => ({ pass: PASS }),
		}),
		keeps: () => false,
		main: () => FROM,
		named: () => 1,
		sentFrom: async (_account, msgid) => (sent.has(msgid) ? FROM : undefined),
		keepSent: async (_account, msgid, mail) => {
			if (sent.has(msgid)) return FROM;
			sent.set(msgid, [mail.toString()]);
			return undefined;
		},
		wantSent: () => undefined,
		original: async () => ({
			...{ account: "a", thread: "t", got: FROM, msgid: "<o@x.example>", refs: [], replyTo: [], to: [], cc: [] },
			...{ from: { name: "Ana", address: "ana@x.example" }, subject: "Uno", at: 0, text: "Hola" },
		}),
		file: async () => {
			throw new Error("none");
		},
		...more,
	};
	return { post, sent };
}
export function lettersIn(
	folder: string,
	{
		post,
		pace = QUICK,
		keep = keepIn(folder),
	}: { post?: Post; pace?: LettersPace; keep?: LettersKeep & Pick<ReturnType<typeof keepIn>, "read" | "write"> } = {},
) {
	mkdirSync(folder, { recursive: true });
	const letters = new Letters({ keep, post: post ?? postOf().post, folder, changed: () => undefined, pace });
	return { letters, keep };
}
export const TONGUE = { lang: "es", zone: "UTC" } as const;
/** One to Ana, kept, and what sends it. */
export async function draft(letters: Letters, body = "<div>Hola</div>") {
	const { id, rev, account, from } = await letters.begin(NADIE, { account: "a", how: "new", ...TONGUE });
	const seen = {
		...{ id, account, from: from.address, to: [{ name: "Ana", address: "ana@x.example" }], cc: [], bcc: [] },
		subject: "Prueba",
	};
	const kept = await letters.keep(NADIE, { ...seen, rev, body, quoted: false });
	if (kept.kind !== "kept") throw new Error(kept.kind);
	return { id, seen: { ...seen, rev: kept.rev, files: [], again: false, sure: false } };
}
export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

if (process.argv[1]?.endsWith("desk.ts")) {
	const [folder = "", port = "", at = "", ca = ""] = process.argv.slice(2);
	setWorld({
		ca: readFileSync(ca, "utf8"),
		route: { "smtp.mail.me.com:587": { address: "127.0.0.1", port: Number(port) } },
		step: (step) => {
			if (step === at) process.kill(process.pid, "SIGKILL");
		},
	});
	const { letters } = lettersIn(folder);
	await letters.start();
	const { seen } = await draft(letters);
	await letters.send(NADIE, seen);
	await pause(3_000);
	await letters.stop();
}

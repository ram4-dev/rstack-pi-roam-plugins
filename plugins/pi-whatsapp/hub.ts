// Every line of this Pi, one a person. Whoever asks says who they are, and nothing is answered about another person's.

import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Line as Status } from "./contract.ts";
import { Copy } from "./copy.ts";
import type { Incoming, Unread } from "./inbox.contract.ts";
import { Line, world } from "./line.ts";
import type { Kept } from "./store.ts";
import { type Trouble, WhatsappError } from "./trouble.ts";

/** Where lines and their keys are kept: Pi's store and vault. */
export type Keep = {
	readonly lines: () => Promise<readonly Kept[]>;
	readonly put: (row: Kept) => Promise<void>;
	readonly choose: (owner: PersonId, model: ModelChoice) => Promise<void>;
	readonly drop: (owner: PersonId) => Promise<void>;
	readonly secret: (token: string) => Promise<Buffer>;
	readonly hide: (secret: Buffer) => Promise<string>;
	readonly forget: (token: string) => Promise<void>;
};
type Open = { row: Kept; readonly line: Line };
const NONE: Status = { state: "off", name: "", phone: "", unread: 0, filling: false };

export class Hub {
	readonly #folder: string;
	readonly #keep: Keep;
	readonly #changed: () => void;
	readonly #open = new Map<PersonId, Open>();
	/** Whose key the vault didn't give, or whose copy couldn't be opened: what is theirs stays, until it can. */
	readonly #locked = new Map<PersonId, Trouble>();
	readonly #asking = new Set<PersonId>();
	/** Linking and unlinking, one at a time. */
	#turn: Promise<unknown> = Promise.resolve();
	#closing = false;

	constructor(parts: { cacheDir: string; keep: Keep; changed: () => void }) {
		this.#folder = join(parts.cacheDir, "ram4.whatsapp");
		this.#keep = parts.keep;
		this.#changed = parts.changed;
	}
	async start(): Promise<void> {
		const rows = await this.#keep.lines();
		const known = new Set(rows.map(({ id }) => id));
		if (existsSync(this.#folder))
			for (const name of readdirSync(this.#folder)) {
				const id = /^([0-9a-f-]{36})/.exec(name)?.[1];
				if (id !== undefined && !known.has(id)) Copy.remove(this.#folder, id);
			}
		for (const row of rows) await this.#next(() => this.#resume(row)).catch(() => undefined);
		this.#changed();
	}
	async #resume(row: Kept): Promise<void> {
		this.#locked.delete(row.owner);
		try {
			await this.#begin(row, await this.#keep.secret(row.token)).resume();
		} catch (error) {
			world().heard?.(error);
			if (!this.#open.has(row.owner))
				this.#locked.set(row.owner, error instanceof WhatsappError ? error.trouble : "vault");
		}
		this.#changed();
	}
	async stop(): Promise<void> {
		this.#closing = true;
		await this.#turn;
		await Promise.all([...this.#open.values()].map(({ line }) => line.stop()));
	}
	#begin(row: Kept, key: Buffer): Line {
		const line = new Line({ folder: this.#folder, id: row.id, key, changed: this.#changed });
		this.#open.set(row.owner, { row, line });
		return line;
	}
	#next<T>(fn: () => Promise<T>): Promise<T> {
		const mine = this.#turn.then(() => {
			if (this.#closing) throw new WhatsappError("network");
			return fn();
		});
		this.#turn = mine.catch(() => undefined);
		return mine;
	}

	status(owner: PersonId): { line: Status; model: ModelChoice | null } {
		const open = this.#open.get(owner);
		const locked = this.#locked.get(owner);
		const none: Status = locked === undefined ? NONE : { ...NONE, state: "stopped", trouble: locked };
		return { line: open?.line.status ?? none, model: open?.row.model ?? null };
	}
	waiting(owner: PersonId): number {
		return this.#open.get(owner)?.line.waiting ?? 0;
	}
	/** For the Inbox to say what needs the person (`inbox.contract.ts`): what isn't read, and one of those as it is now. */
	unreadSince(owner: PersonId, since: number): Unread[] {
		return this.#open.get(owner)?.line.copy.unreadSince(since) ?? [];
	}
	saved(owner: PersonId, chat: string): boolean {
		return this.#open.get(owner)?.line.copy.saved(chat) ?? false;
	}
	unreadOne(owner: PersonId, chat: string, id: string): Incoming | undefined {
		return this.#open.get(owner)?.line.copy.unreadOne(chat, id);
	}
	line(owner: PersonId): Line {
		const open = this.#open.get(owner);
		if (open === undefined) throw new WhatsappError("gone");
		return open.line;
	}
	/** The person's line, made if there is none: one whose key the vault doesn't give is made anew. */
	async #made(owner: PersonId): Promise<Line> {
		const open = this.#open.get(owner);
		if (open !== undefined) return open.line;
		const before = (await this.#keep.lines()).find((row) => row.owner === owner);
		const key = randomBytes(32);
		const row: Kept = {
			...{ owner, id: randomUUID(), token: await this.#keep.hide(key), made: Date.now() },
			model: before?.model ?? null,
		};
		try {
			await this.#keep.put(row);
		} catch (error) {
			await this.#keep.forget(row.token);
			throw error;
		}
		if (before !== undefined) {
			await this.#keep.forget(before.token).catch(() => undefined);
			Copy.remove(this.#folder, before.id);
		}
		this.#locked.delete(owner);
		return this.#begin(row, key);
	}
	link(owner: PersonId): Promise<void> {
		return this.#next(async () => (await this.#made(owner)).showQr());
	}
	/** WhatsApp may take its time: meanwhile it can be cancelled, and Pi can stop. */
	async code(owner: PersonId, phone: string): Promise<void> {
		const line = await this.#next(() => this.#made(owner));
		await line.requestCode(phone);
	}
	retry(owner: PersonId): Promise<void> {
		return this.#next(async () => {
			const { line } = this.#open.get(owner) ?? {};
			if (line === undefined) {
				const row = this.#locked.has(owner) && (await this.#keep.lines()).find((each) => each.owner === owner);
				if (row) await this.#resume(row);
				return;
			}
			const { state, trouble } = line.status;
			if (state === "waiting" || (state === "stopped" && (trouble === "replaced" || trouble === "outdated")))
				await line.resume();
		});
	}
	unlink(owner: PersonId): Promise<void> {
		return this.#next(async () => {
			const open = this.#open.get(owner);
			const row = open?.row ?? (await this.#keep.lines()).find((each) => each.owner === owner);
			if (row === undefined) return;
			this.#open.delete(owner);
			this.#locked.delete(owner);
			this.#changed();
			if (open !== undefined) {
				await open.line.logout();
				await open.line.stop();
			}
			Copy.remove(this.#folder, row.id);
			await this.#keep.forget(row.token);
			await this.#keep.drop(owner);
			this.#changed();
		});
	}
	async choose(owner: PersonId, model: ModelChoice): Promise<void> {
		const open = this.#open.get(owner);
		if (open === undefined) throw new WhatsappError("gone");
		await this.#keep.choose(owner, model);
		open.row = { ...open.row, model };
		this.#changed();
	}
	/** One question at a time each: they are paid for. */
	async asked<T>(owner: PersonId, fn: () => Promise<T>): Promise<T> {
		if (this.#asking.has(owner)) throw new WhatsappError("busy");
		this.#asking.add(owner);
		try {
			return await fn();
		} finally {
			this.#asking.delete(owner);
		}
	}
}

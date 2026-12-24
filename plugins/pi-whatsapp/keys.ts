// The linked device's keys: whoever has them is the person in WhatsApp. They change with every message, too often for
// the vault, so they are kept beside the copy, each sealed with a key that only the vault has.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
	type AuthenticationCreds,
	type AuthenticationState,
	BufferJSON,
	initAuthCreds,
	proto,
	type SignalDataSet,
	type SignalDataTypeMap,
} from "./vendor/whatsapp-libs.cjs";

export const KEYS_SHAPE =
	"create table if not exists sealed (type text not null, id text not null, value blob not null, primary key (type, id)) without rowid;";
const CREDS = "creds";
const PENDING = "pending";

export class Keys {
	readonly #db: DatabaseSync;
	readonly #key: Buffer;
	constructor(db: DatabaseSync, key: Buffer) {
		this.#db = db;
		this.#key = key;
	}
	#seal(type: string, id: string, value: unknown): Buffer {
		const iv = randomBytes(12);
		const cipher = createCipheriv("aes-256-gcm", this.#key, iv);
		// Bound to its place: one row can't stand in for another.
		cipher.setAAD(Buffer.from(JSON.stringify([type, id])));
		const sealed = Buffer.concat([cipher.update(JSON.stringify(value, BufferJSON.replacer), "utf8"), cipher.final()]);
		return Buffer.concat([iv, cipher.getAuthTag(), sealed]);
	}
	#read(type: string, id: string): unknown {
		const row = this.#db.prepare("select value from sealed where type = ? and id = ?").get(type, id);
		if (row === undefined) return undefined;
		const value = Buffer.from(row.value as Uint8Array);
		const open = createDecipheriv("aes-256-gcm", this.#key, value.subarray(0, 12));
		open.setAAD(Buffer.from(JSON.stringify([type, id])));
		open.setAuthTag(value.subarray(12, 28));
		return JSON.parse(
			Buffer.concat([open.update(value.subarray(28)), open.final()]).toString("utf8"),
			BufferJSON.reviver,
		);
	}
	#put(type: string, id: string, value: unknown): void {
		this.#db
			.prepare("insert or replace into sealed (type, id, value) values (?, ?, ?)")
			.run(type, id, this.#seal(type, id, value));
	}
	saveCreds(creds: AuthenticationCreds): void {
		this.#put(CREDS, "", creds);
	}
	/** The code on its way to a phone, so a restart doesn't lose it. */
	pending<T>(): T | undefined {
		try {
			return this.#read(PENDING, "") as T | undefined;
		} catch {
			return undefined;
		}
	}
	setPending(value: unknown): void {
		if (value === undefined) this.#db.prepare("delete from sealed where type = ?").run(PENDING);
		else this.#put(PENDING, "", value);
	}
	clear(): void {
		this.#db.exec("delete from sealed");
	}
	/**
	 * As Baileys asks for them. If they can't be opened, as after the vault lost its key, there are none, and nothing is
	 * deleted: they go when the person links again. A disk that fails to read isn't that, and is told.
	 */
	state(): AuthenticationState {
		let creds: AuthenticationCreds | undefined;
		try {
			creds = this.#read(CREDS, "") as AuthenticationCreds | undefined;
		} catch (error) {
			if ((error as { errcode?: number }).errcode !== undefined) throw error;
		}
		const db = this.#db;
		async function* ids(type: string): AsyncIterable<string> {
			for (const { id } of db.prepare("select id from sealed where type = ?").all(type)) yield id as string;
		}
		return {
			creds: creds ?? initAuthCreds(),
			keys: {
				get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
					const found: { [id: string]: SignalDataTypeMap[T] } = {};
					for (const id of ids) {
						const value = this.#read(type, id);
						if (value === undefined) continue;
						found[id] = (
							type === "app-state-sync-key"
								? proto.Message.AppStateSyncKeyData.fromObject(value as object)
								: value
						) as SignalDataTypeMap[T];
					}
					return found;
				},
				set: async (data: SignalDataSet) => {
					// All or none: half a session written can't be read again.
					this.#db.exec("begin immediate");
					try {
						for (const [type, values] of Object.entries(data))
							for (const [id, value] of Object.entries(values ?? {}))
								if (value === null || value === undefined)
									this.#db.prepare("delete from sealed where type = ? and id = ?").run(type, id);
								else this.#put(type, id, value);
						this.#db.exec("commit");
					} catch (error) {
						this.#db.exec("rollback");
						throw error;
					}
				},
				clear: async () => {
					this.#db.exec(`delete from sealed where type not in ('${CREDS}', '${PENDING}')`);
				},
				listIds: (type) => ids(type),
			},
		};
	}
}

// Hands one mail to a server, once. What matters is when it stops being ours: until `giving` said yes nothing of the
// mail was given, and any failure means it didn't go. After it, only the server's own answer says so; no answer, and
// nobody knows.

import { connect as plainSocket, type Socket } from "node:net";
import { connect as tlsSocket } from "node:tls";
import { placeOf, world } from "./network.ts";
import type { SendTrouble } from "./send-troubles.ts";
import { MailError, type Trouble, troubleOf } from "./trouble.ts";

export class SendError extends Error {
	readonly trouble: SendTrouble;
	/** The server's numbers, `550 5.7.1`; `""`: it didn't answer. */
	readonly code: string;
	readonly people: readonly string[];
	/** Given, and no answer: it may have gone. */
	readonly unknown: boolean;
	constructor(trouble: SendTrouble, more: { code?: string; people?: readonly string[]; unknown?: boolean } = {}) {
		super(`mail: ${trouble}`);
		this.trouble = trouble;
		this.code = more.code ?? "";
		this.people = more.people ?? [];
		this.unknown = more.unknown ?? false;
	}
}

type Answer = { readonly code: number; readonly status: string; readonly lines: readonly string[] };
const numbers = ({ code, status }: Answer): string => (status === "" ? `${code}` : `${code} ${status}`);
const isGood = ({ code }: Answer): boolean => code >= 200 && code < 300;
const MOST = 64 * 1024;

/** One connection, a line and its answer at a time. */
class Line {
	#socket: Socket;
	#text = "";
	#ended: unknown;
	#heard = Promise.withResolvers<void>();
	constructor(socket: Socket) {
		this.#socket = socket;
		this.#listen();
	}
	#listen(): void {
		const wake = () => {
			this.#heard.resolve();
			this.#heard = Promise.withResolvers<void>();
		};
		this.#socket.on("data", (part: Buffer) => {
			this.#text += part.toString("latin1");
			if (this.#text.length > MOST) this.#socket.destroy(new MailError("server"));
			wake();
		});
		const end = (error?: unknown) => {
			this.#ended ??= error instanceof Error ? error : Object.assign(new Error("closed"), { code: "ECONNRESET" });
			wake();
		};
		this.#socket.on("error", end);
		this.#socket.on("close", end);
	}
	async answer(ms: number): Promise<Answer> {
		// Never by the clock on the wall: put back, it would wait for ever.
		const late = AbortSignal.timeout(ms);
		const wake = () => this.#heard.resolve();
		for (;;) {
			const whole = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: ([^\n]*))?\r?\n/.exec(this.#text);
			if (whole !== null) {
				this.#text = this.#text.slice(whole[0].length);
				const lines = whole[0]
					.trimEnd()
					.split("\n")
					.map((each) => each.slice(4).trim());
				return { code: Number(whole[1]), status: /^\d\.\d{1,3}\.\d{1,3}\b/.exec(lines.at(-1)!)?.[0] ?? "", lines };
			}
			if (/^(?!\d{3}[ \-\r])[^\n]*\n/.test(this.#text)) throw new MailError("server");
			if (this.#ended !== undefined) throw this.#ended;
			if (late.aborted) throw Object.assign(new Error("silent"), { code: "ETIMEDOUT" });
			late.addEventListener("abort", wake, { once: true });
			await this.#heard.promise;
			late.removeEventListener("abort", wake);
		}
	}
	write(bytes: Buffer | string): void {
		this.#socket.write(bytes);
	}
	ask(line: string, ms = 60_000): Promise<Answer> {
		if (/[\r\n\0]/.test(line)) throw new MailError("server");
		this.write(`${line}\r\n`);
		return this.answer(ms);
	}
	/** The same connection, closed to others from here on. */
	async secure(host: string, ca: string | undefined): Promise<void> {
		// Said before the lock was on: somebody in between put it there.
		if (this.#text !== "") throw new MailError("server");
		this.#socket.removeAllListeners();
		this.#socket = await shaken(tlsSocket({ socket: this.#socket, ...lock(host, ca) }));
		this.#listen();
	}
	close(): void {
		this.#socket.destroy();
	}
}
const lock = (host: string, ca: string | undefined) => ({
	...{ servername: host, rejectUnauthorized: true, minVersion: "TLSv1.2" as const },
	...(ca === undefined ? {} : { ca }),
});
const shaken = <T extends Socket>(socket: T, on = "secureConnect"): Promise<T> =>
	new Promise((resolve, reject) => {
		const timer = setTimeout(() => socket.destroy(Object.assign(new Error("silent"), { code: "ETIMEDOUT" })), 30_000);
		const end = (error?: unknown) => {
			clearTimeout(timer);
			socket.removeListener("close", end);
			reject(error instanceof Error ? error : Object.assign(new Error("closed"), { code: "ECONNRESET" }));
		};
		socket.once("error", end);
		socket.once("close", end);
		socket.once(on, () => {
			clearTimeout(timer);
			socket.removeListener("error", end);
			socket.removeListener("close", end);
			resolve(socket);
		});
	});

export type Way = {
	readonly host: string;
	readonly port: number;
	/** The lock comes after the greeting (`STARTTLS`), and without it nothing is said. */
	readonly later: boolean;
};
export type Handing = {
	readonly way: Way;
	/** Who to sign in as, in the order to try. */
	readonly users: readonly string[];
	readonly login: () => Promise<{ readonly pass: string } | { readonly accessToken: string }>;
	readonly from: string;
	readonly to: readonly string[];
	readonly mail: Buffer;
	/** The server is ready for the mail: `false` keeps it here. It is only given after. */
	readonly giving: () => Promise<boolean>;
	readonly stopped: AbortSignal;
	/** How long the server may take to answer for a mail it has whole. */
	readonly patience?: number;
};

const HELLO = "EHLO [127.0.0.1]";
async function hello(line: Line): Promise<{ readonly auth: string; readonly size: number }> {
	const said = await line.ask(HELLO);
	if (!isGood(said)) throw new MailError(said.code >= 400 && said.code < 500 ? "unavailable" : "server");
	const of = (name: string) =>
		said.lines
			.slice(1)
			.find((each) => new RegExp(`^${name}\\b`, "i").test(each))
			?.slice(name.length)
			.trim() ?? "";
	return { auth: of("AUTH").toUpperCase(), size: Number(/^\d+$/.exec(of("SIZE"))?.[0] ?? 0) };
}
/** What a refused sign-in means: by its number, then by its words, which are only read here. */
function refusal(answer: Answer): Trouble {
	const words = answer.lines.join(" ");
	if (answer.status === "5.7.9" || /application-specific|app[- ]password/i.test(words)) return "appPassword";
	if (answer.status === "5.7.14" || /web browser|web ?login/i.test(words)) return "web";
	if (/too many|rate|exceeded/i.test(words)) return "tooMany";
	return answer.code >= 400 && answer.code < 500 ? "unavailable" : "password";
}
async function signIn(line: Line, { users, login }: Handing): Promise<void> {
	const given = await login();
	let refused: Answer | undefined;
	for (const user of users) {
		if ("accessToken" in given) {
			const proof = Buffer.from(`user=${user}\x01auth=Bearer ${given.accessToken}\x01\x01`).toString("base64");
			let said = await line.ask(`AUTH XOAUTH2 ${proof}`);
			// It says why, and waits for a word before it says no.
			if (said.code === 334) said = await line.ask("");
			if (isGood(said)) return;
			refused = said;
		} else {
			const proof = Buffer.from(`\0${user}\0${given.pass}`).toString("base64");
			const said = await line.ask(`AUTH PLAIN ${proof}`);
			if (isGood(said)) return;
			refused = said;
		}
		if (refusal(refused) !== "password") break;
	}
	const trouble = refused === undefined ? "password" : refusal(refused);
	throw new SendError(trouble === "password" && "accessToken" in given ? "expired" : trouble, {
		code: refused === undefined ? "" : numbers(refused),
	});
}
function sorted(answer: Answer, otherwise: SendTrouble): SendTrouble {
	const words = answer.lines.join(" ");
	if (answer.code === 552 || answer.status === "5.3.4" || answer.status === "5.2.3") return "big";
	if (/^[45]\.4\.5$/.test(answer.status) || /(daily|sending|message) (user )?(sending )?(limit|quota)/i.test(words))
		return "limit";
	// «Not now», whatever it was about.
	if (answer.code < 500) return "unavailable";
	return otherwise;
}
const sayNo = (answer: Answer, otherwise: SendTrouble, people?: readonly string[]) => {
	const trouble = sorted(answer, otherwise);
	return new SendError(trouble, {
		code: numbers(answer),
		...(people === undefined || trouble !== "people" ? {} : { people }),
	});
};

/** Resolves once the server said that it took the mail; else, a `SendError`. */
export async function hand(asked: Handing): Promise<void> {
	const { way, from, to, mail, giving, stopped, patience = 5 * 60_000 } = asked;
	let line: Line | undefined;
	let given = false;
	const stop = () => line?.close();
	stopped.addEventListener("abort", stop, { once: true });
	try {
		const { address, port } = await placeOf(way.host, way.port);
		const { ca } = world();
		stopped.throwIfAborted();
		line = new Line(
			way.later
				? await shaken(plainSocket({ host: address, port }), "connect")
				: await shaken(tlsSocket({ host: address, port, ...lock(way.host, ca) })),
		);
		if (stopped.aborted) throw new MailError("network");
		const greeting = await line.answer(30_000);
		if (!isGood(greeting)) throw sayNo(greeting, "unavailable");
		let can = await hello(line);
		if (way.later) {
			const said = await line.ask("STARTTLS");
			if (!isGood(said)) throw new SendError("certificate", { code: numbers(said) });
			await line.secure(way.host, ca);
			// What it said without the lock doesn't count.
			can = await hello(line);
		}
		if (can.size > 0 && mail.length > can.size) throw new SendError("big");
		await signIn(line, asked);
		const sender = await line.ask(`MAIL FROM:<${from}>${can.size > 0 ? ` SIZE=${mail.length}` : ""}`);
		if (!isGood(sender)) throw sayNo(sender, "from");
		const no: string[] = [];
		let last: Answer | undefined;
		for (const each of to) {
			const said = await line.ask(`RCPT TO:<${each}>`);
			if (isGood(said)) continue;
			no.push(each);
			last = said;
		}
		// All or none: sent again to all, those who had it would have it twice.
		if (last !== undefined) throw sayNo(last, "people", no);
		const ready = await line.ask("DATA", 120_000);
		if (ready.code !== 354) throw sayNo(ready, "from");
		if (!(await giving())) throw new SendError("stopped");
		if (stopped.aborted) throw new MailError("network");
		given = true;
		line.write(mail.toString("latin1").replace(/^\./gm, ".."));
		line.write("\r\n.\r\n");
		const said = await line.answer(patience);
		if (!isGood(said)) {
			given = false;
			// `from` comes this late from Apple.
			throw sayNo(said, /from address|not one of your addresses/i.test(said.lines.join(" ")) ? "from" : "content");
		}
		line.write("QUIT\r\n");
	} catch (error) {
		world().heard?.(error);
		if (error instanceof SendError) throw error;
		throw new SendError(troubleOf(error), { unknown: given });
	} finally {
		stopped.removeEventListener("abort", stop);
		line?.close();
	}
}

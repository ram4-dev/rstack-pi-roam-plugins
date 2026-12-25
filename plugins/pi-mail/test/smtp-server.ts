// A mail server to send through, for tests: it takes a mail as Gmail or iCloud would, delivers it to nobody, and fails
// where it is told to. What counts is `got`: what it took, and how many times.
import { createServer as createPlain, type Socket } from "node:net";
import { createServer, TLSSocket } from "node:tls";

export type Taken = { readonly from: string; readonly to: readonly string[]; readonly raw: string };
type Options = {
	readonly certs: { readonly key: string; readonly cert: string };
	/** The lock comes after the greeting. */
	readonly later: boolean;
	readonly user: string;
	readonly pass: () => string;
	readonly tokens?: ReadonlySet<string>;
	/** Whom it lets write from where. */
	readonly may: (address: string) => boolean;
	readonly took: (mail: Taken) => void;
};
export type SmtpServer = Awaited<ReturnType<typeof smtpServer>>;
export async function smtpServer({ certs, later, user, pass, tokens = new Set(), may, took }: Options) {
	const got: Taken[] = [];
	const log: string[] = [];
	const live = new Set<Socket>();
	const state = {
		/** `before`: once it was asked to take a mail. `during`: with the first of it. `after`: having taken it. */
		cut: undefined as "before" | "during" | "after" | undefined,
		/** Answers this to a command that matches, `DATA.` being the end of a mail. */
		says: undefined as { readonly on: RegExp; readonly line: string } | undefined,
		/** Never answers for a mail it took. */
		silent: false,
		/** Waits before it answers for one. */
		slow: 0,
		size: 35_882_577,
		/** Offers no lock. */
		open: false,
		/** Says something more with its `220`, before the lock. */
		inject: "",
		sessions: 0,
		/** Puts this address in place of whom a mail is from, as Gmail does with one it doesn't know. */
		instead: "",
	};
	const talk = (first: Socket) => {
		let socket = first;
		let locked = !later;
		let signed = false;
		let from = "";
		let to: string[] = [];
		let buffer = "";
		let taking = false;
		let waiting = false;
		const say = (line: string) => socket.write(`${line}\r\n`);
		const cut = () => {
			state.cut = undefined;
			socket.destroy();
		};
		const take = (raw: string) => {
			const { says } = state;
			if (says?.on.test("DATA.") === true) return say(says.line);
			const plain = raw.replace(/^\.\./gm, ".");
			const mail = {
				...{ from, to },
				raw: state.instead === "" ? plain : plain.replace(/^From: .*(\r\n[ \t].*)*/m, `From: ${state.instead}`),
			};
			got.push(mail);
			took(mail);
			if (state.cut === "after") return cut();
			if (state.silent) return;
			setTimeout(() => say("250 2.0.0 OK"), state.slow);
		};
		const run = (line: string) => {
			log.push(/^AUTH/i.test(line) ? line.split(" ").slice(0, 2).join(" ") : line);
			const { says } = state;
			if (says?.on.test(line) === true) return say(says.line);
			const [verb = ""] = line.toUpperCase().split(/[ :]/);
			if (waiting) {
				waiting = false;
				return say("535 5.7.8 no");
			}
			if (verb === "EHLO") {
				const can = ["prueba", `SIZE ${state.size}`, "8BITMIME", "ENHANCEDSTATUSCODES"];
				if (locked) can.push("AUTH LOGIN PLAIN XOAUTH2");
				else if (!state.open) can.push("STARTTLS");
				return say(can.map((each, at) => `250${at === can.length - 1 ? " " : "-"}${each}`).join("\r\n"));
			}
			if (verb === "STARTTLS") {
				if (state.open || locked) return say("502 5.5.1 no");
				socket.removeAllListeners("data");
				socket.write(`220 2.0.0 listo\r\n${state.inject}`);
				socket = new TLSSocket(socket, { ...certs, isServer: true });
				live.add(socket);
				locked = true;
				return listen();
			}
			if (!locked) return say("530 5.7.0 Must issue a STARTTLS command first");
			if (verb === "AUTH") {
				const [, how = "", proof = ""] = line.split(" ");
				const said = Buffer.from(proof, "base64").toString();
				if (how === "PLAIN") signed = said === `\0${user}\0${pass()}`;
				else {
					signed = tokens.has(said.split("auth=Bearer ")[1]?.slice(0, -2) ?? "");
					waiting = !signed;
					if (waiting) return say("334 eyJzdGF0dXMiOiI0MDAifQ==");
				}
				return say(signed ? "235 2.7.0 Accepted" : "535 5.7.8 Username and Password not accepted");
			}
			if (verb === "QUIT") return socket.end("221 2.0.0 chau\r\n");
			if (!signed) return say("530 5.7.0 Authentication Required");
			const address = /<([^>]*)>/.exec(line)?.[1] ?? "";
			if (verb === "MAIL") {
				[from, to] = [address, []];
				return say(may(address) ? "250 2.1.0 OK" : "550 5.7.0 From address is not one of your addresses");
			}
			if (verb === "RCPT") {
				to.push(address);
				return say("250 2.1.5 OK");
			}
			if (verb === "DATA") {
				if (state.cut === "before") return cut();
				taking = true;
				return say("354 dale");
			}
			return say("500 5.5.1 no");
		};
		const listen = () => {
			socket.setEncoding("latin1");
			socket.on("error", () => undefined);
			socket.on("data", (part: Buffer | string) => {
				buffer += String(part);
				for (;;) {
					if (taking) {
						if (state.cut === "during") return cut();
						const end = buffer.indexOf("\r\n.\r\n");
						if (end < 0) return;
						const raw = buffer.slice(0, end);
						buffer = buffer.slice(end + 5);
						taking = false;
						take(raw);
						continue;
					}
					const end = buffer.indexOf("\r\n");
					if (end < 0) return;
					const line = buffer.slice(0, end);
					buffer = buffer.slice(end + 2);
					run(line);
				}
			});
		};
		live.add(first);
		state.sessions += 1;
		first.on("close", () => live.delete(first));
		listen();
		say(state.says?.on.test("HOLA") === true ? state.says.line : "220 prueba ESMTP");
	};
	const server = later ? createPlain(talk) : createServer({ ...certs }, talk);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		...{ port: (server.address() as { port: number }).port, got, log, state },
		close: () =>
			new Promise<void>((resolve) => {
				for (const socket of live) socket.destroy();
				server.close(() => resolve());
			}),
	};
}

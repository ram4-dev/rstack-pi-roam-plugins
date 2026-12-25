// A mail server for tests, over TLS, in memory: enough of IMAP for what this plugin says to one, with the faults a real
// one has. `gmail`: labels, one «All mail», and OAuth. What a real server does is tested against Dovecot (`dovecot.ts`).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type TLSSocket } from "node:tls";

/** An authority of the tests' own, and certificates by it (or by nobody). */
export function certificates(...names: string[]) {
	const at = mkdtempSync(join(tmpdir(), "mail-cert-"));
	const run = (...args: string[]) => execFileSync("openssl", args, { cwd: at, stdio: "pipe" });
	const made = (name: string) => readFileSync(join(at, name), "utf8");
	try {
		const key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
		run("req", "-x509", ...key, "-keyout", "ca.key", "-out", "ca.pem", "-days", "30", "-subj", "/CN=Test CA");
		run("req", ...key, "-keyout", "s.key", "-out", "s.csr", "-subj", "/CN=test");
		execFileSync("sh", ["-c", `printf 'subjectAltName=${names.map((name) => `DNS:${name}`).join(",")}' > ext`], {
			cwd: at,
		});
		run(
			...["x509", "-req", "-in", "s.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial"],
			...["-out", "s.pem", "-days", "30", "-extfile", "ext"],
		);
		return { ca: made("ca.pem"), key: made("s.key"), cert: made("s.pem") };
	} finally {
		rmSync(at, { recursive: true, force: true });
	}
}

export type Mail = {
	uid: number;
	raw: string;
	flags: Set<string>;
	labels: Set<string>;
	/** One message in several of Gmail's folders. */
	gid: number;
	modseq: number;
};
export type Box = { name: string; use: string; validity: number; next: number; mails: Mail[] };
type Options = {
	readonly gmail?: boolean;
	readonly capabilities?: readonly string[];
	readonly certs: { readonly key: string; readonly cert: string };
	readonly user?: string;
	readonly pass?: string;
	/** How the real one greets and goes on: as each did on 23/12/2026, before any sign-in. */
	readonly like?: "apple" | "google";
};

const FULL = ["IDLE", "MOVE", "UIDPLUS", "CONDSTORE", "ENABLE", "SPECIAL-USE", "UNSELECT"];
export const mail = (
	from: string,
	subject: string,
	body = "Hola",
	more: Readonly<Record<string, string>> = {},
	date = new Date(),
) =>
	[
		...[`From: ${from}`, `Subject: ${subject}`, `Date: ${date.toUTCString()}`],
		...(more.To === undefined ? ["To: Nadie <nadie.de.prueba@prueba.example>"] : []),
		`Message-ID: <${crypto.randomUUID()}@prueba.example>`,
		...["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: 8bit"].filter(
			(each) => more[each.split(":")[0]!] === undefined,
		),
		...Object.entries(more).map(([name, value]) => `${name}: ${value}`),
		"",
		body,
	].join("\r\n");

// biome-ignore lint/suspicious/noControlCharactersInRegex: how XOAUTH2 is written.
const OAUTH = /^(?:n,a=|user=)|(?:,\u0001host=[^\u0001]*\u0001port=\d+)?\u0001auth=Bearer |\u0001\u0001$/;
const bytes = (text: string) => Buffer.byteLength(text);
const lit = (text: string | undefined) => (text === undefined ? "NIL" : `{${bytes(text)}}\r\n${text}`);
const headOf = (raw: string) => {
	const end = raw.indexOf("\r\n\r\n");
	const head = raw.slice(0, end).replace(/\r\n[ \t]+/g, " ");
	const fields = new Map(
		head.split("\r\n").map((each) => {
			const at = each.indexOf(":");
			return [each.slice(0, at).toLowerCase(), each.slice(at + 1).trim()] as const;
		}),
	);
	return { fields, body: raw.slice(end + 4) };
};
const paramsOf = (value: string) =>
	[...value.matchAll(/;\s*([\w-]+)=(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/g)].map(
		([, name, quoted, bare]) => [name!.toLowerCase(), quoted?.replace(/\\(.)/g, "$1") ?? bare!] as const,
	);
const paren = (params: readonly (readonly [string, string])[]) =>
	params.length === 0 ? "NIL" : `(${params.map(([name, value]) => `"${name}" ${lit(value)}`).join(" ")})`;
type Node = { type: string; raw: string; body: string; children: Node[]; text: string };
/** A message or a part, as BODYSTRUCTURE tells it. */
function nodeOf(raw: string): Node {
	const { fields, body } = headOf(raw);
	const content = fields.get("content-type") ?? "text/plain";
	const type = content.split(";")[0]!.trim().toLowerCase();
	const params = paramsOf(content);
	const boundary = params.find(([name]) => name === "boundary")?.[1];
	const disposition = fields.get("content-disposition");
	const shown =
		disposition === undefined ? "NIL" : `("${disposition.split(";")[0]!.trim()}" ${paren(paramsOf(disposition))})`;
	const [major, minor] = type.split("/") as [string, string];
	if (major === "multipart" && boundary !== undefined) {
		const children = `\r\n${body}`
			.split(`\r\n--${boundary}`)
			.slice(1)
			.filter((each) => !each.startsWith("--"))
			.map((each) => nodeOf(each.replace(/^\r\n/, "")));
		const text = `(${children.map((child) => child.text).join("")} "${minor}" ${paren(params)} ${shown} NIL)`;
		return { type, raw, body, children, text };
	}
	const cid = fields.get("content-id");
	const encoding = fields.get("content-transfer-encoding") ?? "7bit";
	const lines = major === "text" ? ` ${body.split("\r\n").length}` : "";
	const text = `("${major}" "${minor}" ${paren(params)} ${lit(cid)} NIL "${encoding}" ${bytes(body)}${lines} NIL ${shown} NIL)`;
	return { type, raw, body, children: [], text };
}
function partOf(node: Node, path: string, what: "body" | "raw" = "body"): string | undefined {
	let now: Node | undefined = node;
	for (const step of path.split(".").map(Number))
		now = now!.children.length > 0 ? now!.children[step - 1] : step === 1 ? now : undefined;
	return now?.[what];
}
function envelopeOf(raw: string): string {
	const { fields } = headOf(raw);
	const people = (name: string) => {
		const value = fields.get(name);
		if (value === undefined) return "NIL";
		const all = value.split(/,\s*(?=[^,]*@)/).map((each) => {
			const [, named = "", address = each] = /^(.*?)\s*<([^>]*)>$/.exec(each) ?? [];
			const [user = "", host = ""] = address.split("@");
			return `(${lit(named.replace(/^"|"$/g, "") || undefined)} NIL ${lit(user)} ${lit(host)})`;
		});
		return `(${all.join("")})`;
	};
	const field = (name: string) => lit(fields.get(name));
	return `(${field("date")} ${field("subject")} ${people("from")} ${people("from")} ${people(fields.has("reply-to") ? "reply-to" : "from")} ${people("to")} ${people("cc")} NIL ${field("in-reply-to")} ${field("message-id")})`;
}

/** An argument list, quotes, literals and parentheses undone. */
function read(line: string): string[] {
	const parts: string[] = [];
	let at = 0;
	while (at < line.length) {
		if (line[at] === " ") at += 1;
		else if (line[at] === '"') {
			let text = "";
			for (at += 1; line[at] !== '"'; at += 1) {
				if (line[at] === "\\") at += 1;
				text += line[at];
			}
			at += 1;
			parts.push(text);
		} else if (line[at] === "{") {
			const [whole, size] = /^\{(\d+)\+?\}\r\n/.exec(line.slice(at))!;
			parts.push(line.slice(at + whole.length, at + whole.length + Number(size)));
			at += whole.length + Number(size);
		} else if (line[at] === "(") {
			let depth = 0;
			const from = at;
			do {
				if (line[at] === "(") depth += 1;
				if (line[at] === ")") depth -= 1;
				at += 1;
			} while (depth > 0);
			parts.push(line.slice(from, at));
		} else {
			const from = at;
			let depth = 0;
			while (at < line.length && (line[at] !== " " || depth > 0)) {
				if (line[at] === "[") depth += 1;
				if (line[at] === "]") depth -= 1;
				at += 1;
			}
			parts.push(line.slice(from, at));
		}
	}
	return parts;
}

export type ImapServer = Awaited<ReturnType<typeof imapServer>>;
export async function imapServer({ gmail = false, capabilities = FULL, certs, user, pass = "secreto", like }: Options) {
	let modseq = 1;
	let gid = 1_000;
	const boxes: Box[] = [];
	const live = new Set<{ box: Box | undefined; tell: (box: Box) => void; socket: TLSSocket }>();
	const caps = new Set([...capabilities, ...(gmail ? ["X-GM-EXT-1"] : [])]);
	/** Every command, without its secrets. */
	const log: string[] = [];
	const state = {
		pass,
		tokens: new Set<string>(),
		/** What it answers to a user's sign-in instead: a tagged answer (`NO [LIMIT] x`), or `BYE` and out. */
		signIn: undefined as ((who: string) => string | undefined) | undefined,
		/** Who tried to sign in, with what. */
		tried: [] as string[],
		/** Answers a sign-in with this instead. */
		refuse: undefined as string | undefined,
		/** Cuts the connection on a command: `before` it is done, or done and not said. */
		cut: undefined as { on: RegExp; when: "before" | "after" } | undefined,
		/** Refuses a command. */
		no: undefined as RegExp | undefined,
		/** What it answers to a search by a header, whatever was asked: a server that takes no notice of it. */
		finds: undefined as ((all: readonly Mail[]) => Mail[]) | undefined,
		sent: 0,
		sessions: 0,
	};
	const add = (name: string, use = ""): Box => {
		const box = { name, use, validity: 1 + boxes.length, next: 1, mails: [] };
		boxes.push(box);
		return box;
	};
	const box = (name: string) => boxes.find((each) => each.name.toLowerCase() === name.toLowerCase());
	const tell = (changed: Box) => {
		for (const each of live) if (each.box === changed) each.tell(changed);
	};
	const put = (into: Box, raw: string, flags: Iterable<string> = [], as?: Pick<Mail, "gid" | "labels">): Mail => {
		modseq += 1;
		const made = {
			...{ uid: into.next, raw, flags: new Set(flags), labels: as?.labels ?? new Set<string>() },
			...{ gid: as?.gid ?? ++gid, modseq },
		};
		into.next += 1;
		into.mails.push(made);
		return made;
	};
	add("INBOX");
	if (gmail)
		for (const [name, use] of [
			["[Gmail]/All Mail", "\\All"],
			["[Gmail]/Sent Mail", "\\Sent"],
			["[Gmail]/Trash", "\\Trash"],
			["[Gmail]/Spam", "\\Junk"],
			["[Gmail]/Drafts", "\\Drafts"],
			["[Gmail]/Starred", "\\Flagged"],
			["Familia", ""],
			["Código", ""],
		] as const)
			add(name, use);
	else for (const name of ["Sent", "Trash", "Junk", "Drafts"]) add(name, `\\${name}`);

	/** Gmail's rules: a folder is a label; leaving the inbox archives, and the trash takes it from everywhere. */
	const enter = (into: Box, each: Mail): number => {
		if (!gmail) return put(into, each.raw, each.flags).uid;
		const all = box("[Gmail]/All Mail")!;
		const gone = into.use === "\\Trash" || into.use === "\\Junk";
		if (gone) {
			for (const other of boxes) {
				const before = other.mails.length;
				if (other !== into) other.mails = other.mails.filter((one) => one.gid !== each.gid);
				if (other.mails.length !== before) tell(other);
			}
			each.labels.clear();
		}
		const there = into.mails.find((one) => one.gid === each.gid);
		if (there !== undefined) return there.uid;
		if (into === box("INBOX")) each.labels.add("\\Inbox");
		else if (into.use === "") each.labels.add(into.name);
		if (!gone && into !== all && !all.mails.some((one) => one.gid === each.gid)) put(all, each.raw, each.flags, each);
		return put(into, each.raw, each.flags, each).uid;
	};
	const leave = (from: Box, each: Mail) => {
		from.mails = from.mails.filter((one) => one !== each);
		if (gmail) each.labels.delete(from.name === "INBOX" ? "\\Inbox" : from.name);
		modseq += 1;
		each.modseq = modseq;
	};

	const server = createServer({ key: certs.key, cert: certs.cert }, (socket) => {
		const say = (text: string) => {
			state.sent += bytes(text);
			socket.write(`${text}\r\n`);
		};
		const session = {
			box: undefined as Box | undefined,
			socket,
			tell: (changed: Box) => {
				if (idling !== undefined) news(changed);
			},
		};
		let shown: Mail[] = [];
		/** Up to where it was told of flags. */
		let told = 0;
		let idling: string | undefined;
		/** A sign-in whose secret comes in the next line. */
		let signing: string | undefined;
		let signed = false;
		/** What changed since the client last heard. */
		const news = (changed: Box) => {
			for (let at = shown.length - 1; at >= 0; at -= 1)
				if (!changed.mails.includes(shown[at]!)) say(`* ${at + 1} EXPUNGE`);
			for (const [at, each] of changed.mails.entries())
				if (shown.includes(each) && each.modseq > told)
					say(`* ${at + 1} FETCH (UID ${each.uid} FLAGS (${[...each.flags].join(" ")}))`);
			told = modseq;
			if (shown.length !== changed.mails.length || changed.mails.some((each) => !shown.includes(each)))
				say(`* ${changed.mails.length} EXISTS`);
			shown = [...changed.mails];
		};
		live.add(session);
		state.sessions += 1;
		socket.on("close", () => live.delete(session));
		socket.on("error", () => undefined);
		say(
			like === "google"
				? "* OK Gimap ready for requests from 192.0.2.1 x"
				: like === "apple"
					? "* OK [CAPABILITY XAPPLEPUSHSERVICE IMAP4 IMAP4rev1 SASL-IR AUTH=ATOKEN AUTH=PLAIN AUTH=ATOKEN2 AUTH=XOAUTH2] (0-0) pod"
					: "* OK [CAPABILITY IMAP4rev1 SASL-IR AUTH=PLAIN AUTH=XOAUTH2] listo",
		);
		let buffer = "";
		socket.setEncoding("latin1");
		socket.on("data", (data: string) => {
			buffer += data;
			for (;;) {
				// A command ends at a line's end that no literal follows.
				let from = 0;
				let end = -1;
				for (;;) {
					const at = buffer.indexOf("\r\n", from);
					if (at < 0) break;
					const size = /\{(\d+)(\+?)\}$/.exec(buffer.slice(0, at));
					if (size === null) {
						end = at;
						break;
					}
					if (buffer.length < at + 2 + Number(size[1])) {
						if (size[2] === "" && buffer.length === at + 2) say("+ sigue");
						break;
					}
					from = at + 2 + Number(size[1]);
				}
				if (end < 0) return;
				const line = Buffer.from(buffer.slice(0, end), "latin1").toString("utf8");
				buffer = buffer.slice(end + 2);
				if (signing !== undefined) {
					const asked = signing;
					signing = undefined;
					run(`${asked} ${line}`);
					continue;
				}
				if (idling !== undefined) {
					say(`${idling} OK IDLE`);
					idling = undefined;
					continue;
				}
				const { cut } = state;
				const plain = line.slice(line.indexOf(" ") + 1);
				log.push(/^(LOGIN|AUTHENTICATE)/i.test(plain) ? plain.split(" ").slice(0, 2).join(" ") : plain);
				if (cut?.on.test(plain) === true) {
					state.cut = undefined;
					if (cut.when === "after") {
						socket.write = () => true;
						run(line);
					}
					socket.destroy();
					return;
				}
				run(line);
			}
		});
		const pick = (set: string, uid: boolean): { seq: number; mail: Mail }[] => {
			const all = shown.map((each, at) => ({ seq: at + 1, mail: each }));
			const last = all.at(-1);
			const key = (each: { seq: number; mail: Mail }) => (uid ? each.mail.uid : each.seq);
			const edge = (text: string) => (text === "*" ? (last === undefined ? 0 : key(last)) : Number(text));
			return all.filter((each) =>
				set.split(",").some((range) => {
					const [a = "", b = a] = range.split(":");
					const [low, high] = [edge(a), edge(b)].sort((x, y) => x - y) as [number, number];
					return key(each) >= low && key(each) <= high;
				}),
			);
		};
		const run = (line: string) => {
			const [tag = "", first = "", ...rest] = read(line);
			let command = first.toUpperCase();
			let args = rest;
			const uid = command === "UID";
			if (uid) {
				command = args[0]!.toUpperCase();
				args = args.slice(1);
			}
			const ok = (text = "") => say(`${tag} OK ${text}hecho`);
			const no = (text = "no") => say(`${tag} NO ${text}`);
			if (state.no?.test(line.slice(tag.length + 1)) === true) return no();
			const now = session.box;
			switch (command) {
				case "CAPABILITY":
					say(
						like === "google" && !signed
							? "* CAPABILITY IMAP4rev1 UNSELECT IDLE NAMESPACE QUOTA ID XLIST CHILDREN X-GM-EXT-1 XYZZY SASL-IR AUTH=XOAUTH2 AUTH=PLAIN AUTH=PLAIN-CLIENTTOKEN AUTH=OAUTHBEARER"
							: `* CAPABILITY IMAP4rev1 SASL-IR AUTH=PLAIN AUTH=XOAUTH2 ${[...caps].join(" ")}`,
					);
					return ok();
				case "LOGIN":
				case "AUTHENTICATE": {
					if (state.refuse !== undefined) return no(state.refuse);
					if (command === "AUTHENTICATE" && args.length === 1) {
						signing = line;
						// Apple says no space after it.
						return say(like === "apple" ? "+" : "+ ");
					}
					const instead = (who: string): boolean => {
						const says = state.signIn?.(who);
						if (says === undefined) return false;
						if (says === "BYE") {
							say("* BYE");
							socket.end();
						} else say(`${tag} ${says}`);
						return true;
					};
					let good: boolean;
					if (command === "LOGIN") good = (user === undefined || args[0] === user) && args[1] === state.pass;
					else {
						const [, who = "", secret = ""] = Buffer.from(args[1] ?? "", "base64")
							.toString("utf8")
							.split(args[0]!.toUpperCase() === "PLAIN" ? "\0" : OAUTH);
						state.tried.push(`${who} ${secret}`);
						if (instead(who)) return;
						good =
							args[0]!.toUpperCase() === "PLAIN"
								? (user === undefined || who === user) && secret === state.pass
								: state.tokens.has(secret);
					}
					if (!good) return no("[AUTHENTICATIONFAILED] Invalid credentials (Failure)");
					signed = true;
					return ok(`[CAPABILITY IMAP4rev1 ${[...caps].join(" ")}] `);
				}
				case "NAMESPACE":
					say('* NAMESPACE (("" "/")) NIL NIL');
					return ok();
				case "ENABLE":
					say(`* ENABLED ${args.join(" ")}`);
					return ok();
				case "LIST":
				case "LSUB":
					if (args[1] === "") {
						say('* LIST (\\Noselect) "/" ""');
						return ok();
					}
					if (gmail) say('* LIST (\\HasChildren \\Noselect) "/" "[Gmail]"');
					for (const { name, use } of boxes)
						say(`* ${command} (\\HasNoChildren${use === "" ? "" : ` ${use}`}) "/" ${lit(encoded(name))}`);
					return ok();
				case "CREATE":
					add(decoded(args[0]!));
					return ok();
				case "APPEND": {
					const into = box(decoded(args[0]!));
					if (into === undefined) return no("[TRYCREATE] no existe");
					const flags = args.find((each) => each.startsWith("(")) ?? "()";
					const { uid: made } = put(into, args.at(-1)!, read(flags.slice(1, -1)));
					tell(into);
					return ok(`[APPENDUID ${into.validity} ${made}] `);
				}
				case "SELECT":
				case "EXAMINE": {
					const chosen = box(decoded(args[0]!));
					session.box = undefined;
					if (chosen === undefined) return no("[NONEXISTENT] no existe");
					session.box = chosen;
					shown = [...chosen.mails];
					told = modseq;
					say(`* ${shown.length} EXISTS`);
					say("* FLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft)");
					say("* OK [PERMANENTFLAGS (\\Answered \\Flagged \\Deleted \\Seen \\Draft \\*)] si");
					say(`* OK [UIDVALIDITY ${chosen.validity}] si`);
					say(`* OK [UIDNEXT ${chosen.next}] si`);
					if (caps.has("CONDSTORE")) say(`* OK [HIGHESTMODSEQ ${modseq}] si`);
					return ok("[READ-WRITE] ");
				}
				case "NOOP":
					if (now !== undefined) news(now);
					return ok();
				case "IDLE":
					idling = tag;
					say("+ esperando");
					if (now !== undefined) news(now);
					return;
				case "UNSELECT":
				case "CLOSE":
					session.box = undefined;
					return ok();
				case "ID":
					say("* ID NIL");
					return ok();
				case "LOGOUT":
					say("* BYE");
					ok();
					return socket.end();
			}
			if (now === undefined) return no();
			if (command === "SEARCH") {
				const found = search(args, shown, uid ? (set) => pick(set, true).map((each) => each.mail) : undefined);
				say(`* SEARCH ${found.map((each) => (uid ? each.uid : shown.indexOf(each) + 1)).join(" ")}`);
				return ok();
			}
			const chosen = pick(args[0]!, uid);
			if (command === "FETCH") {
				const wanted = args[1]!.toUpperCase();
				const since = /CHANGEDSINCE (\d+)/i.exec(args.slice(2).join(" "))?.[1];
				for (const { seq, mail: each } of chosen) {
					if (since !== undefined && each.modseq <= Number(since)) continue;
					const items = [`UID ${each.uid}`];
					if (wanted.includes("FLAGS")) items.push(`FLAGS (${[...each.flags].join(" ")})`);
					if (caps.has("CONDSTORE")) items.push(`MODSEQ (${each.modseq})`);
					if (wanted.includes("ENVELOPE")) items.push(`ENVELOPE ${envelopeOf(each.raw)}`);
					if (wanted.includes("BODYSTRUCTURE")) items.push(`BODYSTRUCTURE ${nodeOf(each.raw).text}`);
					if (wanted.includes("INTERNALDATE")) {
						const date = new Date(headOf(each.raw).fields.get("date") ?? 0).toUTCString();
						const [, day, month, year, time] = /, (\d+) (\w+) (\d+) ([\d:]+)/.exec(date)!;
						items.push(`INTERNALDATE "${day}-${month}-${year} ${time} +0000"`);
					}
					if (wanted.includes("RFC822.SIZE")) items.push(`RFC822.SIZE ${bytes(each.raw)}`);
					if (gmail) {
						items.push(`X-GM-MSGID ${each.gid}`);
						const { fields } = headOf(each.raw);
						const root = /<[^>]+>/.exec(fields.get("references") ?? fields.get("message-id") ?? "")?.[0] ?? "";
						items.push(
							`X-GM-THRID ${[...root].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 1e9, 7)}`,
						);
						if (wanted.includes("X-GM-LABELS"))
							items.push(
								`X-GM-LABELS (${[...each.labels].map((label) => (label.startsWith("\\") ? `"\\${label}"` : lit(encoded(label)))).join(" ")})`,
							);
					}
					for (const [whole, section = "", , start, size] of args[1]!.matchAll(
						/BODY(?:\.PEEK)?\[([^\]]*)\](<(\d+)\.(\d+)>)?/gi,
					)) {
						let text: string | undefined;
						if (/^HEADER\.FIELDS/i.test(section)) {
							const names = /\(([^)]*)\)/.exec(section)![1]!.toLowerCase().split(" ");
							const { fields } = headOf(each.raw);
							text = `${names.flatMap((name) => (fields.has(name) ? [`${name}: ${fields.get(name)}\r\n`] : [])).join("")}\r\n`;
						} else if (/\.MIME$/i.test(section)) {
							const part = partOf(nodeOf(each.raw), section.slice(0, -5), "raw") ?? "\r\n\r\n";
							text = part.slice(0, part.indexOf("\r\n\r\n") + 4);
						} else if (/^HEADER$/i.test(section)) text = each.raw.slice(0, each.raw.indexOf("\r\n\r\n") + 4);
						else if (/^TEXT$/i.test(section)) text = headOf(each.raw).body;
						else text = section === "" ? each.raw : partOf(nodeOf(each.raw), section);
						if (start !== undefined && text !== undefined)
							text = Buffer.from(text)
								.subarray(Number(start), Number(start) + Number(size))
								.toString("latin1");
						items.push(
							`BODY[${section}]${start === undefined ? "" : `<${start}>`} ${start === undefined ? lit(text) : raw(text)}`,
						);
						void whole;
					}
					write(`* ${seq} FETCH (${items.join(" ")})`);
				}
				return ok();
			}
			if (command === "STORE") {
				const gone = /^-/.test(args[1]!);
				const names = read(args[2]!.replace(/^\(|\)$/g, ""));
				for (const { mail: each } of chosen) {
					const same = gmail
						? boxes.flatMap((other) => other.mails.filter((one) => one.gid === each.gid))
						: [each];
					modseq += 1;
					for (const one of same) {
						one.modseq = modseq;
						for (const name of names) {
							const into = /X-GM-LABELS/i.test(args[1]!) ? one.labels : one.flags;
							if (gone) into.delete(decoded(name));
							else into.add(decoded(name));
						}
					}
				}
				tell(now);
				return ok();
			}
			if (command === "COPY" || command === "MOVE") {
				if (command === "MOVE" && !caps.has("MOVE")) return say(`${tag} BAD no lo conozco`);
				const into = box(decoded(args[1]!));
				if (into === undefined) return no("[TRYCREATE] no existe");
				const left = chosen.filter(({ mail: each }) => now.mails.includes(each));
				const made = left.map(({ mail: each }) => {
					const at = enter(into, each);
					if (command === "MOVE") leave(now, each);
					return at;
				});
				const map =
					caps.has("UIDPLUS") && made.length > 0
						? `[COPYUID ${into.validity} ${left.map(({ mail: each }) => each.uid).join(",")} ${made.join(",")}] `
						: "";
				if (command === "MOVE") {
					if (map !== "") say(`* OK ${map}si`);
					news(now);
				}
				tell(into);
				return ok(command === "COPY" ? map : "");
			}
			if (command === "EXPUNGE") {
				const only = uid ? new Set(chosen.map((each) => each.mail)) : undefined;
				for (const each of now.mails.filter((one) => one.flags.has("\\Deleted") && only?.has(one) !== false))
					leave(now, each);
				news(now);
				return ok();
			}
			return say(`${tag} BAD ${command}`);
		};
		const raw = (text: string | undefined) =>
			text === undefined
				? "NIL"
				: `{${Buffer.byteLength(text, "latin1")}}\r\n\u0000${Buffer.from(text, "latin1").toString("base64")}\u0000`;
		/** Cut pieces may break a letter: they travel as bytes. */
		const write = (text: string) => {
			const parts = text.split("\u0000");
			const whole = Buffer.concat([
				...parts.map((each, at) => (at % 2 === 1 ? Buffer.from(each, "base64") : Buffer.from(each))),
				Buffer.from("\r\n"),
			]);
			state.sent += whole.length;
			socket.write(whole);
		};
	});
	const search = (args: readonly string[], all: readonly Mail[], byUid?: (set: string) => Mail[]): Mail[] => {
		let found = [...all];
		for (let at = 0; at < args.length; at += 1) {
			const key = args[at]!.toUpperCase();
			const next = () => args[++at]!;
			const has = (each: Mail, text: string) => each.raw.toLowerCase().includes(text.toLowerCase());
			if (key === "CHARSET") next();
			else if (key === "UID") {
				const set = new Set(byUid!(next()));
				found = found.filter((each) => set.has(each));
			} else if (key === "HEADER") {
				const name = next().toLowerCase();
				const value = next();
				found =
					state.finds?.(all) ??
					found.filter((each) => headOf(each.raw).fields.get(name)?.includes(value) === true);
			} else if (key === "TEXT" || key === "X-GM-RAW") {
				const words = next();
				found = found.filter((each) => has(each, words));
			}
		}
		return found;
	};
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	return {
		...{ port, boxes, box, add, put, enter, leave, tell, log, state, caps },
		/** A new message, as it arrives. */
		arrive: (text: string, into = "INBOX", flags: Iterable<string> = []): Mail => {
			const target = box(into)!;
			let made: Mail;
			if (gmail) {
				const label = target.name === "INBOX" ? "\\Inbox" : target.use === "\\Sent" ? "\\Sent" : target.name;
				made = put(target, text, flags, { gid: ++gid, labels: new Set([label]) });
				if (!["\\Trash", "\\Junk", "\\All"].includes(target.use)) put(box("[Gmail]/All Mail")!, text, flags, made);
			} else made = put(target, text, flags);
			tell(target);
			return made;
		},
		/** Another program's doing. */
		touch: (each: Mail, into: string) => {
			modseq += 1;
			each.modseq = modseq;
			tell(box(into)!);
		},
		/** How many are connected now. */
		open: () => live.size,
		cutAll: () => {
			for (const { socket } of live) socket.destroy();
		},
		close: () =>
			new Promise<void>((resolve) => {
				for (const { socket } of live) socket.destroy();
				server.close(() => resolve());
			}),
	};
}
/** Modified UTF-7, as names travel. */
const encoded = (name: string) =>
	name.replace(/&/g, "&-").replace(/[^\u0020-\u007e]+/g, (some) => {
		const wide = Buffer.from(some, "utf16le").swap16();
		return `&${wide.toString("base64").replace(/=+$/, "").replace(/\//g, ",")}-`;
	});
const decoded = (name: string) =>
	name.replace(/&([^-]*)-/g, (_all, some: string) =>
		some === "" ? "&" : Buffer.from(some.replace(/,/g, "/"), "base64").swap16().toString("utf16le"),
	);

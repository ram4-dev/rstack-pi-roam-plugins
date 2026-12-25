// A mail as it travels: headers in ASCII, one line each, and a body that no server has a reason to touch. Nothing given
// here can add a header: what isn't plain goes encoded, and a line's end is refused.

import { randomUUID } from "node:crypto";
import type { Someone } from "./people.ts";

export type Attached = { readonly name: string; readonly type: string; readonly bytes: Buffer };
export type Written = {
	readonly msgid: string;
	readonly at: number;
	readonly from: Someone;
	readonly to: readonly Someone[];
	readonly cc: readonly Someone[];
	/** Only in the copy the person keeps: never in what is sent. */
	readonly bcc?: readonly Someone[];
	readonly subject: string;
	readonly answers: string;
	readonly refs: readonly string[];
	readonly text: string;
	readonly html: string;
	readonly files?: readonly Attached[];
	/** The copy put among the sent from here, told from one that its server keeps: that one says how it went. */
	readonly own?: boolean;
};

export const OWN_COPY = "X-Pi-Own-Copy";
const PLAIN = /^[\x20-\x7e]*$/;
/** RFC 2047, in pieces that cut no letter. */
function word(text: string): string {
	if (PLAIN.test(text) && !text.includes("=?")) return text;
	const pieces: string[] = [];
	let now = "";
	for (const letter of text) {
		if (Buffer.byteLength(now + letter) > 42) {
			pieces.push(now);
			now = "";
		}
		now += letter;
	}
	pieces.push(now);
	return pieces.map((each) => `=?UTF-8?B?${Buffer.from(each).toString("base64")}?=`).join(" ");
}
const named = ({ name, address }: Someone): string =>
	name === ""
		? address
		: `${PLAIN.test(name) && !name.includes("=?") ? `"${name.replace(/["\\]/g, "\\$&")}"` : word(name)} <${address}>`;

/** One header, folded between its words. */
function header(name: string, value: string): string {
	// biome-ignore lint/suspicious/noControlCharactersInRegex: what a header may not have.
	if (/[\u0000-\u001f\u007f]|[^\x00-\x7f]/.test(value)) throw new Error(`mail: ${name} is no header`);
	const lines: string[] = [];
	let line = `${name}:`;
	for (const each of value.trim().split(/ +/)) {
		if (line.length + each.length + 1 > 76 && line.trim() !== "" && line !== `${name}:`) {
			lines.push(line);
			line = "";
		}
		line += ` ${each}`;
	}
	lines.push(line);
	return lines.join("\r\n");
}
const base64 = (bytes: Buffer): string => bytes.toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
const dateOf = (at: number): string => new Date(at).toUTCString().replace("GMT", "+0000");

const part = (type: string, body: Buffer, more: readonly string[] = []): string =>
	[`Content-Type: ${type}`, "Content-Transfer-Encoding: base64", ...more, "", base64(body)].join("\r\n");
function joined(kind: string, parts: readonly string[]): string {
	// Nothing in base64 looks like it.
	const edge = `=_${randomUUID()}`;
	return [
		`Content-Type: multipart/${kind}; boundary="${edge}"`,
		"",
		...parts.flatMap((each) => [`--${edge}`, each]),
		`--${edge}--`,
		"",
	].join("\r\n");
}
/** As much of `name` as fits a line, whole letters, its ending kept. */
function fitting(name: string): string {
	const whole = name.toWellFormed();
	const long = (text: string) => encodeURIComponent(text).length > 600;
	if (!long(whole)) return whole;
	const end = /\.[^.]{1,12}$/.exec(whole)?.[0] ?? "";
	const letters = [...whole.slice(0, whole.length - end.length)];
	while (letters.length > 0 && long(letters.join("") + end)) letters.pop();
	return letters.join("") + end;
}
/** A file's name as every program reads it, and as the old ones do: each in a line of its own. */
function fileNamed(name: string): string {
	const kept = fitting(name);
	const exact = encodeURIComponent(kept).replace(
		/['()*]/g,
		(each) => `%${each.charCodeAt(0).toString(16).toUpperCase()}`,
	);
	return `attachment;\r\n filename="${kept.replace(/[^\x20-\x7e]|["\\%]/gu, "_")}";\r\n filename*=UTF-8''${exact}`;
}

export function written(mail: Written): Buffer {
	const { msgid, at, from, to, cc, bcc = [], subject, answers, refs, text, html, files = [], own } = mail;
	const list = (people: readonly Someone[]) => people.map(named).join(", ");
	const heads = [
		header("From", named(from)),
		// Only hidden copies: a header is expected all the same.
		header("To", to.length === 0 ? "undisclosed-recipients:;" : list(to)),
		...(cc.length === 0 ? [] : [header("Cc", list(cc))]),
		...(bcc.length === 0 ? [] : [header("Bcc", list(bcc))]),
		header("Subject", word(subject)),
		header("Date", dateOf(at)),
		header("Message-ID", msgid),
		...(answers === "" ? [] : [header("In-Reply-To", answers)]),
		...(refs.length === 0 ? [] : [header("References", refs.join(" "))]),
		...(own === true ? [`${OWN_COPY}: 1`] : []),
		"MIME-Version: 1.0",
	];
	const lines = (words: string) => Buffer.from(words.replace(/\r?\n/g, "\r\n"));
	const said = joined("alternative", [
		part("text/plain; charset=utf-8", lines(text)),
		part("text/html; charset=utf-8", lines(html)),
	]);
	const body =
		files.length === 0
			? said
			: joined("mixed", [
					said,
					...files.map(({ name, type, bytes }) => part(type, bytes, [`Content-Disposition: ${fileNamed(name)}`])),
				]);
	return Buffer.from(`${heads.join("\r\n")}\r\n${body}`);
}

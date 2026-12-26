// What never leaves Pi, and how little of the rest does. All of it is invented.
import assert from "node:assert/strict";
import { it } from "node:test";
import { answered, RULES } from "../ask.ts";
import type { Incoming } from "../incoming.ts";
import { LABELS } from "../labels.ts";
import { bare, MOST, sentOf } from "../private.ts";
import { ruled } from "../rules.ts";
import { HARD } from "./hard.ts";
import { QUOTES, REVIEW } from "./review.ts";

it("nothing of any of these leaves, however it is written", () => {
	const out = HARD.flatMap(([what, { from = "Vera", subject = "", text = "", near = "" }, never]) => {
		const mail = subject !== "";
		const rule = ruled(one({ from, subject, text, near, mail, site: mail ? "banco.example" : "" }));
		if (rule.kind !== "ask") return [];
		// Its own name and domain are what may be known.
		const sent = [rule.sent.from.replace(/Vera|\(banco\.example\)/g, ""), rule.sent.subject ?? "", rule.sent.text];
		assert.doesNotMatch(sent.join(" "), /\p{N}/u, what);
		return never.test(sent.join(" ")) ? [`${what}: ${sent.join(" | ")}`] : [];
	});
	assert.deepEqual(out, []);
});

const { ownOf } = await import(new URL("../../pi-mail/decode.ts", import.meta.url).href);
const read = (body: string, html: boolean, answers: boolean) =>
	ownOf(Buffer.from(body), "8bit", "utf-8", html, answers) as Pick<Incoming, "text" | "sure" | "near">;
it("nor of any the review found", () => {
	const out = REVIEW.flatMap(([what, { mail, html, ...words }, never]) => {
		const own = html === undefined ? {} : read(html, true, false);
		const rule = ruled(one({ mail: mail === true || html !== undefined, ...words, ...own }));
		const sent = rule.kind === "ask" ? JSON.stringify(rule.sent) : "";
		return never.test(sent) ? [`${what}: ${sent}`] : [];
	});
	assert.deepEqual(out, []);
});
it("somebody else's words in a mail never leave, nor what is around them", () => {
	const out = QUOTES.flatMap(([what, body, answers]) => {
		const text = body.startsWith("T:");
		const rule = ruled(
			one({ mail: true, subject: "Re: consulta", ...read(text ? body.slice(2) : body, !text, answers) }),
		);
		const sent = rule.kind === "ask" ? rule.sent.text : "";
		return /^(?:Dale)?$/.test(sent) ? [] : [`${what}: ${sent}`];
	});
	assert.deepEqual(out, []);
});

it("about codes, passwords, signing in, verifying or recovering, none of it is sent, wherever it says so", () => {
	const about = [
		...["Código postal", "your code", "la clave", "Contraseña", "password", "PIN", "un token", "inicio de sesión"],
		...["no puedo entrar al sistema", "log in", "Sign-in", "login", "acceso", "verificá", "verify", "recuperar"],
		...[
			"Reset",
			"restablecer",
			"confirmá tu cuenta",
			"confirm your email",
			"tus credenciales",
			"API key",
			"2FA",
			"OTP",
		],
	];
	for (const words of about)
		for (const at of ["from", "subject", "text", "near"] as const)
			for (const as of [words, words.toUpperCase(), words.normalize("NFD"), [...words].join("\u200b")]) {
				const rule = ruled(one({ mail: true, subject: "Hola", text: "qué tal", [at]: as }));
				assert.notEqual(rule.kind, "ask", `${at}: ${as}`);
			}
	for (const words of ["¿Venís el sábado?", "The site is down", "Pasame el presupuesto", "Can you send me the draft?"])
		assert.equal(ruled(one({ text: words })).kind, "ask", words);
});

it("only plain words go; all else is a mark, and always the same", () => {
	const all: readonly (readonly [string, string])[] = [
		["¿Venís el sábado a las 21:30? Somos 12", "¿Venís el sábado a las #? Somos #"],
		["Son $ 41.220,50 (vence el 18/01)", "Son # (vence el #)"],
		["mirá https://www.tienda.example/p/9?token=S#x, o otra.example/a", "mirá [link], o [link]"],
		["escribile a ana@casa.example o a @ana_paz", "escribile a [address] o a [person]"],
		["Hola @you, dice @somebody que sí", "Hola @you, dice @somebody que sí"],
		["CRITICAL: Kx9fQ y KXWPQ y aBcDe", "CRITICAL: #"],
		["ho\u202Ela\u0000\n\n  che 😂", "hola che"],
	];
	for (const [text, sent] of all) assert.equal(bare(text), sent);
});

it("only who, whose domain, the subject and the first letters are sent, and never more", () => {
	const long = "ñandú de la casa ".repeat(2_000);
	const mail = { from: long, site: "avisos.3.banco.com.ar", group: false, subject: long, text: long };
	const sent = sentOf(mail);
	assert.deepEqual(Object.keys(sent), ["from", "subject", "text"]);
	assert.deepEqual([[...sent.subject!].length, [...sent.text].length], [MOST.subject, MOST.text]);
	assert.match(sent.from, /^.{1,60} \(banco\.com\.ar\)$/u);
	// A chat has no subject; a number nobody saved has no name.
	const chat = { site: "", subject: "", text: "hola che" };
	assert.deepEqual(sentOf({ ...chat, from: "Ana", group: true }), { from: "Ana (in a group)", text: "hola che" });
	assert.deepEqual(sentOf({ ...chat, from: "+54 9 11 5555-0101", group: false }), {
		from: "unknown",
		text: "hola che",
	});
});

const one = (more: Partial<Incoming>): Incoming => ({
	...{ conversation: "c", message: "m", at: 1, from: "Ana", who: "ana", subject: "", text: "", mail: false },
	...{ group: false, said: "", older: false, site: "", near: "", sure: true, proved: false, ...more },
});
it("what is sure needs nobody: whose words aren't known, none, a reaction, a warning that can't be sent", () => {
	assert.deepEqual(ruled(one({ text: "¿venís?", sure: false })), { kind: "leave", why: "mixed" });
	assert.deepEqual(ruled(one({})), { kind: "leave", why: "wordless" });
	for (const text of ["jajaja", "JAJAJAJ 😂", "👍", "dale", "ok gracias", "lol", "Buenos días!!", "hahaha yes"])
		assert.deepEqual(ruled(one({ text })), { kind: "label", label: "chatter" }, text);
	for (const text of ["ayuda", "vení ya", "ok?", "llamame", "no puedo entrar", "help", "sos"])
		assert.equal(ruled(one({ text })).kind, "ask", text);
	const warning = { mail: true, subject: "New sign-in from Lagos", text: "Reset your password if it wasn't you." };
	assert.deepEqual(ruled(one(warning)), { kind: "warns", of: "account" });
	assert.deepEqual(ruled(one({ mail: true, subject: "API DOWN", text: "Error code 502" })), {
		kind: "warns",
		of: "fault",
	});
	assert.deepEqual(ruled(one({ mail: true, subject: "Tu código es 482913" })), { kind: "leave", why: "private" });
	// Only of mails: somebody's own words in a chat are what they are.
	assert.deepEqual(ruled(one({ text: "se me venció el nuevo acceso" })), { kind: "leave", why: "private" });
});

it("any answer but one word of the list is none", () => {
	for (const label of Object.keys(LABELS)) {
		assert.equal(answered(` ${label.toUpperCase()}\n`), label);
		assert.match(RULES, new RegExp(`^${label}: `, "m"));
	}
	for (const said of [
		"",
		"urgent",
		"broken, due",
		"The label is broken",
		'{"label":"broken"}',
		"constructor",
		"__proto__",
		"careful",
	])
		assert.equal(answered(said), undefined, said);
});

it("a long message made to be slow to read isn't", () => {
	const from = performance.now();
	for (const piece of ["a", "1", "ja", "clave ", "https://", "-", "a1", "reset ", "@"])
		for (const mail of [true, false]) ruled(one({ mail, subject: piece.repeat(5_000), text: piece.repeat(50_000) }));
	assert.ok(performance.now() - from < 2_000);
});

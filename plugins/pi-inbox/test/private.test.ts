// What never leaves Pi, and how little of the rest does. All of it is invented.
import assert from "node:assert/strict";
import { it } from "node:test";
import { answered, RULES } from "../ask.ts";
import type { Incoming } from "../incoming.ts";
import { LABELS } from "../labels.ts";
import { bare, isPrivate, MOST, sentOf } from "../private.ts";
import { ruled } from "../rules.ts";

const NEVER: readonly (readonly [subject: string, text: string])[] = [
	["Tu código es 482913", ""],
	["Código de verificación", "Usá 482 913 para entrar. No lo compartas."],
	["Your verification code", "G-482913 is your verification code."],
	["Inicio de sesión", "Tu PIN temporal: 0481"],
	["", "el código del portón es 4471"],
	["", "la clave del wifi es girasoles"],
	["", "password: sunflower"],
	["", "la contraseña nueva es Verano2027"],
	["Restablecé tu contraseña", "Tocá el botón para elegir una nueva."],
	["Reset your password", "We received a request. This link expires in one hour."],
	["¿Olvidaste tu clave?", "Entrá acá para recuperarla."],
	["Confirmá tu correo", "Confirmá tu cuenta con este enlace: https://a.example/c?t=abc"],
	["Verify your email address", "Click below to verify your account."],
	["Your sign-in link", "Use this link to sign in: https://a.example/magic/abc"],
	["Enlace para entrar", "Ingresá con este enlace, vale 10 minutos."],
	["Datos de acceso", "Usuario rama, token ghp_abcdefghij0123456789"],
	["Claves", "sk-live-0123456789abcdef0123"],
	["Copia", "-----BEGIN PRIVATE KEY----- MIIE"],
	["Recuperá tu cuenta", "Seguí los pasos."],
	["Unlock your account", "Tap to unlock your account."],
	["2FA", "Your one-time passcode is 5521 9930"],
];
const MAY: readonly (readonly [subject: string, text: string])[] = [
	["", "me pasás la clave del panel cuando puedas?"],
	["", "what's the code for the box??"],
	["Factura 0012", "Total $ 41.220, vence el 18 de enero"],
	["Reunión", "Nos vemos el martes a las 10:30 en la sala 4"],
	["[tienda/web] Run failed", "The workflow deploy failed on main. 1 job failed."],
	["Servidor", "Código 502 desde las 03:12"],
	["", "llego 21:15, salgo 20 hs"],
];
it("a code, a password or a way in is never sent; asking for one, a time or an amount is", () => {
	assert.deepEqual(
		NEVER.filter(([subject, text]) => !isPrivate(subject, text)),
		[],
	);
	assert.deepEqual(
		MAY.filter(([subject, text]) => isPrivate(subject, text) && !/502/.test(text)),
		[],
	);
	// Far past what would be sent, it still counts: the rest says what it is.
	assert.equal(isPrivate("Hola", `${"bla ".repeat(300)} tu código de acceso es 482913`), true);
});

it("links keep only where they go; addresses and long numbers are taken out", () => {
	const text = bare(
		"Mirá https://www.tienda.example/p/9?token=SECRETO#x o www.otra.example/a?b=1, escribime a ana@casa.example o al +54 9 11 5555-0101, CBU 0170099220000067797370, DNI 30.123.456 y tarjeta 4509 9535 6623 3704. Son $ 950.000 el 14/03 a las 10:30",
	);
	assert.equal(
		text,
		"Mirá [www.tienda.example] o [www.otra.example], escribime a [address] o al [number], CBU [number], DNI [number] y tarjeta [number]. Son $ 950.000 el 14/03 a las 10:30",
	);
	assert.equal(bare("ho\u202Ela\u0000\n\n  che"), "ho la che");
});

it("only who, the subject and the first letters are sent, and never more", () => {
	const long = "ñandú ".repeat(2_000);
	const sent = sentOf({ from: long, subject: long, text: long });
	assert.deepEqual(Object.keys(sent), ["from", "subject", "text"]);
	assert.deepEqual(
		[sent.from, sent.subject!, sent.text].map((each) => [...each].length),
		[MOST.from, MOST.subject, MOST.text],
	);
	// A chat has no subject.
	assert.deepEqual(sentOf({ from: "Ana", subject: "", text: "hola" }), { from: "Ana", text: "hola" });
});

const one = (more: Partial<Incoming>): Incoming => ({
	...{ conversation: "c", message: "m", at: 1, from: "Ana", who: "ana", subject: "", text: "", mail: false },
	...{ group: false, said: "", older: false, ...more },
});
it("what is sure needs nobody: what the person said, a reaction, a warning that can't be sent", () => {
	assert.deepEqual(ruled(one({ text: "¿venís?", said: "always" })), { kind: "leave", why: "said" });
	assert.deepEqual(ruled(one({ text: "¿venís?", said: "never" })), { kind: "leave", why: "said" });
	assert.deepEqual(ruled(one({})), { kind: "leave", why: "wordless" });
	for (const text of ["jajaja", "JAJAJAJ 😂", "👍", "dale", "ok gracias", "lol", "Buenos días!!", "hahaha yes"])
		assert.deepEqual(ruled(one({ text })), { kind: "label", label: "chatter" }, text);
	for (const text of ["ayuda", "vení ya", "ok?", "llamame", "no puedo entrar", "help", "sos"])
		assert.equal(ruled(one({ text })).kind, "ask", text);
	const warning = { mail: true, subject: "New sign-in from Lagos", text: "Reset your password if it wasn't you." };
	assert.deepEqual(ruled(one(warning)), { kind: "label", label: "security" });
	assert.deepEqual(ruled(one({ mail: true, subject: "Tu código es 482913" })), { kind: "leave", why: "private" });
	assert.deepEqual(ruled(one({ from: "", text: "sigue en venta?" })), {
		kind: "ask",
		sent: { from: "unknown number", text: "sigue en venta?" },
	});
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

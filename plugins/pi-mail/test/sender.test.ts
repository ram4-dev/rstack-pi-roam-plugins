// Whether who writes for the first time seems a person. Everybody here is invented.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BY_HAND, FORM, marksOf, ownerOf, PLATFORM, tracesIn, verdictOf } from "../sender.ts";

/** `Name <address>`; how it was sent; how many of theirs there are. */
const verdict = (from: string, traces = 0, times = 1) => {
	const [, name = "", address = ""] = /^(.*?)\s*<(.+)>$/.exec(from) ?? [];
	return verdictOf(marksOf({ name, address }), traces, times);
};

it("counts who seems a person", () => {
	for (const from of [
		"Ana Ríos <ana@cliente.example>",
		"Ana Ríos <ana.rios@cliente.example>",
		"Ana Ríos <arios@cliente.example>",
		"RÍOS, Ana María <amrios@cliente.example>",
		"<martin.suarez@empresa.example>",
		"Juan Pérez <juan@juanperez.example>",
		"Lucía <lucia@mail.empresa.example>",
		"Pepe <pepe1980@gmail.com>",
		"<zxk99@hotmail.com>",
		"Taller <tallerdelsur@gmail.com>",
	])
		assert.equal(verdict(from), "person", from);
	// By hand from their own program, whatever the address looks like.
	assert.equal(verdict("MS <m2@empresa.example>", BY_HAND), "person");
	// Three from a friend with no answer are still a friend's.
	assert.equal(verdict("Pepe Paz <pepe.paz@gmail.com>", 0, 5), "person");
});

it("lets go what two signs say, one of them of a program", () => {
	for (const [from, traces, times, why] of [
		["Facturación Acme <facturacion@acme.example>", 0, 9, "repeated"],
		["Soporte Acme <soporte@acme.example>", PLATFORM, 1, "platform"],
		["Acme <info@acme.example>", 0, 27, "repeated"],
		["Acme <hola@mail.acme.example>", PLATFORM, 2, "platform"],
		["Equipo de Acme <equipo@acme.example>", PLATFORM, 4, "platform"],
		["Acme Alertas <alertas-sistema@acme.example>", 0, 3, "repeated"],
		["Banco Ejemplo <notificacionesbanco@ejemplo.example>", PLATFORM, 1, "platform"],
		["Acme S.A. <acme@acme.example>", 0, 6, "repeated"],
		["Ana de Acme <ana@acme.example>", PLATFORM, 1, "platform"],
	] as const)
		assert.equal(verdict(from, traces, times), why, from);
});

it("says so when it isn't sure, and hides nobody by one sign", () => {
	for (const [from, traces, times] of [
		// A shop of one, writing by hand to ask for a price.
		["Taller Paz <info@tallerpaz.example>", BY_HAND, 1],
		["Taller Paz <info@tallerpaz.example>", 0, 1],
		["Ventas <ventas@empresa.example>", 0, 2],
		["<x1@empresa.example>", 0, 1],
		// By a program that sends for others, with somebody's name.
		["Ana Ríos <ana.rios@empresa.example>", PLATFORM, 1],
		// Three times, with somebody's name and nothing else.
		["Ana Ríos <ana.rios@empresa.example>", 0, 3],
	] as const)
		assert.equal(verdict(from, traces, times), "doubt", from);
	// A form: only the address it leaves.
	assert.equal(verdict("<bruno@gmail.com>", FORM | PLATFORM), "person");
	assert.equal(verdict("<bruno@taller.example>", FORM | PLATFORM), "doubt");
});

it("reads how a mail was sent", () => {
	const from = "ana@empresa.example";
	const traces = (head: string, msgid = "<1@empresa.example>") => tracesIn(head, msgid, from);
	assert.equal(traces(""), 0);
	for (const head of [
		"Feedback-ID: 1.us-east-1:AmazonSES",
		"X-SES-Outgoing: 2026.12.24-1.2.3.4".replace("1.2.3.4", "x"),
		"x-sg-eid: abc",
		"X-Mailgun-Sid: abc",
		"X-Auto-Response-Suppress: All",
		"X-Mailer: PHPMailer 6.9",
		"Return-Path: <bounces@plataforma.example>",
		"Return-Path: <bounce-123=nadie=x@empresa.example>",
	])
		assert.equal(traces(head), PLATFORM, head);
	assert.equal(traces("", "<010f@eu-west-1.amazonses.com>"), PLATFORM);
	assert.equal(traces("", "<abc@geopod-ismtpd-7>"), PLATFORM);
	assert.equal(traces("Return-Path: <ana@correo.empresa.example>"), 0, "the same owner's");
	assert.equal(traces("Return-Path: <srs0=ab=cd=empresa.example=ana@otro.example>"), 0, "sent on by another mailbox");
	for (const head of [
		"X-Mailer: Apple Mail (2.3826)",
		"X-Mailer: iPhone Mail (22G86)",
		"User-Agent: Mozilla Thunderbird",
	])
		assert.equal(traces(head), BY_HAND, head);
	assert.equal(traces("", "<CAxyz@mail.gmail.com>"), BY_HAND);
	assert.equal(traces("Feedback-ID: x", "<CAxyz@mail.gmail.com>"), PLATFORM);
	assert.deepEqual(["a.b.empresa.com.ar", "empresa.com.ar", "mail.empresa.example"].map(ownerOf), [
		"empresa.com.ar",
		"empresa.com.ar",
		"empresa.example",
	]);
});

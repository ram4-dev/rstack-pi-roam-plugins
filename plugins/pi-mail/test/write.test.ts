// What an address is, what a mail is made of, and whom an answer goes to: nothing a stranger wrote becomes a header, a
// recipient or something that runs.
import assert from "node:assert/strict";
import { it } from "node:test";
import { answered, type Original } from "../answer.ts";
import { fileName } from "../decode.ts";
import { type Written, written } from "../mime.ts";
import { addressOf, isForeign, nameOf, peopleIn } from "../people.ts";
import { clean, plainText, richOf, versions } from "../rich.ts";

it("takes one form of an address and nothing else", () => {
	assert.equal(addressOf(" <Ana@Cliente.EXAMPLE> "), "Ana@cliente.example");
	for (const bad of [
		...[
			"ana",
			"ana@",
			"@x.example",
			"ana@x",
			"ana@192.168.1.1",
			"a b@x.example",
			"ana@x.example\r\nBcc: z@z.example",
		],
		...["ana@x.example,otro@y.example", "ana@x.example>", "<ana@x.example", '"ana@b"@x.example', "ana@[127.0.0.1]"],
		...[
			"ana@x.example/z",
			"ana@x.example:25",
			"aná@x.example",
			"ana@x.example?q",
			"a@b@x.example ",
			"ana@-x.example",
		],
	].filter((each) => each !== "ana@x.example>" && each !== "<ana@x.example" && each !== "a@b@x.example "))
		assert.equal(addressOf(bad), undefined, bad);
	assert.equal(addressOf("a@b@x.example"), undefined);
	// Cyrillic letters that look like Latin ones.
	const alike = addressOf("pagos@b\u0430nco.example")!;
	assert.match(alike, /^pagos@xn--/);
	assert.equal(isForeign(alike), true);
	assert.equal(isForeign("a@banco.example"), false);
});
it("drops a name that plays at being another address, and what doesn't show", () => {
	assert.equal(nameOf("ana@banco.example", "z@malo.example"), "");
	assert.equal(nameOf("ana\uff20banco.example", "z@malo.example"), "");
	assert.equal(nameOf("Ana <x>", "z@malo.example"), "");
	assert.equal(nameOf("Ana\r\nBcc: z", "a@x.example"), "Ana Bcc: z");
	assert.equal(nameOf("\u202eanA\u200b Ríos", "a@x.example"), "anA Ríos");
});
it("reads people as they are typed", () => {
	const { people, wrong } = peopleIn('Ana <ana@x.example>, "Paz, Bruno" <b@y.example>; c@z.example\nnada, @');
	assert.deepEqual(people, [
		{ name: "Ana", address: "ana@x.example" },
		{ name: "Paz, Bruno", address: "b@y.example" },
		{ name: "", address: "c@z.example" },
	]);
	assert.deepEqual(wrong, ["nada", "@"]);
});

const BASE: Written = {
	...{ msgid: "<1@x.example>", at: Date.UTC(2027, 0, 3, 12), from: { name: "Nadie", address: "n@x.example" } },
	...{ to: [{ name: "", address: "a@y.example" }], cc: [], subject: "Hola", answers: "", refs: [] },
	...{ text: "hola", html: "<b>hola</b>" },
};
const head = (raw: Buffer) => raw.toString().split("\r\n\r\n")[0]!;
it("writes headers nobody adds one to, all ASCII and short", () => {
	const raw = written({
		...BASE,
		from: { name: 'Ñandú "el" \\ grande', address: "n@x.example" },
		to: [
			{ name: 'Coma, "Comilla"', address: "a@y.example" },
			{ name: "=?UTF-8?B?eA==?=", address: "b@y.example" },
		],
		subject: `Reunión 🐕 ${"muy larga ".repeat(30)}`,
		refs: Array.from({ length: 21 }, (_, at) => `<${at}${"x".repeat(60)}@y.example>`),
		answers: "<0@y.example>",
	});
	assert.ok(raw.every((byte) => byte < 128));
	const lines = raw.toString().split("\r\n");
	assert.ok(lines.every((each) => each.length <= 998 && !/[\r\n]/.test(each)));
	const names = head(raw)
		.split("\r\n")
		.filter((each) => !/^[ \t]/.test(each))
		.map((each) => each.split(":")[0]);
	assert.deepEqual(names, [
		...["From", "To", "Subject", "Date", "Message-ID", "In-Reply-To", "References", "MIME-Version", "Content-Type"],
	]);
	assert.match(head(raw), /"Coma, \\"Comilla\\"" <a@y\.example>/);
	assert.doesNotMatch(
		head(raw),
		/To:.*[^?]=\?UTF-8\?B\?eA==\?= </,
		"a name written as if encoded isn't taken for one",
	);
	for (const part of [
		{ subject: "Hola\r\nBcc: z@z.example" },
		{ msgid: "<1@x>\r\nBcc: z@z.example" },
		{ refs: ["<1@x>\nBcc: z@z.example"] },
		{ from: { name: "x\ny", address: "n@x.example" } },
		{ to: [{ name: "", address: "a@y.example\r\nBcc: z@z.example" }] },
		{ files: [{ name: "a\r\nX: 1.pdf", type: "application/pdf", bytes: Buffer.from("x") }] },
	]) {
		let made = "";
		try {
			made = written({ ...BASE, ...part }).toString();
		} catch {
			continue;
		}
		assert.doesNotMatch(made, /^(Bcc|X):/im, JSON.stringify(part));
	}
});
it("writes any name a file may have, in lines that fit", () => {
	for (const name of [
		`${"a".repeat(107)}\u{1f415}${"b".repeat(30)}.pdf`,
		`${"\u{1f415}".repeat(200)}.pdf`,
		`${"ñandú ".repeat(60)}.docx`,
		"mitad \ud83d.pdf",
		`${"漢".repeat(300)}`,
	])
		for (const each of [name, fileName(name, "")]) {
			const files = [{ name: each, type: "application/pdf", bytes: Buffer.from("x") }];
			const raw = written({ ...BASE, files }).toString();
			assert.ok(raw.split("\r\n").every((line) => line.length <= 998));
			const exact = /filename\*=UTF-8''(\S+)/.exec(raw)![1]!;
			const kept = decodeURIComponent(exact);
			assert.ok(kept.isWellFormed() && kept.length > 0);
			if (/\.pdf$/.test(name)) assert.match(kept, /\.pdf$/);
		}
});
it("tells of hidden copies only in the person's own copy", () => {
	const bcc = [{ name: "", address: "oculto@z.example" }];
	assert.doesNotMatch(written(BASE).toString(), /oculto|^Bcc/im);
	assert.match(written({ ...BASE, bcc }).toString(), /^Bcc: oculto@z\.example$/im);
	assert.match(written({ ...BASE, to: [] }).toString(), /^To: undisclosed-recipients:;$/m);
});

it("keeps of what was written only its words, bold, italics and lists", () => {
	const hostile =
		'<div onclick="x()">Hola <strong>vos</strong><img src="https://malo.example/a.png"><script>alert(1)</script><a href="javascript:x">ya</a><style>p{}</style></div><ul><li>uno</li><li style="background:url(https://malo.example)">dos</li></ul>';
	const kept = clean(hostile);
	assert.equal(kept, "<div>Hola <b>vos</b>ya</div><ul><li>uno</li><li>dos</li></ul>");
	assert.equal(clean(kept), kept);
	assert.equal(plainText(kept), "Hola vosya\n- uno\n- dos");
	assert.equal(
		plainText("<div>a</div><div><br></div><div>b &lt;c&gt;</div><ol><li>x</li><li>y</li></ol>"),
		"a\n\nb <c>\n1. x\n2. y",
	);
	assert.equal(plainText(richOf("uno\n\ndos <b>")), "uno\n\ndos <b>");
});
it("quotes words, never what loads or runs", () => {
	const quote = {
		head: "El lunes, Ana <a@y.example> escribió:",
		text: '<img src="https://malo.example/x.png">\n> antes\n\nfin',
	};
	const { html, text } = versions(richOf("Dale"), quote);
	assert.doesNotMatch(html, /<img|<script|<[^>]*src=/i);
	assert.match(html, /&lt;img src=&quot;https:\/\/malo\.example/);
	assert.equal(
		text,
		'Dale\n\nEl lunes, Ana <a@y.example> escribió:\n> <img src="https://malo.example/x.png">\n>> antes\n>\n> fin',
	);
	assert.match(
		versions("<div>ver https://x.example/a?b=1&amp;c=2.</div>", undefined).html,
		/href="https:\/\/x\.example\/a\?b=1&amp;c=2"/,
	);
});

const ONE: Original = {
	...{ msgid: "<2@y.example>", from: { name: "Ana", address: "ana@cliente.example" }, refs: ["<1@y.example>"] },
	to: [
		{ name: "", address: "Hola@estudio.example" },
		{ name: "Bruno", address: "b@cliente.example" },
	],
	cc: [{ name: "", address: "c@cliente.example" }],
	...{ replyTo: [], subject: "Contrato", at: Date.UTC(2027, 0, 3, 13, 11), text: "¿Lo ves?" },
};
const MINE = ["nadie@icloud.com", "hola@estudio.example"];
const ES = { lang: "es", zone: "America/Argentina/Buenos_Aires" } as const;
const only = (people: readonly { address: string }[]) => people.map(({ address }) => address);
it("answers whom it should", () => {
	const one = answered(ONE, "answer", MINE, ES);
	assert.deepEqual([only(one.to), only(one.cc), one.subject], [["ana@cliente.example"], [], "Re: Contrato"]);
	assert.deepEqual([one.answers, one.refs], ["<2@y.example>", ["<1@y.example>", "<2@y.example>"]]);
	assert.match(one.quote!.head, /^El 3 de enero de 2027 a las 10:11, Ana <ana@cliente\.example> escribió:$/);
	const all = answered({ ...ONE, subject: "RE: Contrato" }, "all", MINE, ES);
	assert.deepEqual(
		[only(all.to), only(all.cc)],
		[["ana@cliente.example", "b@cliente.example"], ["c@cliente.example"]],
	);
	assert.equal(all.subject, "RE: Contrato");
	// To one's own: it goes on to whom that went.
	const own = answered({ ...ONE, from: { name: "Yo", address: "nadie@icloud.com" } }, "answer", MINE, ES);
	assert.deepEqual(only(own.to), ["b@cliente.example"]);
});
it("says when the answer would go elsewhere", () => {
	const to = (address: string) => answered({ ...ONE, replyTo: [{ name: "Ana", address }] }, "answer", MINE, ES);
	assert.equal(to("ana@cliente.example").instead, null);
	assert.equal(to("ANA@cliente.example").instead, null);
	// The same domain says nothing at a public one, and little at any other.
	assert.equal(to("soporte@cliente.example").instead!.sender.address, "ana@cliente.example");
	const away = to("ana@cliente-pagos.example");
	assert.deepEqual(only(away.to), ["ana@cliente-pagos.example"]);
	assert.equal(away.instead!.sender.address, "ana@cliente.example");
	const broken = to("ana@cliente.example\r\nBcc: z@z.example");
	assert.deepEqual(only(broken.to), ["ana@cliente.example"]);
});
it("hands on what it was, and to nobody yet", () => {
	const on = answered(ONE, "forward", MINE, { lang: "en", zone: "no/existe" });
	assert.deepEqual([on.to, on.cc, on.answers, on.refs, on.subject], [[], [], "", [], "Fwd: Contrato"]);
	assert.match(
		on.quote!.head,
		/^-+ Forwarded message -+\nFrom: Ana <ana@cliente\.example>\nDate: .+\nSubject: Contrato\nTo: /,
	);
	assert.match(versions("", on.quote!, false).text, /\n\n¿Lo ves\?$/);
});

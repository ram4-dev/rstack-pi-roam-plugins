import assert from "node:assert/strict";
import { it } from "node:test";
import { gotAt } from "../addresses.ts";
import { cleanAddress, cleanPassword, looksRight } from "../app-password.ts";
import { deceives } from "../deceives.ts";
import { cidOf, fileName, line, startOf } from "../decode.ts";
import { isPublic } from "../network.ts";
import { bodyHeaders, cleaned } from "../safe-html.ts";
import { HOSTILE } from "./hostile.ts";

it("leaves nothing that runs, asks or loads", () => {
	const { html, remote } = cleaned(HOSTILE);
	assert.doesNotMatch(html, /<(script|form|input|button|iframe|object|embed|svg|math|style|link|meta|base|video)\b/i);
	assert.doesNotMatch(html, /\son\w+\s*=|javascript:|srcdoc|url\(/i);
	assert.doesNotMatch(html, />x</, "its title is no text");
	// The one that only tells the mail was opened is not asked for.
	assert.deepEqual(remote, ["https://seguimiento.invalid/fondo.png"]);
	const page = cleaned(HOSTILE);
	assert.doesNotMatch(page.css + page.body, /position|z-index|import|url\(/i);
	for (const bad of [
		`<a href="javascript:alert(1)">x</a>`,
		`<a href=" java&#10;script:alert(1)">x</a>`,
		`<a href="data:text/html,x">x</a>`,
		`<svg onload=alert(1)><a xlink:href="javascript:1">x</a></svg>`,
		`<img src="data:image/svg+xml;base64,PHN2Zy8+">`,
		`<iframe srcdoc="<script>1</script>"></iframe>`,
		`<img src=x onerror=alert(1)>`,
		`<math><mtext><style><img src onerror=alert(1)></style></mtext></math>`,
		`<meta http-equiv="refresh" content="0;url=https://x.invalid">`,
		`<noscript><p title="</noscript><img src=x onerror=alert(1)>">`,
	])
		assert.doesNotMatch(cleaned(bad).html, /javascript:|data:|onload|onerror|srcdoc|<img[^>]*src=|<meta|<svg/i, bad);
	// Deep as it may be, it ends.
	assert.ok(cleaned("<div>".repeat(50_000)).html.length < 5_000_000);
});

it("lets no piece cover another", () => {
	const { html } = cleaned(
		`<a href="https://x.invalid" style="position:fixed;inset:0;z-index:9;opacity:0;color:red">.</a>
		<p style="margin-top:-900px;padding:4px;POSITION:absolute;to\\70:0;background:url(https://x.invalid/a)">b</p>`,
	);
	assert.match(html, /style="opacity:0;color:red"/);
	assert.match(html, /style="padding:4px;background:none"/);
	assert.match(cleaned(`<p style="height:100vh;width:50dvw;color:red">a</p>`).html, /style="color:red"/);
	assert.doesNotMatch(html, /position|inset|margin|url|\\/i);
});

it("loads a remote picture only as bytes already here", () => {
	const mail = `<img src="https://x.invalid/a.png" alt="A"><img src="cid:1">`;
	assert.deepEqual(cleaned(mail).remote, ["https://x.invalid/a.png"]);
	const { html } = cleaned(mail, (at) => (at.startsWith("https") ? "data:image/png;base64,AA" : undefined));
	assert.match(html, /src="data:image\/png/);
	assert.doesNotMatch(html, /x\.invalid|cid:/);
	assert.doesNotMatch(cleaned(mail, () => "data:image/svg+xml;base64,AA").html, /svg/);
	const csp = bodyHeaders(undefined)["Content-Security-Policy"]!;
	assert.match(csp, /default-src 'none'.*img-src data:.*sandbox allow-scripts/);
	assert.doesNotMatch(csp, /allow-same-origin|unsafe-eval|https:|allow-popups|allow-top/);
});

it("keeps how a mail is dressed, and nothing of it that acts", () => {
	const mail = `<html><head><!--[if mso]><style>.a{color:blue}</style><![endif]--><style><!--
		body, .a { color: red; margin: 0 auto !important; position: fixed; background: #fff url(https://x.invalid/b.png) }
		.a::after { content: "x"; } .b { behavior: url(x); background: u\\72l(https://x.invalid/c) }
		@import "https://x.invalid/a.css"; @font-face { font-family: F; src: url(https://x.invalid/f) }
		@media only screen and (max-width: 600px) { .a { width: 100% !important } @media print { p { color: red } } }
		@media (prefers-color-scheme: dark) { .a { color: white } }
		</style><script>x</script></style>
		--></style></head><body bgcolor="#eef3ee" class='k" onload="x' style="padding:0;top:1px"><p class="a">Hola</p></body></html>`;
	const { html, css, body, remote } = cleaned(mail);
	assert.match(css, /body, \.a\{color:red;margin:0 auto!important;background:#fff none\}/);
	assert.match(css, /@media only screen and \(max-width: 600px\)\{\.a\{width:100%!important\}\}/);
	assert.doesNotMatch(css, /blue|white|@import|font-face|content|behavior|72l|position|<|x\.invalid|print/);
	assert.match(html, /<p class="a">Hola<\/p>/);
	assert.equal(body, ` class="k&quot; onload=&quot;x" style="background-color:#eef3ee;padding:0"`);
	assert.deepEqual(remote, ["https://x.invalid/b.png"]);
	const dressed = cleaned(mail, () => "data:image/png;base64,AA");
	assert.match(dressed.css, /background:#fff url\(data:image\/png;base64,AA\)/);
	// A null that would pass for one of ours, a sheet cut short, and comments never closed.
	assert.doesNotMatch(cleaned(`<p style="background:\0https://x.invalid\0">a</p>`).html, /url/);
	assert.equal(cleaned(`<style>.a{color:red`).css, "");
	const began = Date.now();
	cleaned(`<style>${"/*".repeat(100_000)}</style><p style="${"/*".repeat(500_000)}">${"<!--".repeat(200_000)}`);
	assert.ok(Date.now() - began < 5_000);
});

it("keeps the place of a picture that isn't here, and leaves out one that only tells", () => {
	const { html, remote } = cleaned(
		`<img src="//x.invalid/a.png" width="600" height="200" alt="Oferta"><img src="https://t.invalid/1" width="1" height="1">
		<img src="https://t.invalid/2" style="width:1px;height:1px"><td background="https://x.invalid/b.png">b</td>`,
	);
	assert.match(html, /<img width="600" height="200" alt="Oferta"[^>]*>/);
	assert.deepEqual(remote, ["https://x.invalid/a.png", "https://x.invalid/b.png"]);
});

it("knows a picture the mail brings however it is named", () => {
	assert.equal(cidOf("Logo%40Mail.Example"), "logo@mail.example");
	assert.equal(cidOf("a%zz&amp;b"), "a%zz&b");
});

it("tells a link that says one site and goes to another", () => {
	assert.ok(deceives("www.banco.example", "https://seguridad-cuentas.invalid/entrar"));
	assert.ok(deceives("https://banco.example/x", "https://banco.example.evil.invalid/x"));
	assert.ok(!deceives("www.banco.example", "https://banco.example/"));
	assert.ok(!deceives("banco.example", "https://web.banco.example/"));
	assert.ok(!deceives("tus pedidos", "https://tienda.example/"));
});

it("names a file by what is safe of its name", () => {
	for (const [given, made] of [
		["../../etc/passwd", "passwd"],
		["..\\..\\Windows\\System32\\a.dll", "a.dll"],
		["/etc/cron.d/x", "x"],
		["..", "file"],
		[".bashrc", "bashrc"],
		["CON.txt", "file"],
		["factura\u202Efdp.exe", "facturafdp.exe"],
		["a\r\nSet-Cookie: x.pdf", "a Set-Cookie_ x.pdf"],
		["", "file"],
	] as const)
		assert.equal(fileName(given, "application/pdf"), made, JSON.stringify(given));
	assert.ok(fileName(`${"a".repeat(5_000)}.pdf`, "").endsWith(".pdf"));
	assert.ok(fileName(`${"a".repeat(5_000)}.pdf`, "").length <= 120);
	assert.equal(line("a\u202Eb\u0000\n c", 9), "ab c");
	assert.equal(startOf(Buffer.from("SG9sYSBtdW5kbw=="), "base64", "utf-8", false), "Hola mundo");
	assert.equal(startOf(Buffer.from("<style>p{}</style><p>Ma&ntilde;ana &#233;l</p>"), "", "", true), "Mañana él");
});

it("knows a private address from a public one", () => {
	for (const each of [
		"10.0.0.1",
		"127.0.0.1",
		"192.168.1.1",
		"172.20.0.1",
		"169.254.169.254",
		"100.100.1.1",
		"0.0.0.0",
		"::1",
	])
		assert.ok(!isPublic(each), each);
	for (const each of ["fe80::1", "fd00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "x"])
		assert.ok(!isPublic(each), each);
	for (const each of ["8.8.8.8", "17.42.251.62", "2607:f8b0:4004:c07::6d"]) assert.ok(isPublic(each), each);
});

it("tells which of the person's addresses a mail came to", () => {
	const mine = ["nadie.de.prueba@icloud.com", "hola@estudio.example"];
	assert.equal(gotAt(["Hola@Estudio.example"], mine), "hola@estudio.example");
	assert.equal(
		gotAt(["ana@x.example", "nadie.de.prueba+tienda@icloud.com"], mine),
		"nadie.de.prueba+tienda@icloud.com",
	);
	assert.equal(gotAt(["ventas@estudio.example"], mine), "ventas@estudio.example", "all the domain's comes here");
	assert.equal(gotAt(["ventas@estudio.example", "hola@estudio.example"], mine), "hola@estudio.example");
	assert.equal(gotAt(["otra@icloud.com"], mine), "", "not everyone at iCloud");
	assert.equal(gotAt([], mine), "");
});

it("sends a password as its provider writes it, however it was pasted", () => {
	for (const each of [
		"abcd efgh ijkl mnop",
		"abcdefghijklmnop",
		" abcd\u00a0efgh\u2009ijkl mnop\r\n",
		"\u200babcd efgh\u2060 ijkl mnop\ufeff",
	]) {
		assert.equal(cleanPassword("gmail", each), "abcdefghijklmnop", JSON.stringify(each));
		assert.ok(looksRight("gmail", each));
	}
	for (const each of [
		"abcd-efgh-ijkl-mnop",
		"abcdefghijklmnop",
		"\u202aabcd\u2011efgh\u2013ijkl\u2014mnop\u202c ",
		"abcd - efgh - ijkl - mnop",
	]) {
		assert.equal(cleanPassword("icloud", each), "abcd-efgh-ijkl-mnop", JSON.stringify(each));
		assert.ok(looksRight("icloud", each));
	}
	// Another shape is told, and goes as it is but for what nobody sees.
	for (const kind of ["gmail", "icloud"] as const)
		for (const each of [
			"mi clave de siempre",
			"Mi clave\u2013de siempre1",
			"abcdef-ghijkl-mnopqr",
			"ABCD-efgh-ijkl-mnop",
		]) {
			assert.ok(!looksRight(kind, each));
			assert.equal(cleanPassword(kind, `\u200b${each}\n`), each);
		}
	assert.equal(cleanAddress(" nadie.de.prueba\u200b@icloud.com\u00a0"), "nadie.de.prueba@icloud.com");
});

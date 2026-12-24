import assert from "node:assert/strict";
import { it } from "node:test";
import { gotAt } from "../addresses.ts";
import { cleanAddress, cleanPassword, looksRight } from "../app-password.ts";
import { deceives } from "../deceives.ts";
import { fileName, line, startOf } from "../decode.ts";
import { isPublic } from "../network.ts";
import { bodyHeaders, cleaned } from "../safe-html.ts";
import { HOSTILE } from "./hostile.ts";

it("leaves nothing that runs, asks or loads", () => {
	const { html, remote } = cleaned(HOSTILE);
	assert.doesNotMatch(
		html,
		/<(script|form|input|button|img|iframe|object|embed|svg|math|style|link|meta|base|video)\b/i,
	);
	assert.doesNotMatch(html, /\son\w+\s*=|javascript:|srcdoc|url\(/i);
	assert.doesNotMatch(html, />x</, "its title is no text");
	assert.deepEqual(remote, ["https://seguimiento.invalid/abierto.gif?id=nadie.de.prueba"]);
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
		assert.doesNotMatch(cleaned(bad).html, /javascript:|data:|onload|onerror|srcdoc|<img|<meta|<svg/i, bad);
	// Deep as it may be, it ends.
	assert.ok(cleaned("<div>".repeat(50_000)).html.length < 5_000_000);
});

it("lets no piece cover another", () => {
	const { html } = cleaned(
		`<a href="https://x.invalid" style="position:fixed;inset:0;z-index:9;opacity:0;color:red">.</a>
		<p style="margin-top:-900px;padding:4px;POSITION:absolute;to\\70:0;background:url(https://x.invalid/a)">b</p>`,
	);
	assert.match(html, /style="color:red"/);
	assert.match(html, /style="padding:4px"/);
	assert.match(cleaned(`<p style="height:100vh;width:50dvw;color:red">a</p>`).html, /style="color:red"/);
	assert.doesNotMatch(html, /position|inset|opacity|margin|url|\\/i);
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

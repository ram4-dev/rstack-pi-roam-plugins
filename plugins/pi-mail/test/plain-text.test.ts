// A mail as an agent reads it: what its person sees, without what the mail hides from them.
import assert from "node:assert/strict";
import { it } from "node:test";
import { plainOf, tidy } from "../plain-text.ts";
import { parsed, scopeOf } from "../scope.ts";

it("says what is seen, a block to a line, and where a link leads", () => {
	assert.equal(
		plainOf(
			'<style>p{color:red}</style><p>Hola,&nbsp;Nadie</p><table><tr><td>Total</td><td>&euro; 3 &lt; 5</td></tr></table><p>Mir&aacute; <a href="https://x.example/a?b=1&amp;c=2"><b>tu pedido</b></a><br>Ana</p><script>alert(1)</script>',
		),
		"Hola, Nadie\nTotal € 3 < 5\n\nMirá tu pedido (https://x.example/a?b=1&c=2)\nAna",
	);
});

it("leaves out what the mail hides", () => {
	for (const hidden of [
		'<div style="display:none">OCULTO</div>',
		'<span style="font-size:0">OCULTO</span>',
		'<p style="color:#fff;visibility: hidden">OCULTO</p>',
		"<p hidden>OCULTO</p>",
		'<div style="max-height:0;overflow:hidden"><p>OCULTO</p></div>',
		'<x-raro style="display:none"><b>OCULTO</b></x-raro>',
		"<!-- OCULTO -->",
		"<title>OCULTO</title>",
		'<img alt="OCULTO" src="https://x.example/a.png">',
	])
		assert.equal(plainOf(`<p>Visto</p>${hidden}`), "Visto", hidden);
	assert.equal(plainOf('<p style="opacity:0.9;font-size:0.9em;line-height:0;min-width:0">Visto</p>'), "Visto");
	assert.equal(tidy("Ho\u200bla \u202eadiós\u{e0041}\r\n\r\n\r\n\r\nfin"), "Hola adiós\n\nfin");
});

it("names a conversation or a folder, whatever is in its id", () => {
	const at = { kind: "thread", account: "a-1", id: "<x:y@z>\nq" } as const;
	assert.deepEqual(parsed(scopeOf(at)), at);
	for (const bad of ["", "thread", "thread:a", "otra:a:b", "place::x"]) assert.equal(parsed(bad), undefined);
});

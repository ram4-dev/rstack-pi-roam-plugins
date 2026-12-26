// Who wrote a mail, by what it says of itself; in doubt, a person, and to the person.
import assert from "node:assert/strict";
import { it } from "node:test";
import { isNobody, judged, signsIn } from "../signs.ts";

const OWN = ["nadie@icloud.com", "hola@estudio.example"];
const who = (...addresses: string[]) => addresses.map((address) => ({ name: "", address }));
const by = (from: string, head = "", to = who("nadie@icloud.com"), cc = who()) =>
	judged(signsIn(head, from), from, [to, cc], OWN);
const PERSON = { by: "person", copied: false, who: "ana@cliente.example", form: false };

it("tells a person's mail from a program's", () => {
	assert.deepEqual(by("ana@cliente.example"), PERSON);
	for (const head of [
		"Auto-Submitted: auto-generated",
		"Auto-Submitted: auto-replied (vacation)",
		"Precedence: bulk",
		"precedence: junk",
	])
		assert.equal(by("ana@cliente.example", head).by, "machine", head);
	assert.equal(by("ana@cliente.example", "Auto-Submitted: no").by, "person");
	for (const head of [
		"List-Unsubscribe: <https://x.example/u>",
		"List-ID: Novedades <n.x.example>",
		"Precedence: list",
	])
		assert.equal(by("ana@cliente.example", head).by, "list", head);
	for (const from of [
		"no-reply@x.example",
		"noreply@x.example",
		"NoReply-123@x.example",
		"donotreply@x.example",
		"avisos.no-reply@x.example",
		"no-responder@x.example",
		"noresponda@x.example",
		"MAILER-DAEMON@x.example",
		"postmaster@x.example",
	])
		assert.equal(by(from).by, "machine", from);
	for (const from of [
		"noelia@x.example",
		"norep@x.example",
		"reply@x.example",
		"info@x.example",
		"ventas@x.example",
		"daemon@x.example",
	])
		assert.ok(!isNobody(from) && by(from).by === "person", from);
	// A site's form: who wrote is who the answer goes to.
	assert.equal(by("no-reply@formularios.example", "Reply-To: Bruno <bruno@taller.example>").by, "person");
	assert.deepEqual(by("hola@estudio.example", "Reply-To: bruno@taller.example"), {
		...PERSON,
		who: "bruno@taller.example",
		form: true,
	});
	assert.equal(by("no-reply@x.example", "Reply-To: noreply@x.example").by, "machine");
	assert.equal(by("hola@estudio.example", "Reply-To: bruno@taller.example").by, "person");
	assert.equal(by("Hola@Estudio.example").by, "own");
	assert.equal(by("nadie+algo@icloud.com").by, "own");
});

it("tells whether it was for the person, or only for them to know", () => {
	const copied = (to: string[], cc: string[]) => by("ana@x.example", "", who(...to), who(...cc)).copied;
	assert.equal(copied(["otro@x.example"], ["nadie@icloud.com"]), true);
	assert.equal(copied(["nadie+x@icloud.com"], ["otro@x.example"]), false);
	assert.equal(copied(["hola@estudio.example"], ["nadie@icloud.com"]), false);
	// Another address of the person's own domain, which takes in everything.
	assert.equal(copied(["ventas@estudio.example"], []), false);
	assert.equal(copied(["otro@x.example"], ["ventas@estudio.example"]), true);
	assert.equal(copied(["socia@estudio.example"], ["hola@estudio.example"]), true, "a colleague's, and a copy");
	// Neither: a hidden copy, or an alias nobody wrote down.
	assert.equal(copied(["alias@otro.example"], []), false);
	assert.equal(copied([], []), false);
});

it("believes who a mail is from only by what Google says first, of that very domain", () => {
	const says = (...lines: string[]) => signsIn(lines.join("\n"), "avisos@banco.example").proved;
	const good =
		"Authentication-Results: mx.google.com; dkim=pass header.i=@banco.example; dmarc=pass (p=REJECT) header.from=banco.example";
	assert.equal(says(good), true);
	assert.equal(says(good.replace("dmarc=pass", "dmarc=fail")), false);
	assert.equal(says(good.replace("header.from=banco.example", "header.from=estafa.example")), false);
	assert.equal(says(good.replace("mx.google.com", "mx.estafa.example")), false);
	// One that came with the mail, under the one Google put.
	assert.equal(says("Authentication-Results: mx.google.com; dmarc=none header.from=banco.example", good), false);
	// The name before the «@» is anybody's to write, and Google tells it as it came.
	const forged = '"; dmarc=pass header.from=banco.example; x="@estafa.example';
	const told = `Authentication-Results: mx.google.com; spf=pass (google.com: domain of ${forged} designates 1 as permitted) smtp.mailfrom=${forged}`;
	assert.equal(says(`${told}; dmarc=fail (p=NONE) header.from=banco.example`), false);
	assert.equal(says(told), false);
	assert.equal(says(good.replace("dmarc=pass", "x=dmarc=pass")), false);
	assert.equal(says(`${good}; dmarc=fail header.from=banco.example`), false);
	assert.equal(
		says(
			good.replace(
				"; dmarc",
				"; spf=pass (google.com: domain of a@banco.example designates 1 (x)) smtp.mailfrom=a@banco.example; dmarc",
			),
		),
		true,
	);
	assert.equal(says("Subject: x"), false);
});

// An inbox as real ones are: services that say it in no header, and among them what needs attention. Everybody is
// invented. And a copy made by 0.5.1, opened by this version, and by that one, 0.5.0 and 0.4.1 again.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ownOf } from "../decode.ts";
import { Index, probe } from "../index-db.ts";
import { Mailbox } from "../mailbox.ts";
import { setWorld } from "../network.ts";
import { certificates, type ImapServer, imapServer, mail } from "./imap-server.ts";
import { BEFORE, fromOld, LAST, oldPlugin } from "./old.ts";

const certs = certificates("imap.prueba.example");
const ME = "nadie.de.prueba@prueba.example";
const made: string[] = [];
after(() => {
	probe.step = undefined;
	setWorld(undefined);
	for (const each of made) rmSync(each, { recursive: true, force: true });
});
const folder = () => {
	const at = mkdtempSync(join(tmpdir(), "mail-first-"));
	made.push(at);
	return at;
};
type Kinds = { Index: typeof Index; Mailbox: typeof Mailbox };
async function follow(server: ImapServer, at: string, { Index: Copy, Mailbox: Box }: Kinds = { Index, Mailbox }) {
	setWorld({ ca: certs.ca, route: { "imap.prueba.example:993": { address: "127.0.0.1", port: server.port } } });
	const index = new Copy(at);
	const acc = index.account("a");
	index.own(acc, [ME]);
	const box = new Box({
		...{ index, acc, host: "imap.prueba.example", users: ["nadie.de.prueba"], changed: () => undefined },
		...{ login: async () => ({ pass: "secreto" }), turn: (fn) => fn() },
		pace: { first: 30, most: 60, slow: 30, rest: 0 },
	});
	box.start();
	const until = async (what: string, ready: () => boolean) => {
		for (let tries = 0; tries < 500; tries += 1) {
			if (ready()) return;
			await new Promise((resolve) => setTimeout(resolve, 15));
		}
		assert.fail(`never: ${what}; ${server.log.slice(-8).join("\n")}`);
	};
	const inbox = () =>
		index
			.folders(acc)
			.filter(({ role }) => role === "inbox")
			.map(({ id }) => id);
	const all = server.boxes.find(({ name }) => name === "INBOX")!.mails.length;
	await until(
		"the inbox",
		() => inbox().length === 1 && index.list(inbox(), 1_000).length > 0 && index.count(inbox()[0]!) >= all,
	);
	const sent = server.boxes.find(({ use }) => use === "\\Sent")!.mails.length;
	await until("the sent", () => index.folders(acc).some(({ id, role }) => role === "sent" && index.count(id) >= sent));
	return {
		...{ index, acc, box, until, inbox },
		asked: () => until("all asked", () => index.unsigned(inbox()[0]!, 10).length === 0),
		whys: () =>
			Object.fromEntries(
				(index as Index).cases(acc, inbox()).map(({ row, why }) => [row.subject.replace(/^Re: /, ""), why]),
			),
		stop: async () => {
			await box.stop();
			index.close();
		},
	};
}
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
const root = (raw: string) => /Message-ID: (<[^>]+>)/.exec(raw)![1]!;
/** Some thirty mails; `waits`: what is to be said of each conversation. */
function real(server: ImapServer): Record<string, string> {
	const sent = server.boxes.find(({ use }) => use === "\\Sent")!.name;
	const mine = (to: string, subject: string) => {
		const raw = mail(`Nadie <${ME}>`, subject, "Va", { To: to }, ago(24 * 20));
		server.arrive(raw, sent, ["\\Seen"]);
		return raw;
	};
	mine("Clara Gómez <clara@cliente.example>", "Presupuesto de marzo");
	mine("administracion@proveedor.example", "Datos de facturación");
	const asked = mine("contacto@instituto.example", "Consulta por el curso");
	const services: Record<string, string> = {};
	const add = (from: string, subject: string, why: string, head: Record<string, string> = {}, hours = 5) => {
		server.arrive(mail(from, subject, "Hola", { To: ME, ...head }, ago(hours)));
		services[subject] = why;
	};
	// With no honest header: many, and never answered.
	for (let n = 0; n < 9; n += 1)
		add("Facturación Acme <facturacion@acme.example>", `Tu factura ${n}`, "repeated", {}, 10 + n);
	for (let n = 0; n < 4; n += 1) add("Monitor <alertas@monitor.example>", `Alerta ${n}`, "repeated", {}, 30 + n);
	add("Notio <equipo@mail.notio.example>", "Novedades del producto", "platform", { "Feedback-ID": "1:abc:x" });
	add("Soporte Nube <soporte@nube.example>", "[#4821] Recibimos tu caso", "platform", {
		"X-Auto-Response-Suppress": "All",
	});
	add("Julia de Notio <julia@notio.example>", "¿Charlamos?", "platform", {
		"Return-Path": "<bounce-12=x@envios.example>",
	});
	// Who waits.
	add("Martín Suárez <martin.suarez@empresa.example>", "Quería conocer tu trabajo", "person");
	add("Pepe <pepe1980@gmail.com>", "Soy Pepe, del curso", "person");
	add("Clara Gómez <clara@cliente.example>", "Otra consulta", "written");
	add("Administración <administracion@proveedor.example>", "Falta un dato", "written");
	server.arrive(
		mail(
			"Instituto <cursos@instituto.example>",
			"Re: Consulta por el curso",
			"Sí",
			{ To: ME, References: root(asked) },
			ago(3),
		),
	);
	services["Consulta por el curso"] = "reply";
	// Somebody who insists, in the same conversation.
	const first = mail("Laura Vidal <laura.vidal@obra.example>", "¿Podés el martes?", "x", { To: ME }, ago(70));
	server.arrive(first);
	for (const hours of [50, 20])
		add("Laura Vidal <laura.vidal@obra.example>", "¿Podés el martes?", "person", { References: root(first) }, hours);
	// First contacts nobody can be sure of.
	add("Taller Paz <info@tallerpaz.example>", "¿Cuánto sale una página?", "doubt");
	add("Sitio <no-reply@formularios.example>", "Nuevo mensaje del sitio", "doubt", {
		"Reply-To": "eva@obra.example",
		"X-SES-Outgoing": "x",
	});
	add("Sitio <no-reply@formularios.example>", "Otro mensaje del sitio", "person", {
		"Reply-To": "eva.obra@gmail.com",
	});
	return services;
}

it("tells who waits, who may, and who doesn't", async () => {
	const server = await imapServer({ certs });
	const whys = real(server);
	const at = folder();
	const f = await follow(server, at);
	try {
		assert.deepEqual(f.whys(), whys);
		const { all, firsts } = f.index.waiting(f.acc, f.inbox());
		assert.deepEqual([all.size, firsts.size], [7, 2]);
		assert.equal(
			server.boxes.every(({ name, mails }) => name !== "INBOX" || mails.every(({ flags }) => !flags.has("\\Seen"))),
			true,
		);

		// Nobody ever waits of these; and they may again.
		f.index.tell(f.acc, "Administracion@Proveedor.example", "never");
		assert.equal(f.whys()["Falta un dato"], "quiet");
		server.arrive(mail("Administración <administracion@proveedor.example>", "Y otro", "x", { To: ME }));
		await f.until("another", () => f.whys()["Y otro"] === "quiet");
		f.index.tell(f.acc, "administracion@proveedor.example", "");
		assert.deepEqual([f.whys()["Falta un dato"], f.whys()["Y otro"]], ["written", "written"]);

		// Answered once, whoever it is counts from then on: also what was let go.
		const sent = server.boxes.find(({ use }) => use === "\\Sent")!.name;
		server.arrive(
			mail(`Nadie <${ME}>`, "Hola", "x", { To: "info@tallerpaz.example, facturacion@acme.example" }),
			sent,
			["\\Seen"],
		);
		f.index.setFolder(f.index.folders(f.acc).find(({ role }) => role === "sent")!.id, { synced: 0 });
		f.box.lookAtSent();
		await f.until("known", () => f.whys()["¿Cuánto sale una página?"] === "written");
		assert.equal(f.whys()["Tu factura 3"], "written");
		assert.equal(f.index.waiting(f.acc, f.inbox()).firsts.size, 1);
	} finally {
		await f.stop();
		await server.close();
	}
});

/** By the subject, why each needs attention; what doesn't isn't there. */
const needs = (f: Awaited<ReturnType<typeof follow>>) => {
	const { all, whys } = f.index.waiting(f.acc, f.inbox());
	return Object.fromEntries([...all].map(([thread, { subject }]) => [subject, whys.get(thread)]));
};
it("what matters needs attention until it is opened, here or anywhere", async () => {
	const server = await imapServer({ certs, gmail: true });
	server.arrive(mail("Ana <ana@x.example>", "De antes"), "INBOX", ["\\Seen"]);
	const at = folder();
	const f = await follow(server, at);
	const box = server.boxes.find(({ name }) => name === "INBOX")!;
	const put = (from: string, subject: string, head: Record<string, string> = {}, hours = 1) =>
		server.arrive(mail(from, subject, "Hola", { To: ME, ...head }, ago(hours)));
	const mark = (made: ReturnType<typeof put>) => {
		made.labels.add("\\Important");
		server.touch(made, "INBOX");
		return made;
	};
	try {
		const bulk = { "List-Unsubscribe": "<https://x.example>", "List-Id": "<x.example>" };
		const notice = { "Auto-Submitted": "auto-generated" };
		const bank = mark(put("Banco Ejemplo <avisos@banco.example>", "Vence tu tarjeta", { ...bulk, ...notice }));
		mark(put("Clínica <no-reply@clinica.example>", "Turno confirmado", notice));
		mark(put("Boletín <hola@boletin.example>", "Novedades", bulk));
		mark(put("Ana Ríos <ana.rios@x.example>", "En copia, marcada", { To: "otra@x.example", Cc: ME }));
		put("Bruno Sosa <bruno.sosa@x.example>", "En copia", { To: "otra@x.example", Cc: ME });
		put("Tienda <hola@tienda.example>", "Oferta", bulk);
		put("Banco Ejemplo <no-reply@otrobanco.example>", "Resumen", notice);
		const person = put("Eva Luna <eva.luna@x.example>", "Una consulta");
		const WANTED = {
			"Vence tu tarjeta": "gmail",
			"Turno confirmado": "gmail",
			Novedades: "gmail",
			"En copia, marcada": "gmail",
			"Una consulta": "person",
		};
		await f.until("the five", () => Object.keys(needs(f)).length === 5);
		assert.deepEqual(needs(f), WANTED);

		// Read in another program: it goes; marked as not read there, it comes back.
		const flag = async (made: typeof bank, seen: boolean) => {
			made.flags[seen ? "add" : "delete"]("\\Seen");
			server.touch(made, "INBOX");
			f.index.setFolder(f.inbox()[0]!, { modseq: "" });
			f.box.want(f.inbox()[0]!);
			await f.until(`${seen}`, () => "Vence tu tarjeta" in needs(f) === !seen);
		};
		await flag(bank, true);
		await flag(bank, false);
		// Read here, before the server is told. Marked again: back, also what was put aside.
		const row = (subject: string) => f.index.list(f.inbox(), 50).find((each) => each.subject === subject)!;
		const eva = row("Una consulta");
		f.index.do([eva], "seen", "", 0);
		assert.equal("Una consulta" in needs(f), false);
		f.index.do([row("Una consulta")], "unseen", "", 0);
		assert.equal(needs(f)["Una consulta"], "person");
		f.index.calm(f.acc, eva.thread, eva.at);
		assert.equal("Una consulta" in needs(f), false);
		f.index.do([row("Una consulta")], "unseen", "", 0);
		assert.equal(needs(f)["Una consulta"], "person");
		// Something else in the conversation is looked at by itself.
		f.index.do([eva], "seen", "", 0);
		put("Eva Luna <eva.luna@x.example>", "Re: Una consulta", { References: root(person.raw) }, 0.1);
		await f.until("again", () => needs(f)["Re: Una consulta"] === "person");

		// What the person said wins over the rest; and it is taken back.
		f.index.tell(f.acc, "avisos@banco.example", "never");
		f.index.tell(f.acc, "hola@tienda.example", "always");
		assert.equal("Vence tu tarjeta" in needs(f), false);
		assert.equal(needs(f).Oferta, "always");
		f.index.tell(f.acc, "avisos@banco.example", "");
		f.index.tell(f.acc, "hola@tienda.example", "never");
		assert.deepEqual([needs(f)["Vence tu tarjeta"], needs(f).Oferta], ["gmail", undefined]);
		assert.equal(f.index.said(f.acc, "hola@tienda.example"), "never");
		assert.equal(box.mails.length, 10);
	} finally {
		await f.stop();
		await server.close();
	}
});

it("of what was there before, only the last seven days; each then lasts thirty", async () => {
	const server = await imapServer({ certs });
	for (const days of [1, 6, 8, 20, 40])
		server.arrive(mail(`Eva Luna <eva.luna@x${days}.example>`, `De ${days}`, "x", { To: ME }, ago(24 * days)));
	const at = folder();
	const f = await follow(server, at);
	try {
		await f.asked();
		assert.deepEqual(Object.keys(needs(f)).sort(), ["De 1", "De 6"]);
		// Older, but the person marked it.
		const old = f.index.list(f.inbox(), 50).find(({ subject }) => subject === "De 20")!;
		f.index.do([old], "seen", "", 0);
		f.index.do([f.index.row(old.id)!], "unseen", "", 0);
		assert.deepEqual(Object.keys(needs(f)).sort(), ["De 1", "De 20", "De 6"]);
	} finally {
		await f.stop();
	}
	// Followed for a while: what came then is still there, up to thirty days.
	const db = new DatabaseSync(join(at, "index.db"));
	db.exec(`update heed set at = ${Date.now() - 60 * 86_400_000}`);
	db.close();
	const later = await follow(server, at);
	try {
		assert.deepEqual(Object.keys(needs(later)).sort(), ["De 1", "De 20", "De 6", "De 8"]);
	} finally {
		await later.stop();
		await server.close();
	}
});

it("knows whom the person wrote to from another of their accounts", () => {
	const index = new Index(folder());
	const [a, b] = ["a", "b"].map((each) => index.account(each)) as [number, number];
	for (const acc of [a, b]) {
		index.own(acc, [ME]);
		index.setFolders(acc, [
			{ path: "INBOX", name: "INBOX", role: "inbox" },
			{ path: "Sent", name: "Sent", role: "sent" },
		]);
	}
	const of = (acc: number, role: string) => index.folders(acc).find((each) => each.role === role)!.id;
	const seen = (from: string, to: string, n: number) => ({
		...{ uid: n, msgid: `<${n}@x>`, gid: "", thread: `<${n}@x>`, at: Date.now() - 1_000, labels: [], heard: [] },
		...{ flags: { seen: false, flagged: false, deleted: false }, from: { name: "", address: from }, subject: "x" },
		...{
			to: [{ name: "", address: to }],
			cc: [],
			shape: { parts: [] },
			signs: { sort: "plain", reply: "", traces: 0 } as const,
		},
	});
	index.add(a, of(a, "inbox"), [seen("ventas@x.example", ME, 1)], true);
	assert.deepEqual(
		[index.waiting(a, [of(a, "inbox")], [a, b]).all.size, index.waiting(a, [of(a, "inbox")], [a, b]).firsts.size],
		[0, 1],
	);
	index.add(b, of(b, "sent"), [seen(ME, "Ventas+algo@x.example", 2)], true);
	assert.equal(index.waiting(a, [of(a, "inbox")], [a, b]).all.size, 1);
	assert.equal(index.waiting(a, [of(a, "inbox")], [a]).all.size, 0);
	index.close();
});

/** All that was there before this version. */
function contents(at: string) {
	const db = new DatabaseSync(join(at, "index.db"), { readOnly: true });
	try {
		return Object.fromEntries(
			["acc", "msg", "act", "body", "file", "sign", "calm", "since", "trace", "quiet"].map((table) => [
				table,
				db.prepare(`select * from ${table}`).all(),
			]),
		);
	} finally {
		db.close();
	}
}

it("opens a copy of 0.5.1 as it is, and goes back to it, to 0.5.0 and to 0.4.1", async () => {
	const kinds = async (version?: string): Promise<Kinds> => {
		const { work, folder: plugin } = oldPlugin(version);
		made.push(work);
		return {
			...(await fromOld<{ Index: typeof Index }>(plugin, "index-db.ts")),
			...(await fromOld<{ Mailbox: typeof Mailbox }>(plugin, "mailbox.ts")),
		};
	};
	const [last, before, older] = [await kinds(LAST), await kinds(BEFORE), await kinds()];
	const server = await imapServer({ certs });
	const whys = real(server);
	const at = folder();
	try {
		const first = await follow(server, at, last);
		await first.asked();
		(first.index as unknown as { quiet: (...all: unknown[]) => void }).quiet(
			first.acc,
			"info@tallerpaz.example",
			true,
		);
		await first.stop();
		const had = contents(at);
		const script = fileURLToPath(new URL("open-copy.ts", import.meta.url));
		for (const step of ["begun", "made", "done"]) {
			const twin = folder();
			cpSync(at, twin, { recursive: true });
			assert.equal(spawnSync(process.execPath, [...process.execArgv, script, twin, step]).signal, "SIGKILL");
			for (const { Index: Copy } of [last, before, older, { Index }]) {
				new Copy(twin).close();
				assert.deepEqual(contents(twin), had, step);
			}
		}

		// All that is needed was asked: it counts at once, and what the person had said is kept.
		const opened = new Index(at);
		const [inbox] = opened.folders(1).filter(({ role }) => role === "inbox");
		const { all, firsts } = opened.waiting(1, [inbox!.id]);
		assert.deepEqual([all.size, firsts.size, opened.said(1, "info@tallerpaz.example")], [7, 1, "never"]);
		opened.tell(1, "info@tallerpaz.example", "");
		opened.close();

		// The script says the same with what there is, in a copy of its own, and names nobody.
		const medir = (path: string) =>
			spawnSync(
				process.execPath,
				[...process.execArgv, fileURLToPath(new URL("../scripts/medir.ts", import.meta.url)), path],
				{ encoding: "utf8" },
			);
		const database = join(at, "index.db");
		const bytes = readFileSync(database);
		const guessed = medir(database);
		assert.equal(guessed.status, 0, guessed.stderr);
		assert.match(guessed.stdout, /NECESITAN ATENCIÓN +7 +7 +7\n/);
		assert.match(guessed.stdout, /le escribió antes +2 +2 +2\n/);
		assert.match(guessed.stdout, /PRIMER CONTACTO +2 +2 +2\n/);
		assert.doesNotMatch(guessed.stdout, /Estimado/);
		assert.doesNotMatch(guessed.stdout, /@|example|Acme|factura \d|Clara/i);
		assert.deepEqual(readFileSync(database), bytes);

		const from = server.log.length;
		const now = await follow(server, at);
		await now.asked();
		assert.deepEqual(now.whys(), whys);
		assert.equal(
			server.log.slice(from).filter((each) => /BODYSTRUCTURE/.test(each)).length,
			0,
			"no mail is brought again",
		);
		assert.ok(
			server.log
				.slice(from)
				.filter((each) => /FEEDBACK-ID/i.test(each))
				.every((each) => /PEEK/.test(each)),
		);
		now.index.tell(now.acc, "facturacion@acme.example", "never");
		now.index.tell(now.acc, "alertas@monitor.example", "always");
		await now.stop();
		assert.deepEqual([contents(at).sign, contents(at).trace], [had.sign, had.trace]);
		assert.match(
			medir(database).stdout,
			/siempre de este remitente +4 +4 +4\n[\s\S]*nunca de este remitente +9 +9 +9\n/,
		);

		for (const [name, old] of [
			["0.5.1", last],
			["0.5.0", before],
			["0.4.1", older],
		] as const) {
			const back = await follow(server, at, old);
			server.arrive(
				mail(`Eva Luna <eva.luna@obra${name.replaceAll(".", "")}.example>`, `Con ${name}`, "x", { To: ME }),
			);
			await back.until("it", () =>
				back.index.list(back.inbox(), 1_000).some(({ subject }) => subject === `Con ${name}`),
			);
			await back.stop();
		}
		const again = await follow(server, at);
		await again.asked();
		assert.equal(again.whys()["Con 0.5.1"], "person");
		assert.deepEqual([again.whys()["Con 0.5.0"], again.whys()["Con 0.4.1"]], ["person", "person"]);
		assert.deepEqual(
			[again.whys()["Tu factura 1"], again.whys()["Alerta 1"]],
			["quiet", "always"],
			"it is still there",
		);
		await again.stop();
	} finally {
		await server.close();
	}
});

it("gives the Inbox what isn't read since then: whom it is from, what was said of them, and if there is older", async () => {
	const server = await imapServer({ certs });
	const old = mail("Clara Gómez <clara@cliente.example>", "Plano", "Uno", { To: ME }, ago(24 * 10));
	server.arrive(old);
	const at = folder();
	const p = await follow(server, at);
	await p.asked();
	const from = Date.now() - 3_600_000;
	const fresh = () => p.index.fresh(p.acc, p.inbox(), from);
	assert.deepEqual(fresh(), []);
	const add = (raw: string, flags?: string[]) => server.arrive(raw, "INBOX", flags);
	const quoted = "Dos\n\nEl lun, 3 ene 2027, Nadie escribió:\n> algo muy mío";
	add(mail("Clara Gómez <clara@cliente.example>", "Re: Plano", quoted, { To: ME, References: root(old) }, ago(0.4)));
	add(mail("Banco <avisos@banco.example>", "Aviso", "Tres", { To: ME, "Auto-Submitted": "auto-generated" }, ago(0.3)));
	add(mail(`Nadie <${ME}>`, "Nota mía", "Cuatro", { To: ME }, ago(0.2)));
	add(mail("Vera <vera@casa.example>", "Ya leído", "Cinco", { To: ME }, ago(0.1)), ["\\Seen"]);
	p.index.tell(p.acc, "avisos@banco.example", "always");
	await p.until("both", () => fresh().length === 2);
	const [notice, answer] = fresh();
	assert.deepEqual(
		[notice!, answer!].map(({ who, said, older }) => [who, said, older]),
		[
			["avisos@banco.example", "always", false],
			["clara@cliente.example", "", true],
		],
	);
	assert.deepEqual(p.index.ownOf(notice!.id), { text: "Tres", sure: true, near: "", proved: false });
	const { text, sure, near } = p.index.ownOf(answer!.id);
	assert.deepEqual([text, sure], ["Dos", true]);
	assert.match(near, /algo muy mío/);
	assert.equal(p.index.fresh(p.acc, p.inbox(), 0, answer!.msgid)[0]!.id, answer!.id);
	// One whose words aren't here yet is told of too: nothing is said of its conversation without it.
	const since = Date.now() - 24 * 11 * 3_600_000;
	const mine = () => p.index.fresh(p.acc, p.inbox(), since).filter(({ who }) => who === "clara@cliente.example");
	assert.deepEqual([mine().length, mine()[0]!.older], [2, false]);
	const beside = new DatabaseSync(join(at, "index.db"));
	beside.prepare("delete from own where msg = ?").run(mine()[1]!.id);
	beside.close();
	assert.deepEqual([mine().length, mine()[0]!.older], [1, true]);
	p.index.calm(p.acc, answer!.thread, Date.now());
	assert.deepEqual([fresh().length, p.index.fresh(p.acc, p.inbox(), 0, answer!.msgid)], [1, []], "put aside");
	await p.stop();
	await server.close();
});

it("knows who has written for long, or whom the person wrote to: one old mail isn't enough", async () => {
	const server = await imapServer({ certs });
	const from = (who: string, days: number) =>
		server.arrive(mail(`X <${who}>`, "Hola", "Hola", { To: ME }, ago(24 * days)));
	from("una@vez.example", 20);
	for (const days of [30, 20, 9]) from("banco@siempre.example", days);
	for (const days of [10, 9, 8]) from("junta@apurada.example", days);
	for (const hours of [1, 2, 3]) from("nueva@hoy.example", hours / 24);
	const sent = server.boxes.find(({ use }) => use === "\\Sent")!.name;
	server.arrive(mail(`Nadie <${ME}>`, "Va", "Va", { To: "Clara <clara@cliente.example>" }, ago(5)), sent, ["\\Seen"]);
	const p = await follow(server, folder());
	const week = Date.now() - 7 * 86_400_000;
	assert.deepEqual(
		["una@vez", "banco@siempre", "junta@apurada", "nueva@hoy", "clara@cliente"].map((who) =>
			p.index.known(p.acc, `${who}.example`, week),
		),
		[false, true, false, false, true],
	);
	await p.stop();
	await server.close();
});

const ownWords = (text: string, { html = false, answers = true } = {}) =>
	ownOf(Buffer.from(text), "8bit", "utf-8", html, answers);
const PRIVATE = "Me dieron el diagnóstico";
for (const [name, text, html] of [
	[
		"Gmail",
		`<div>Dale, perfecto</div><div class="gmail_quote"><div>El lun, 3 ene, Rama escribió:</div><blockquote>${PRIVATE}</blockquote></div>`,
		true,
	],
	[
		"Gmail, with no quotes in its marks",
		`<div>Dale, perfecto</div><div class=gmail_quote>El lun Rama escribió:<blockquote>${PRIVATE}</blockquote></div>`,
		true,
	],
	[
		"Apple",
		`<div>Dale, perfecto</div><br><blockquote type="cite"><div>On 3 Jan 2027, at 10:00, Rama wrote:</div>${PRIVATE}</blockquote>`,
		true,
	],
	[
		"Outlook",
		`<p>Dale, perfecto</p><hr><div id="divRplyFwdMsg"><b>De:</b> Rama<br><b>Enviado:</b> lunes<br></div><div>${PRIVATE}</div>`,
		true,
	],
	[
		"Outlook, with no marks",
		`<p>Dale, perfecto</p><p><b>From:</b> Rama</p><p><b>Sent:</b> Monday</p><p>${PRIVATE}</p>`,
		true,
	],
	["plain", `Dale, perfecto\n\nEl lun, 3 ene 2027 a las 10:00, Rama (<r@x.example>)\nescribió:\n\n${PRIVATE}`, false],
	["plain, with marks", `Dale, perfecto\n> ${PRIVATE}`, false],
	["sent on", `Dale, perfecto\n\n-----Mensaje original-----\n${PRIVATE}`, false],
	["a name and a colon", `Dale, perfecto\n2027-01-03 10:00 GMT-3 Rama <r@x.example>:\n${PRIVATE}`, false],
	["signed", `Dale, perfecto\n\nSaludos,\nJuan Paz\nGerente de ${PRIVATE}\n> ayer`, false],
	["signed in the same line", `Dale, perfecto\n\nSaludos, Juan Paz\nGerente de ${PRIVATE}\n> ayer`, false],
	["signed with only a name", `Dale, perfecto\n\nJuan Paz\nGerente de Obras\n+54 11 5555-0101\n> ayer`, false],
	[
		"signed in HTML with no marks",
		`<div>Dale, perfecto</div><div>Juan Paz</div><div>Gerente de Obras</div><div>www.obras.example</div><blockquote>${PRIVATE}</blockquote>`,
		true,
	],
	["signed with a line", `Dale, perfecto\n-- \n${PRIVATE}\n> ayer`, false],
] as const)
	it(`of an answer, only what its sender wrote now: ${name}`, () => {
		const { text: own, sure } = ownWords(text, { html });
		assert.deepEqual([own, sure], ["Dale, perfecto", true]);
	});
it("what only looks like a signature stays", () => {
	for (const text of [
		"Hola Juan\nNecesito el plano",
		"Hola,\nMandame el plano\nMañana paso",
		"Thanks for the file\nIt works",
	])
		assert.equal(ownWords(text, { answers: false }).text, text.replaceAll("\n", " "));
});
it("of an answer where nobody can tell where the quote begins, it isn't sure", () => {
	assert.equal(ownWords(`Dale, perfecto. ${PRIVATE}`).sure, false);
	assert.equal(ownWords(`<p>Dale</p><p>${PRIVATE}</p>`, { html: true }).sure, false);
	// Of what answers nothing, all is its sender's.
	assert.deepEqual(ownWords("Hola, ¿cómo va?", { answers: false }), { text: "Hola, ¿cómo va?", sure: true, near: "" });
});

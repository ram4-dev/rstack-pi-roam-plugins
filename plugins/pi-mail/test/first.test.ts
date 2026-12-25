// An inbox as real ones are: services that say it in no header, and among them who does wait. Everybody is invented. And
// a copy made by 0.5.0, opened by this version, and by that one and 0.4.1 again.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Index, probe } from "../index-db.ts";
import { Mailbox } from "../mailbox.ts";
import { setWorld } from "../network.ts";
import { certificates, type ImapServer, imapServer, mail } from "./imap-server.ts";
import { BEFORE, fromOld, oldPlugin } from "./old.ts";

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
		f.index.quiet(f.acc, "Administracion@Proveedor.example", true);
		assert.equal(f.whys()["Falta un dato"], "quiet");
		server.arrive(mail("Administración <administracion@proveedor.example>", "Y otro", "x", { To: ME }));
		await f.until("another", () => f.whys()["Y otro"] === "quiet");
		f.index.quiet(f.acc, "administracion@proveedor.example", false);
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
			["acc", "msg", "act", "body", "file", "sign", "calm", "since"].map((table) => [
				table,
				db.prepare(`select * from ${table}`).all(),
			]),
		);
	} finally {
		db.close();
	}
}

it("opens a copy of 0.5.0, asks for what is missing, and goes back to it and to 0.4.1", async () => {
	const kinds = async (version?: string): Promise<Kinds> => {
		const { work, folder: plugin } = oldPlugin(version);
		made.push(work);
		return {
			...(await fromOld<{ Index: typeof Index }>(plugin, "index-db.ts")),
			...(await fromOld<{ Mailbox: typeof Mailbox }>(plugin, "mailbox.ts")),
		};
	};
	const [before, older] = [await kinds(BEFORE), await kinds()];
	const server = await imapServer({ certs });
	const whys = real(server);
	const at = folder();
	try {
		const first = await follow(server, at, before);
		await first.asked();
		await first.stop();
		const had = contents(at);
		const script = fileURLToPath(new URL("open-copy.ts", import.meta.url));
		for (const step of ["begun", "made", "done"]) {
			const twin = folder();
			cpSync(at, twin, { recursive: true });
			assert.equal(spawnSync(process.execPath, [...process.execArgv, script, twin, step]).signal, "SIGKILL");
			for (const { Index: Copy } of [before, older, { Index }]) {
				new Copy(twin).close();
				assert.deepEqual(contents(twin), had, step);
			}
		}

		// Until it is asked, only what needs no header counts.
		const opened = new Index(at);
		const [inbox] = opened.folders(1).filter(({ role }) => role === "inbox");
		const { all, firsts } = opened.waiting(1, [inbox!.id]);
		assert.deepEqual([all.size, firsts.size], [3, 0], "written before, and in a thread of theirs");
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
		assert.match(guessed.stdout, /escrito antes +2 +2/);
		assert.match(guessed.stdout, /Estimado: a \d+ mails/);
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
		now.index.quiet(now.acc, "facturacion@acme.example", true);
		await now.stop();
		assert.deepEqual(contents(at).sign, had.sign);
		const known = medir(database);
		assert.match(known.stdout, /CUENTAN EN ROJO +7 +7/);
		assert.match(known.stdout, /DUDA: primer contacto +2 +2/);
		assert.match(known.stdout, /sacado por la persona +9 +1/);
		assert.doesNotMatch(known.stdout, /Estimado/);

		for (const [name, old] of [
			["0.5.0", before],
			["0.4.1", older],
		] as const) {
			const back = await follow(server, at, old);
			server.arrive(mail("Eva Luna <eva.luna@obra.example>", `Con ${name}`, "x", { To: ME }));
			await back.until("it", () =>
				back.index.list(back.inbox(), 1_000).some(({ subject }) => subject === `Con ${name}`),
			);
			await back.stop();
		}
		const again = await follow(server, at);
		await again.asked();
		assert.deepEqual([again.whys()["Con 0.5.0"], again.whys()["Con 0.4.1"]], ["person", "person"]);
		assert.equal(again.whys()["Tu factura 1"], "quiet", "what the person said is still there");
		await again.stop();
	} finally {
		await server.close();
	}
});

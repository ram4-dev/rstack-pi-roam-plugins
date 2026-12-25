// Which conversations need the person's attention, over a mail server on this machine; and a copy made by 0.4.1, opened by this
// version and by that one again: nothing is brought twice. Needs this repository's history.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Index, probe } from "../index-db.ts";
import { Mailbox } from "../mailbox.ts";
import { setWorld } from "../network.ts";
import { certificates, type ImapServer, imapServer, mail } from "./imap-server.ts";
import { fromOld, oldPlugin } from "./old.ts";

const certs = certificates("imap.prueba.example");
const ME = "nadie.de.prueba@prueba.example";
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const made: string[] = [];
after(() => {
	setWorld(undefined);
	for (const each of made) rmSync(each, { recursive: true, force: true });
});
const folder = () => {
	const at = mkdtempSync(join(tmpdir(), "mail-waits-"));
	made.push(at);
	return at;
};
type Kinds = { Index: typeof Index; Mailbox: typeof Mailbox };
/** One account of `server`, followed by the code of either version, over the copy at `at`. */
async function follow(server: ImapServer, at: string, { Index: Copy, Mailbox: Box }: Kinds = { Index, Mailbox }) {
	const world = { ca: certs.ca, route: { "imap.prueba.example:993": { address: "127.0.0.1", port: server.port } } };
	setWorld(world);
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
		assert.fail(`never: ${what}; ${JSON.stringify(box.status)} ${server.log.slice(-8).join("\n")}`);
	};
	const inbox = () =>
		index
			.folders(acc)
			.filter(({ role }) => role === "inbox")
			.map(({ id }) => id);
	await until("at rest", () => box.status.state === "on" && box.status.synced > 0 && !box.status.filling);
	await until("whole", () =>
		index.folders(acc).every(({ role, low, more }) => role !== "inbox" || low === 0 || more === 0),
	);
	return {
		...{ index, acc, box, until, inbox },
		waits: () => [...(index as Index).waiting(acc, inbox()).all.values()].map(({ subject }) => subject).sort(),
		signed: () => until("all asked", () => (index as Index).unsigned(inbox()[0]!, 10).length === 0),
		stop: async () => {
			await box.stop();
			index.close();
		},
	};
}
const root = (raw: string) => /Message-ID: (<[^>]+>)/.exec(raw)![1]!;
const answer = (from: string, to: string, raw: string, when: Date, more: Record<string, string> = {}) =>
	mail(from, `Re: ${/Subject: (.*)/.exec(raw)![1]!.trim()}`, "Va", { To: to, References: root(raw), ...more }, when);

for (const gmail of [false, true])
	it(`waits what a person wrote last, to the person (${gmail ? "Gmail" : "iCloud"})`, async () => {
		const server = await imapServer({ certs, gmail });
		const at = folder();
		const f = await follow(server, at);
		try {
			const question = mail("Ana <ana@x.example>", "Pregunta", "¿Sí?", {}, ago(3));
			server.arrive(question);
			server.arrive(
				mail("Tienda <hola@tienda.example>", "Oferta", "x", { "List-Unsubscribe": "<https://t.example>" }),
			);
			server.arrive(mail("Banco <no-reply@banco.example>", "Resumen"));
			server.arrive(mail("Bruno <b@x.example>", "Copia", "x", { To: "otra@x.example", Cc: ME }));
			server.arrive(mail("Grupo <g@x.example>", "Lista", "x", { "List-Id": "<g.x.example>" }));
			await f.until("all of them", () => f.index.list(f.inbox(), 10).length === 5);
			assert.deepEqual(f.waits(), ["Pregunta"]);
			assert.equal(
				server.boxes.every(({ mails }) => mails.every(({ flags }) => !flags.has("\\Seen"))),
				true,
			);

			// Answered from another program: it is among the sent.
			const sent = server.boxes.find(({ use }) => use === "\\Sent")!.name;
			const mine = answer(`Nadie <${ME}>`, "ana@x.example", question, ago(2));
			if (gmail) server.arrive(mine, "INBOX", ["\\Seen"]).labels.delete("\\Inbox");
			server.arrive(mine, sent, ["\\Seen"]);
			f.index.setFolder(f.index.folders(f.acc).find(({ role }) => role === "sent")!.id, { synced: 0 });
			f.box.lookAtSent();
			await f.until("answered", () => f.waits().length === 0);
			// And she writes again; put aside, until something else comes.
			const again = answer("Ana <ana@x.example>", ME, question, ago(1));
			server.arrive(again);
			await f.until("again", () => f.waits().length === 1);
			const [thread, row] = [...f.index.waiting(f.acc, f.inbox()).all][0]!;
			f.index.calm(f.acc, thread, row.at);
			assert.deepEqual(f.waits(), []);
			f.index.calm(f.acc, thread, 0);
			assert.equal(f.waits().length, 1);
			f.index.calm(f.acc, thread, row.at);
			server.arrive(answer("Ana <ana@x.example>", ME, question, ago(0.5)));
			await f.until("something else", () => f.waits().length === 1);
			// A notice after it takes nothing away.
			server.arrive(answer("Robot <no-reply@x.example>", ME, question, ago(0.2)));
			await f.until("the notice", () => f.index.about(f.acc, thread).count === 5);
			assert.equal(f.waits().length, 1);
		} finally {
			await f.stop();
			await server.close();
		}
	});

it("a list waits only where the person wrote", async () => {
	const server = await imapServer({ certs });
	const f = await follow(server, folder());
	try {
		const list = { "List-Id": "<grupo.x.example>", "List-Unsubscribe": "<https://x.example>" };
		const mine = mail(`Nadie <${ME}>`, "Mi duda", "¿?", { To: "grupo@x.example" }, ago(5));
		server.arrive(mine, server.boxes.find(({ use }) => use === "\\Sent")!.name, ["\\Seen"]);
		await f.until("waiting for news", () => server.log.at(-1) === "IDLE");
		f.index.setFolder(f.index.folders(f.acc).find(({ role }) => role === "sent")!.id, { synced: 0 });
		f.box.lookAtSent();
		server.arrive(answer("Ana <ana@x.example>", "grupo@x.example", mine, ago(1), list));
		server.arrive(mail("Bruno <b@x.example>", "Otro tema", "x", { To: "grupo@x.example", ...list }, ago(1)));
		await f.until("both", () => f.index.list(f.inbox(), 10).length === 2);
		await f.until("the one that answers", () => f.waits().length === 1);
		assert.deepEqual(f.waits(), ["Re: Mi duda"]);
	} finally {
		await f.stop();
		await server.close();
	}
});

/** What 0.4.1 has in its tables, whole. */
function contents(at: string) {
	const db = new DatabaseSync(join(at, "index.db"), { readOnly: true });
	try {
		return Object.fromEntries(
			["acc", "folder", "msg", "act", "body", "file"].map((table) => [
				table,
				db
					.prepare(`select * from ${table}`)
					.all()
					.map((row) => ({ ...row, synced: 0, modseq: "" })),
			]),
		);
	} finally {
		db.close();
	}
}
/** The numbers of the mails asked for whole: what an update must not do again. */
const brought = (server: ImapServer, from: number) =>
	server.log
		.slice(from)
		.filter((each) => /ENVELOPE/i.test(each) && /BODYSTRUCTURE/i.test(each))
		.map((each) => /FETCH (\S+)/.exec(each)![1]!);

it("opens a copy of 0.4.1 as it is, asks for what is missing little by little, and goes back", async () => {
	const { work, folder: plugin } = oldPlugin();
	made.push(work);
	const old: Kinds = {
		...(await fromOld<{ Index: typeof Index }>(plugin, "index-db.ts")),
		...(await fromOld<{ Mailbox: typeof Mailbox }>(plugin, "mailbox.ts")),
	};
	const server = await imapServer({ certs });
	const at = folder();
	try {
		for (let n = 0; n < 450; n += 1)
			server.arrive(
				mail(
					n % 3 === 0 ? "Tienda <hola@tienda.example>" : `Persona <persona${n}@x.example>`,
					`Asunto ${n}`,
					"Hola",
					n % 3 === 0 ? { "List-Unsubscribe": "<https://t.example>" } : {},
					ago(n < 50 ? 24 * 60 : 450 - n),
				),
				"INBOX",
				n % 10 === 1 ? [] : ["\\Seen"],
			);
		const before = await follow(server, at, old);
		const [some] = before.index.list(before.inbox(), 1);
		before.index.setBody(some!.id, "<p>Hola</p>", "", "{}");
		await before.stop();
		const had = contents(at);
		assert.equal(had.msg!.length, 450);

		// Killed at each step, either version opens it, with all it had.
		for (const step of ["begun", "made", "done"]) {
			const twin = folder();
			cpSync(at, twin, { recursive: true });
			const script = fileURLToPath(new URL("open-copy.ts", import.meta.url));
			assert.equal(spawnSync(process.execPath, [...process.execArgv, script, twin, step]).signal, "SIGKILL");
			assert.deepEqual(contents(twin), had, step);
			new old.Index(twin).close();
			assert.deepEqual(contents(twin), had, `0.4.1 after ${step}`);
			const index = new Index(twin);
			assert.equal(index.whole, true);
			index.close();
			assert.deepEqual(contents(twin), had, `0.5.0 after ${step}`);
		}
		// With no room: in memory, and nothing lost.
		const full = folder();
		cpSync(at, full, { recursive: true });
		probe.step = (step, db) => {
			if (step === "begun") db.exec("pragma max_page_count = 1");
		};
		const index = new Index(full);
		probe.step = undefined;
		assert.equal(index.whole, false);
		assert.equal(index.waiting(1, [1]).all.size, 0);
		index.close();
		assert.deepEqual(contents(full), had, "no room");

		// Nothing is counted before it is known who they are; then only what wasn't read, of the last days.
		const from = server.log.length;
		const opened = new Index(at);
		assert.deepEqual(
			[
				...opened.waiting(
					1,
					opened.folders(1).map(({ id }) => id),
				).all,
			],
			[],
		);
		opened.close();
		const now = await follow(server, at);
		await now.signed();
		const unread = Array.from({ length: 450 }, (_, n) => n).filter(
			// Of the last seven days: one came each hour.
			(n) => 450 - n < 168 && n % 10 === 1 && n % 3 !== 0,
		);
		assert.deepEqual(now.waits(), unread.map((n) => `Asunto ${n}`).sort());
		assert.deepEqual(brought(server, from), [], "no mail is brought again");
		const asked = server.log.slice(from).filter((each) => /LIST-UNSUBSCRIBE/i.test(each));
		assert.equal(asked.length, 2, "four hundred of the last month, two hundred at a time");
		assert.ok(
			asked.every((each) => /PEEK/i.test(each)),
			"only looked at",
		);
		server.arrive(mail("Ana <ana@x.example>", "Después"));
		await now.until("the new one", () => now.waits().includes("Después"));
		await now.stop();
		assert.equal(contents(at).msg!.length, 451);

		// Back: 0.4.1 goes on from there, brings what is new, and this one asks only for that.
		const back = server.log.length;
		const older = await follow(server, at, old);
		assert.equal(older.index.list(older.inbox(), 1_000).length, 451);
		assert.equal(older.index.body(some!.id)?.html, "<p>Hola</p>");
		server.arrive(mail("Eva <eva@x.example>", "Con la anterior"));
		await older.until("it", () => older.index.list(older.inbox(), 1_000).length === 452);
		await older.stop();
		const again = await follow(server, at);
		await again.signed();
		assert.ok(again.waits().includes("Con la anterior") && again.waits().includes("Después"));
		assert.equal(again.waits().length, unread.length + 2);
		await again.stop();
		// Cut off as it was written, the last one may be asked for again; never one from before.
		assert.ok(
			brought(server, back).every((uids) => ["451", "452"].includes(uids)),
			String(brought(server, back)),
		);
	} finally {
		probe.step = undefined;
		await server.close();
	}
});

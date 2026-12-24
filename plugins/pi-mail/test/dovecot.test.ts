// The same against a real server, Dovecot, behind a TLS door of ours that can also slam. DOVECOT: its plain IMAP port on
// this machine, any user with the password «secreto»; DOVECOT_MAIL: its maildirs, one a user.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { createServer, type TLSSocket } from "node:tls";
import { Index, type Row, type Shape } from "../index-db.ts";
import { Mailbox } from "../mailbox.ts";
import { setWorld } from "../network.ts";
import { certificates, mail } from "./imap-server.ts";

const { DOVECOT, DOVECOT_MAIL = "" } = process.env;
const skip = DOVECOT === undefined ? "no DOVECOT" : false;

async function door(certs: { key: string; cert: string }) {
	const open = new Set<TLSSocket>();
	const state = { cut: undefined as { on: RegExp; when: "before" | "after" } | undefined };
	const server = createServer(certs, (socket) => {
		open.add(socket);
		const inside = connect(Number(DOVECOT), "127.0.0.1");
		let muted = false;
		inside.on("data", (data) => {
			if (!muted) socket.write(data);
		});
		socket.on("data", (data: Buffer) => {
			const { cut } = state;
			if (cut?.on.test(data.toString("latin1")) === true) {
				state.cut = undefined;
				if (cut.when === "before") return socket.destroy();
				muted = true;
				setTimeout(() => socket.destroy(), 200);
			}
			inside.write(data);
		});
		for (const [one, other] of [
			[socket, inside],
			[inside, socket],
		] as const) {
			one.on("error", () => undefined);
			one.on("close", () => other.destroy());
		}
		socket.on("close", () => open.delete(socket));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		state,
		port: (server.address() as { port: number }).port,
		close: () => {
			for (const socket of open) socket.destroy();
			server.close();
		},
	};
}

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const WHOLE = [
	...[
		'From: "=?utf-8?Q?Ana_R=C3=ADos?=" <ana@x.example>',
		"To: nadie.de.prueba@x.example",
		"Subject: =?utf-8?B?UmV1bmnDs24=?=",
	],
	...["Message-ID: <whole@x.example>", "Date: Mon, 01 Dec 2025 10:00:00 +0000", "MIME-Version: 1.0"],
	...['Content-Type: multipart/mixed; boundary="m"', "", "--m"],
	...['Content-Type: multipart/related; boundary="r"', "", "--r", 'Content-Type: multipart/alternative; boundary="a"'],
	...["", "--a", "Content-Type: text/plain; charset=iso-8859-1", "Content-Transfer-Encoding: quoted-printable", ""],
	...["Ma=F1ana a las 11", "--a", "Content-Type: text/html; charset=utf-8", "", '<p>Mañana</p><img src="cid:foto">'],
	...["--a--", "--r", "Content-Type: image/png", "Content-ID: <foto>", "Content-Transfer-Encoding: base64", "", PNG],
	...["--r--", "--m", 'Content-Type: application/pdf; name="x"', "Content-Transfer-Encoding: base64"],
	...[
		'Content-Disposition: attachment; filename="../../etc/pass wd.pdf"',
		"",
		Buffer.from("un pdf").toString("base64"),
	],
	...["--m--", ""],
].join("\r\n");

async function start(mails: readonly string[]) {
	const user = `u${Math.random().toString(36).slice(2, 10)}`;
	const maildir = join(DOVECOT_MAIL, user);
	for (const part of ["new", "cur", "tmp"]) mkdirSync(join(maildir, part), { recursive: true });
	let made = 0;
	const deliver = (raw: string) => writeFileSync(join(maildir, "new", `${1_700_000_000 + ++made}.M${made}.x`), raw);
	for (const each of mails) deliver(each);
	const certs = certificates("imap.prueba.example");
	const way = await door(certs);
	setWorld({ ca: certs.ca, route: { "imap.prueba.example:993": { address: "127.0.0.1", port: way.port } } });
	const all: { index: Index; box: Mailbox; at: string }[] = [];
	const client = () => {
		const at = mkdtempSync(join(tmpdir(), "mail-dovecot-"));
		const index = new Index(at);
		const acc = index.account("a");
		const box = new Mailbox({
			...{ index, acc, host: "imap.prueba.example", users: [user], changed: () => undefined },
			...{ login: async () => ({ pass: "secreto" }), turn: (fn) => fn(), pace: { first: 50, most: 200, slow: 50 } },
		});
		all.push({ index, box, at });
		box.start();
		const role = (name: string) => index.folders(acc).find((each) => each.role === name);
		return {
			...{ index, box, acc, role },
			list: (name: string): Row[] => (role(name) === undefined ? [] : index.list([role(name)!.id], 100)),
			until: async (what: string, ready: () => boolean) => {
				for (let tries = 0; tries < 500; tries += 1) {
					if (ready()) return;
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
				assert.fail(`never: ${what}; ${JSON.stringify(box.status)}`);
			},
		};
	};
	const subjects = (folder: string) => {
		const at = join(maildir, folder);
		return ["new", "cur"]
			.flatMap((part) => {
				try {
					return readdirSync(join(at, part)).map((name) => readFileSync(join(at, part, name), "utf8"));
				} catch {
					return [];
				}
			})
			.map((raw) => /^Subject: (.*)$/m.exec(raw)![1]!.trim())
			.sort();
	};
	return {
		...{ client, deliver, subjects, maildir, way },
		end: async () => {
			for (const { index, box, at } of all) {
				await box.stop();
				index.close();
				rmSync(at, { recursive: true, force: true });
			}
			way.close();
			rmSync(maildir, { recursive: true, force: true });
			setWorld(undefined);
		},
	};
}
const some = ["uno", "dos", "tres"].map((each) => mail("Ana <ana@x.example>", each));

it("reads a whole mail: its words, its pictures, its files", { skip }, async () => {
	const w = await start([WHOLE]);
	try {
		const c = w.client();
		await c.until("it", () => c.list("inbox")[0]?.start !== "" && c.list("inbox").length === 1);
		const [row] = c.list("inbox");
		assert.deepEqual([row!.who, row!.subject, row!.start, row!.files], ["Ana Ríos", "Reunión", "Mañana a las 11", 1]);
		const { html, pictures } = await c.box.body(row!);
		assert.match(html, /Mañana/);
		assert.deepEqual(pictures, { foto: `data:image/png;base64,${PNG}` });
		const file = (JSON.parse(row!.shape) as Shape).parts.find(({ inside }) => inside !== true)!;
		assert.equal(file.name, "pass wd.pdf");
		const { path } = c.index.newFile();
		assert.equal(await c.box.file(row!, file, path), 6);
		assert.equal(readFileSync(path, "utf8"), "un pdf");
		assert.equal(row!.seen, 0, "reading it here marks nothing by itself");
	} finally {
		await w.end();
	}
});

it("reads a mail that is only HTML, or only text", { skip }, async () => {
	const w = await start([
		mail("A <a@x.example>", "html", "<p>Hola <b>vos</b></p>", { "Content-Type": "text/html; charset=utf-8" }),
		mail("A <a@x.example>", "texto", "Mañana\r\nchau"),
	]);
	try {
		const c = w.client();
		await c.until(
			"both",
			() => c.list("inbox").length === 2 && c.list("inbox").every(({ start: now }) => now !== ""),
		);
		const of = (subject: string) => c.list("inbox").find((each) => each.subject === subject)!;
		assert.equal(of("html").start, "Hola vos");
		assert.match((await c.box.body(of("html"))).html, /<b>vos/);
		assert.equal((await c.box.body(of("texto"))).plain.trim(), "Mañana\r\nchau");
	} finally {
		await w.end();
	}
});

for (const when of ["before", "after"] as const)
	it(`moves once over a cut ${when} the move is told`, { skip }, async () => {
		const w = await start(some);
		try {
			const c = w.client();
			await c.until("three", () => c.list("inbox").length === 3);
			await c.until("at rest", () => c.box.status.synced > 0 && !c.box.status.filling);
			w.way.state.cut = { on: / UID MOVE /, when };
			const trash = c.role("trash")!;
			c.index.do([c.list("inbox").find(({ subject }) => subject === "dos")!], "move", trash.path, 0, trash.id);
			c.box.poke();
			await c.until("told", () => c.index.nextDue(c.acc) === undefined);
			assert.deepEqual([w.subjects(""), w.subjects(".Trash")], [["tres", "uno"], ["dos"]]);
			assert.equal(w.way.state.cut, undefined, "it was cut");
			w.deliver(mail("Bruno <b@x.example>", "cuatro"));
			await c.until("news over the new connection", () => c.list("inbox").length === 3);
		} finally {
			await w.end();
		}
	});

it("starts the copy over when the numbers change, and two at once agree", { skip }, async () => {
	const w = await start(some);
	try {
		const [a, b] = [w.client(), w.client()];
		for (const c of [a, b]) await c.until("three", () => c.list("inbox").length === 3);
		const trash = a.role("trash")!;
		const find = (c: typeof a) => c.list("inbox").find(({ subject }) => subject === "dos")!;
		a.index.do([find(a)], "move", trash.path, 0, trash.id);
		b.index.do([find(b)], "move", trash.path, 0, b.role("trash")!.id);
		a.box.poke();
		b.box.poke();
		for (const c of [a, b]) {
			await c.until("told", () => c.index.nextDue(c.acc) === undefined);
			await c.until("two", () => c.list("inbox").length === 2);
		}
		// In the very same instant Dovecot itself may copy it for both: twice in the trash, and never lost.
		assert.deepEqual([w.subjects(""), [...new Set(w.subjects(".Trash"))]], [["tres", "uno"], ["dos"]]);
		const { validity } = a.role("inbox")!;
		await a.box.stop();
		await b.box.stop();
		for (const name of readdirSync(w.maildir))
			if (/^dovecot[.-]/.test(name)) rmSync(join(w.maildir, name), { force: true });
		// Dovecot numbers by the second.
		await new Promise((resolve) => setTimeout(resolve, 1_100));
		a.index.do([a.list("inbox").find(({ subject }) => subject === "uno")!], "seen", "", 0);
		const again = new Mailbox({
			...{ index: a.index, acc: a.acc, host: "imap.prueba.example", users: [w.maildir.split("/").at(-1)!] },
			...{ changed: () => undefined, login: async () => ({ pass: "secreto" }), turn: (fn) => fn() },
		});
		again.start();
		try {
			await a.until("a new copy", () => a.role("inbox")!.validity !== validity && a.list("inbox").length === 2);
			await a.until("the right one read", () => a.index.nextDue(a.acc) === undefined);
			await a.until("said here too", () =>
				a.list("inbox").every(({ subject, seen }) => (seen === 1) === (subject === "uno")),
			);
		} finally {
			await again.stop();
		}
	} finally {
		await w.end();
	}
});

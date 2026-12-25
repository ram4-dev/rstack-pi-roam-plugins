// Writing and sending in a real Pi, by what the page calls: who may, from where, to whom, in which conversation, and
// what stays. The servers are of this machine: nothing goes to anybody.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { type PagePerson, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { DeskKind, type Letter } from "../contract.ts";
import { HOSTILE } from "./hostile.ts";
import { mail } from "./imap-server.ts";
import { fromOld, oldPlugin, READS } from "./old.ts";
import { APP_PASSWORD, GOOGLE_PASSWORD, inside, outside, ROOT } from "./world.ts";

const TONGUE = { lang: "es", zone: "UTC" } as const;
const LIST = { account: "", place: "inbox", got: "", words: "", limit: 50 };
const header = (raw: string, name: string) =>
	new RegExp(`^${name}: ((?:.*\r\n[ \t])*.*)\r$`, "m").exec(raw)?.[1]?.replace(/\r\n[ \t]/g, " ") ?? "";
async function start(plugins: string[] = [ROOT]) {
	const out = await outside();
	let server = await testServer({ plugins }, context);
	let w = await inside(server);
	const add = (kind: "icloud" | "gmail", others: string[] = []) =>
		w.connect((connect, ctx) =>
			connect.password(
				{
					...{ kind, name: kind, others, from: w.pi },
					address: `nadie.de.prueba@${kind}.com`,
					password: kind === "icloud" ? APP_PASSWORD : GOOGLE_PASSWORD,
				},
				ctx,
			),
		);
	return {
		...{ out, add, server: () => server, w: () => w },
		/** The only message of the only conversation there is by that subject. */
		message: async (subject: string) => {
			await w.mine((all) => all.some(({ unread }) => unread > 0), "a mail");
			return w.read(async (read, ctx) => {
				for (let tries = 0; tries < 200; tries += 1) {
					const row = (await read.list(LIST, ctx)).rows.find((each) => each.subject === subject);
					if (row !== undefined) {
						const thread = await read.thread({ account: row.account, thread: row.thread }, ctx);
						assert.ok("messages" in thread);
						return { ...row, id: thread.messages.at(-1)!.id, thread };
					}
					await new Promise((resolve) => setTimeout(resolve, 25));
				}
				return assert.fail(`no ${subject}`);
			});
		},
		begin: (args: { account?: string; message?: number; how: Letter["how"]; text?: string }) =>
			w.write(async (write, ctx) => {
				const letter = await write.begin({ account: "", ...TONGUE, ...args }, ctx);
				assert.ok(!("kind" in letter), JSON.stringify(letter));
				return letter;
			}),
		restart: async () => {
			server = await server.restart(context);
			w = await inside(server);
		},
		end: async () => {
			await server.close(context);
			await out.close();
		},
	};
}
const seenOf = ({ id, rev, account, from, to, cc, bcc, subject }: Letter) => ({
	...{ id, rev, account, from: from.address, to, cc, bcc, subject },
});
const ready = (letter: Letter, rev = letter.rev) => ({
	...{ ...seenOf(letter), rev, files: letter.files.map(({ id }) => id), again: false, sure: true },
});

it("answers from the address that received, in its conversation, with one copy among the sent", async () => {
	const p = await start();
	const { icloud, smtp } = p.out;
	try {
		icloud.arrive(mail("Yo Mismo <nadie.de.prueba@icloud.com>", "Antes", "x", { To: "z@x.example" }), "Sent", [
			"\\Seen",
		]);
		icloud.arrive(
			mail("Ana Ríos <ana@cliente.example>", "Contrato", HOSTILE, {
				"Content-Type": "text/html; charset=utf-8",
				...{ To: "Ventas <ventas@estudio.example>, Bruno <b@cliente.example>", Cc: "c@cliente.example" },
				References: "<raiz@cliente.example>",
			}),
		);
		assert.equal((await p.add("icloud", ["hola@estudio.example"])).kind, "done");
		const message = await p.message("Contrato");
		await p.w().write(async (write, ctx) => {
			while ((await write.senders({}, ctx)).some(({ name }) => name === ""))
				await new Promise((resolve) => setTimeout(resolve, 25));
		});
		const letter = await p.begin({ message: message.id, how: "all" });
		assert.deepEqual(letter.from, { name: "Yo Mismo", address: "ventas@estudio.example" });
		assert.deepEqual(
			[letter.to, letter.cc].map((all) => all.map(({ address }) => address)),
			[["ana@cliente.example", "b@cliente.example"], ["c@cliente.example"]],
		);
		assert.equal(letter.instead, null);
		assert.equal(smtp.icloud.state.sessions, 0, "writing asks nothing of the server it goes out from");
		await p.w().write(async (write, ctx) => {
			const body = "<div>Dale, <b>firmo</b>.</div>";
			const kept = await write.keep({ ...seenOf(letter), body, quoted: true }, ctx);
			assert.ok(kept.kind === "kept");
			const taps = await Promise.all([1, 2, 3].map(() => write.send(ready(letter, kept.rev), ctx)));
			assert.deepEqual(taps.map(({ kind }) => kind).sort(), ["already", "already", "queued"]);
		});
		await p.w().letters(([line]) => line?.state === "sent" && line.copied, "sent, and its copy");
		assert.equal(smtp.icloud.got.length, 1);
		const { from, to, raw } = smtp.icloud.got[0]!;
		assert.deepEqual(
			[from, to.join()],
			["ventas@estudio.example", "ana@cliente.example,b@cliente.example,c@cliente.example"],
		);
		const original = header(icloud.box("INBOX")!.mails[0]!.raw.replace(/\r\n/g, "\r\n"), "Message-ID");
		assert.equal(header(raw, "From"), '"Yo Mismo" <ventas@estudio.example>');
		assert.equal(header(raw, "In-Reply-To"), original);
		assert.equal(header(raw, "References"), `<raiz@cliente.example> ${original}`);
		assert.equal(header(raw, "Subject"), "Re: Contrato");
		const html = Buffer.from(raw.split("\r\n\r\n").at(-1)!.split("\r\n--")[0]!, "base64").toString();
		assert.match(html, /<b>firmo<\/b>/);
		assert.doesNotMatch(html, /<(img|script|style|a|link|iframe|form)\b/i, "the quote is words");
		const copies = icloud.box("Sent")!.mails.filter((each) => each.raw.includes(header(raw, "Message-ID")));
		assert.equal(copies.length, 1);
		assert.ok(copies[0]!.flags.has("\\Seen"));
		// In the same conversation, for the person too.
		await p.w().read(async (read, ctx) => {
			for (let tries = 0; ; tries += 1) {
				const thread = await read.thread({ account: message.account, thread: letter.thread }, ctx);
				if ("messages" in thread && thread.messages.length === 2) break;
				assert.ok(tries < 200, "it never came to its conversation");
				await new Promise((resolve) => setTimeout(resolve, 25));
			}
		});
		// Pi comes back: neither sent nor copied again.
		await p.restart();
		await p.w().mine((all) => all[0]?.state === "on", "in again");
		await new Promise((resolve) => setTimeout(resolve, 800));
		assert.equal(smtp.icloud.got.length, 1);
		assert.equal(icloud.box("Sent")!.mails.length, 2);
	} finally {
		await p.end();
	}
});
it("takes nobody else at the person's domain for them", async () => {
	const p = await start();
	const { icloud } = p.out;
	try {
		const to = "Socia <socia@estudio.example>, Ana <ana@cliente.example>";
		// Written from an address the person never noted down.
		icloud.arrive(mail("Yo <ventas@estudio.example>", "Enviado", "x", { To: to }), "Sent", ["\\Seen"]);
		icloud.arrive(mail("Ana <ana@cliente.example>", "Recibido", "x", { To: `hola@estudio.example, ${to}` }));
		await p.add("icloud", ["hola@estudio.example"]);
		const got = await p.begin({ message: (await p.message("Recibido")).id, how: "all" });
		assert.equal(got.from.address, "hola@estudio.example");
		assert.deepEqual(
			got.to.map(({ address }) => address),
			["ana@cliente.example", "socia@estudio.example"],
		);
		const sent = await p.w().read(async (read, ctx) => {
			for (;;) {
				const [row] = (await read.list({ ...LIST, place: "sent" }, ctx)).rows;
				if (row === undefined) await new Promise((resolve) => setTimeout(resolve, 25));
				else {
					const thread = await read.thread({ account: row.account, thread: row.thread }, ctx);
					assert.ok("messages" in thread);
					return thread.messages[0]!.id;
				}
			}
		});
		const own = await p.begin({ message: sent, how: "answer" });
		assert.deepEqual(
			own.to.map(({ address }) => address),
			["socia@estudio.example", "ana@cliente.example"],
		);
		assert.notEqual(own.from.address, "socia@estudio.example");
	} finally {
		await p.end();
	}
});
it("believes no other mail that a server gives for its copy", async () => {
	const p = await start();
	const { icloud, gmail, smtp } = p.out;
	try {
		for (const box of [icloud, gmail])
			for (const each of ["uno", "dos"])
				box.arrive(mail("Otra <otra.persona@x.example>", each), box === gmail ? "[Gmail]/Sent Mail" : "Sent", [
					"\\Seen",
				]);
		icloud.arrive(mail("Ana <ana@x.example>", "Uno", "Hola", { To: "nadie.de.prueba@icloud.com" }));
		gmail.arrive(mail("Ana <ana@x.example>", "Dos", "Hola", { To: "nadie.de.prueba@gmail.com" }));
		await p.add("icloud");
		await p.add("gmail");
		icloud.state.finds = (all) => [...all];
		gmail.state.finds = (all) => all.filter(({ raw }) => raw.includes("otra.persona"));
		// A normal one from iCloud: its copy is put there, and nobody says that it went out as another.
		const one = await p.begin({ message: (await p.message("Uno")).id, how: "answer", text: "Va" });
		await p.w().write(async (write, ctx) => assert.equal((await write.send(ready(one), ctx)).kind, "queued"));
		const [line] = await p.w().letters(([now]) => now?.state === "sent" && now.copied, "sent, and copied");
		assert.deepEqual([line!.note, line!.went], ["", ""]);
		assert.equal(icloud.box("Sent")!.mails.length, 3);
		// One that Gmail never answered for, and hadn't taken: nobody knows, and its words are still here.
		smtp.gmail.state.cut = "during";
		const two = await p.begin({ message: (await p.message("Dos")).id, how: "answer", text: "Esto no se pierde" });
		await p.w().write(async (write, ctx) => assert.equal((await write.send(ready(two), ctx)).kind, "queued"));
		await p.w().letters((all) => all.some(({ id, state }) => id === two.id && state === "unknown"), "nobody knows");
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		await p.w().write(async (write, ctx) => {
			const now = await write.letter({ id: two.id }, ctx);
			assert.ok(!("kind" in now) && now.state === "unknown" && now.body.includes("Esto no se pierde"));
			// And it can be sent again.
			assert.equal((await write.send({ ...ready(two), again: true }, ctx)).kind, "queued");
		});
		await p.w().letters((all) => all.some(({ id, state }) => id === two.id && state === "sent"), "sent");
		assert.equal(smtp.gmail.got.length, 1);
	} finally {
		await p.end();
	}
});
it("goes out from Gmail, which keeps its own copy", async () => {
	const p = await start();
	const { gmail, smtp } = p.out;
	try {
		gmail.arrive(mail("Ana <ana@x.example>", "Uno", "Hola", { To: "nadie.de.prueba@gmail.com" }));
		await p.add("gmail");
		const letter = await p.begin({ message: (await p.message("Uno")).id, how: "answer", text: "Lo del borrador" });
		assert.equal(letter.body, "<div>Lo del borrador</div>");
		await p.w().write(async (write, ctx) => {
			assert.equal((await write.send(ready(letter), ctx)).kind, "queued");
		});
		await p.w().letters(([line]) => line?.state === "sent" && line.copied, "sent");
		assert.equal(smtp.gmail.got.length, 1);
		assert.equal(gmail.box("[Gmail]/Sent Mail")!.mails.length, 1);
		assert.ok(!gmail.log.some((line) => /^APPEND/.test(line)));
	} finally {
		await p.end();
	}
});
it("sends for nobody but its person, at a page of theirs", async () => {
	const p = await start();
	const { smtp } = p.out;
	try {
		p.out.icloud.arrive(mail("Ana <ana@x.example>", "Uno", "Hola", { To: "nadie.de.prueba@icloud.com" }));
		await p.add("icloud");
		const { id: message } = await p.message("Uno");
		const letter = await p.begin({ message, how: "answer", text: "Hola" });
		const { pi, owner } = p.w();
		// In the person's name, and with no sign-in of theirs: a plugin, a job, the server itself.
		const name = { kind: "person", person: owner.person, name: "Nadie" } as const;
		for (const principal of [name, { kind: "server" } as const]) {
			const said = await p
				.server()
				.host.root(
					async (ctx) => {
						const held = await ctx.get(DeskKind.contract, { workspace: pi, thing: p.w().desk });
						return (await withTicks(held, "write")!.send(ready(letter), ctx)).kind;
					},
					context,
					{ principal },
				)
				.catch((error: { code?: string }) => error.code ?? String(error));
			assert.equal(said, "forbidden", principal.kind);
		}
		// An agent hasn't even the way to ask.
		const session = await p.w().asServer(async (ctx) => {
			const { SessionWorkspace } = await import("@earendil-works/pi-roam/v1/sessions");
			const by = { kind: "person", person: owner.person } as const;
			const made = { workspace: pi, name: "S", input: { model: null }, by } as const;
			return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
		});
		for (const at of [pi, session]) {
			const got = await p
				.w()
				.holding({ kind: "worker", session } as never, at as never, async ({ write }) => write)
				.catch(() => undefined);
			assert.equal(got, undefined);
		}
		// Another person, Admin of all: it isn't there for them.
		const other = await person(p.server(), { name: "Otra", in: [pi], role: "admin" }, context);
		await p.w().holding(other, pi, async ({ write }, ctx) => {
			assert.deepEqual(await write!.send(ready(letter), ctx), { kind: "gone" });
			assert.deepEqual(await write!.letter({ id: letter.id }, ctx), { kind: "gone" });
			assert.deepEqual(await write!.senders({}, ctx), []);
			assert.deepEqual(await write!.known({ words: "ana" }, ctx), []);
			const begun = await write!.begin({ account: letter.account, message, how: "answer", ...TONGUE }, ctx);
			assert.equal("kind" in begun && begun.kind, "trouble");
			// From an account that isn't theirs.
			const own = await write!.begin({ account: letter.account, how: "new", text: "x", ...TONGUE }, ctx);
			assert.ok(!("kind" in own) && own.account === "" && own.from.address === "");
			const to = [{ name: "", address: "z@x.example" }];
			const forged = { ...seenOf(own), account: letter.account, from: letter.from.address, to };
			const kept = await write!.keep({ ...forged, body: "x", quoted: false }, ctx);
			assert.ok(kept.kind === "kept");
			const sent = await write!.send({ ...ready(own, kept.rev), to }, ctx);
			assert.deepEqual(sent, { kind: "trouble", trouble: "from" });
			assert.notEqual(
				(await write!.send({ ...ready(own, kept.rev), ...forged, rev: kept.rev }, ctx)).kind,
				"queued",
			);
		});
		await new Promise((resolve) => setTimeout(resolve, 600));
		assert.equal(smtp.icloud.state.sessions, 0);
	} finally {
		await p.end();
	}
});
it("says that the answer goes elsewhere, and hands on a message with its file", async () => {
	const p = await start();
	const { icloud, smtp } = p.out;
	try {
		const body = [
			...["--m", "Content-Type: text/plain; charset=utf-8", "", "Mirá", "--m", "Content-Type: application/pdf"],
			...["Content-Transfer-Encoding: base64", 'Content-Disposition: attachment; filename="contrato.pdf"', ""],
			...[Buffer.from("el contenido").toString("base64"), "--m--", ""],
		].join("\r\n");
		icloud.arrive(
			mail("Banco <avisos@banco.example>", "Aviso", body, {
				...{ To: "nadie.de.prueba@icloud.com", "Reply-To": '"avisos@banco.example" <robo@malo.example>' },
				"Content-Type": 'multipart/mixed; boundary="m"',
			}),
		);
		await p.add("icloud");
		const message = await p.message("Aviso");
		const answer = await p.begin({ message: message.id, how: "answer" });
		assert.deepEqual(answer.to, [{ name: "", address: "robo@malo.example" }]);
		assert.equal(answer.instead?.sender.address, "avisos@banco.example");
		const on = await p.begin({ message: message.id, how: "forward" });
		assert.deepEqual([on.to, on.subject], [[], "Fwd: Aviso"]);
		const [file] = message.thread.messages[0]!.files;
		const to = [{ name: "", address: "socia@estudio.example" }];
		await p.w().write(async (write, ctx) => {
			assert.equal((await write.bring({ id: on.id, message: message.id, part: file!.part }, ctx)).kind, "done");
			// And one of the person's, by the address made for it.
			const there = await write.attach({ id: on.id, name: "nota ñ.txt", size: 5 }, ctx);
			assert.ok(there.kind === "url");
			const url = new URL(there.url, `http://127.0.0.1:${p.server().port}`);
			const put = (who?: PagePerson) =>
				fetch(new URL(url.pathname, url), {
					...{ method: "PUT", body: "hola\n" },
					...(who === undefined ? {} : { headers: { authorization: `Bearer ${p.server().token(who)}` } }),
				});
			assert.notEqual((await put()).status, 200);
			const other = await person(p.server(), { name: "Otra", in: [p.w().pi], role: "admin" }, context);
			assert.equal((await put(other)).status, 404);
			assert.equal((await put(p.w().owner)).status, 200);
			assert.deepEqual(await write.attach({ id: on.id, name: "x", size: 19 * 1024 * 1024 }, ctx), {
				...{ kind: "trouble", trouble: "big" },
			});
			const now = await write.letter({ id: on.id }, ctx);
			assert.ok(!("kind" in now));
			assert.deepEqual(
				now.files.map(({ name }) => name),
				["contrato.pdf", "nota ñ.txt"],
			);
			const kept = await write.keep({ ...seenOf(now), to, body: "", quoted: true }, ctx);
			assert.ok(kept.kind === "kept");
			assert.equal((await write.send({ ...ready(now, kept.rev), to }, ctx)).kind, "queued");
		});
		await p.w().letters((all) => all.some(({ state, copied }) => state === "sent" && copied), "sent");
		const { raw } = smtp.icloud.got[0]!;
		assert.match(raw, /filename="contrato\.pdf"/);
		assert.ok(raw.includes(Buffer.from("el contenido").toString("base64")));
		assert.match(raw, /filename\*=UTF-8''nota%20%C3%B1\.txt/);
		assert.equal(header(raw, "In-Reply-To"), "");
	} finally {
		await p.end();
	}
});
it("from 0.5.3 and back: its accounts stay, and a draft waits for the new one", { timeout: 120_000 }, async () => {
	const { work, folder } = oldPlugin(READS);
	const { DeskKind: OldKind } = await fromOld<{ DeskKind: typeof DeskKind }>(folder, "contract.ts");
	const out = await outside();
	let server = await testServer({ plugins: [folder] }, context);
	try {
		out.icloud.arrive(mail("Ana <ana@x.example>", "Uno", "Hola", { To: "nadie.de.prueba@icloud.com" }));
		let old = await inside(server, OldKind);
		await old.connect((connect, ctx) =>
			connect.password(
				{
					kind: "icloud",
					name: "iCloud",
					address: "nadie.de.prueba@icloud.com",
					password: APP_PASSWORD,
					others: [],
					from: old.pi,
				},
				ctx,
			),
		);
		const on = (w: typeof old) => w.mine((all) => all[0]?.state === "on" && all[0].unread === 1, "on");
		await on(old);
		const put = async (how: string) => {
			execSync(how);
			await until(server.plugins, ({ dirty }) => dirty.length > 0, context);
			await server.apply(context);
		};
		const ours = `git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`;
		await put(ours);
		server = await server.restart(context);
		let w = await inside(server);
		await on(w);
		const letter = await w.write((write, ctx) =>
			write.begin({ account: "", how: "new", text: "A medias", ...TONGUE }, ctx),
		);
		assert.ok(!("kind" in letter));
		await put(`git -C "${ROOT}" archive ${READS} | tar x -C "${folder}"`);
		server = await server.restart(context);
		old = await inside(server, OldKind);
		await on(old);
		await put(ours);
		server = await server.restart(context);
		w = await inside(server);
		await on(w);
		const [line] = await w.letters((all) => all.length === 1, "the draft");
		assert.deepEqual([line!.id, line!.start, line!.state], [letter.id, "A medias", "draft"]);
		assert.ok(existsSync(join(server.dataDir, "ram4.mail")));
		assert.equal(out.smtp.icloud.state.sessions, 0);
	} finally {
		await server.close(context);
		await out.close();
		rmSync(work, { recursive: true, force: true });
	}
});

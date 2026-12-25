// A mail goes once or it is said that nobody knows, whatever breaks: a double tap, two tabs, the line, Pi itself. The
// server on the other side counts what it took.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { setWorld } from "../network.ts";
import { draft, FROM, keepIn, lettersIn, NADIE, PASS, pause, postOf, QUICK, TONGUE } from "./desk.ts";
import { certificates } from "./imap-server.ts";
import { type SmtpServer, smtpServer } from "./smtp-server.ts";

let certs: ReturnType<typeof certificates>;
let smtp: SmtpServer;
let work: string;
let folder: string;
let made = 0;
before(async () => {
	certs = certificates("smtp.mail.me.com", "smtp.gmail.com");
	work = mkdtempSync(join(tmpdir(), "mail-letters-"));
	writeFileSync(join(work, "ca.pem"), certs.ca);
	smtp = await smtpServer({
		...{ certs, later: true, user: FROM, pass: () => PASS, took: () => undefined },
		may: (address) => address === FROM,
	});
});
after(async () => {
	setWorld(undefined);
	await smtp.close();
	rmSync(work, { recursive: true, force: true });
});
beforeEach(() => {
	folder = join(work, `${++made}`);
	smtp.got.length = 0;
	Object.assign(smtp.state, { cut: undefined, says: undefined, silent: false, slow: 0, open: false, inject: "" });
	setWorld({ ca: certs.ca, route: { "smtp.mail.me.com:587": { address: "127.0.0.1", port: smtp.port } } });
});
type Desk = ReturnType<typeof lettersIn>;
const stateOf = async ({ letters }: Desk, id: string, wanted: string) => {
	for (let tries = 0; tries < 400; tries += 1) {
		const now = letters.letter(NADIE, id);
		if (now?.state === wanted) return now;
		await pause(10);
	}
	return assert.fail(`never ${wanted}: ${JSON.stringify(letters.letter(NADIE, id))}`);
};
const open = async (more: Parameters<typeof lettersIn>[1] = {}) => {
	const desk = lettersIn(folder, more);
	await desk.letters.start();
	return desk;
};

it("sends once, with a double tap and from two tabs", async () => {
	const { post, sent } = postOf();
	const desk = await open({ post });
	const { id, seen } = await draft(desk.letters);
	const answers = await Promise.all(Array.from({ length: 5 }, () => desk.letters.send(NADIE, seen)));
	assert.deepEqual(answers.map(({ kind }) => kind).sort(), ["already", "already", "already", "already", "queued"]);
	assert.equal(smtp.got.length, 0, "it waits first");
	await stateOf(desk, id, "sent");
	assert.equal((await desk.letters.send(NADIE, { ...seen, again: true })).kind, "already");
	await pause(200);
	assert.equal(smtp.got.length, 1);
	const { from, to, raw } = smtp.got[0]!;
	assert.deepEqual([from, to], [FROM, ["ana@x.example"]]);
	assert.match(
		raw,
		/^From: "Nadie" <nadie\.de\.prueba@icloud\.com>\r\nTo: "Ana" <ana@x\.example>\r\nSubject: Prueba\r\n/,
	);
	assert.equal(sent.size, 1);
	assert.equal([...sent.values()][0]!.length, 1);
	// Nothing of what it said stays here.
	const [row] = desk.keep.read();
	assert.deepEqual([row!.mail.body, row!.mail.quote, row!.copied], ["", null, true]);
	await desk.letters.stop();
});
it("can be taken back while it waits, and not after", async () => {
	const desk = await open({ pace: { ...QUICK, undo: 150 } });
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	assert.equal(await desk.letters.unsend(NADIE, id), true);
	await pause(300);
	assert.equal(smtp.got.length, 0);
	assert.equal(desk.letters.letter(NADIE, id)?.state, "draft");
	// Sent again after that, only the new wait counts.
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	assert.equal(await desk.letters.unsend(NADIE, id), false);
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("sends only what the person saw", async () => {
	const desk = await open();
	const { id, seen } = await draft(desk.letters);
	const send = (part: object) => desk.letters.send(NADIE, { ...seen, ...part });
	for (const part of [
		{ rev: seen.rev - 1 },
		{ to: [{ name: "Ana", address: "ana@otro.example" }] },
		{ bcc: [{ name: "", address: "z@x.example" }] },
		{ subject: "Otro" },
		{ from: "otra@icloud.com" },
		{ files: ["x"] },
	])
		assert.equal((await send(part)).kind, "changed", JSON.stringify(part));
	// Another tab wrote in it: this one keeps nothing over it, and doesn't send it.
	const other = await desk.letters.keep(NADIE, {
		...seen,
		subject: "De la otra",
		body: "<div>x</div>",
		quoted: false,
	});
	assert.equal(other.kind, "kept");
	const late = await desk.letters.keep(NADIE, { ...seen, body: "<div>tarde</div>", quoted: false });
	assert.ok(late.kind === "changed" && late.letter.subject === "De la otra");
	assert.equal((await send({})).kind, "changed");
	await pause(150);
	assert.equal(smtp.got.length, 0);
	assert.equal(desk.letters.letter(NADIE, id)?.state, "draft");
	await desk.letters.stop();
});
it("is nobody else's, and goes only from the person's addresses", async () => {
	const desk = await open();
	const { id, seen } = await draft(desk.letters);
	const other = "otra" as PersonId;
	assert.equal((await desk.letters.send(other, seen)).kind, "gone");
	assert.equal(desk.letters.letter(other, id), undefined);
	assert.equal(await desk.letters.unsend(other, id), false);
	assert.equal((await desk.letters.keep(other, { ...seen, body: "", quoted: false })).kind, "gone");
	await desk.letters.discard(other, id);
	assert.deepEqual(desk.letters.lines(other), []);
	const { rev } = seen;
	const forged = await desk.letters.keep(NADIE, { ...seen, rev, from: "jefa@x.example", body: "", quoted: false });
	assert.ok(forged.kind === "kept");
	assert.equal(desk.letters.letter(NADIE, id)?.from.address, "");
	await assert.rejects(
		desk.letters.send(NADIE, { ...seen, rev: forged.rev, account: "", from: "" }),
		(error: { trouble?: string }) => error.trouble === "from",
	);
	// To nobody, neither.
	const nobody = await desk.letters.keep(NADIE, { ...seen, rev: forged.rev, to: [], body: "", quoted: false });
	assert.ok(nobody.kind === "kept");
	await assert.rejects(desk.letters.send(NADIE, { ...seen, rev: nobody.rev, to: [] }));
	await pause(100);
	assert.equal(smtp.got.length, 0);
	await desk.letters.stop();
});

it("may be tried again when the server said no or was never given it", async () => {
	const desk = await open();
	const { id, seen } = await draft(desk.letters);
	const cases: readonly (readonly [string, Partial<SmtpServer["state"]>, string])[] = [
		["people", { says: { on: /^RCPT/, line: "550 5.1.1 no existe" } }, "550 5.1.1"],
		["from", { says: { on: /^MAIL/, line: "550 5.7.0 no" } }, "550 5.7.0"],
		["content", { says: { on: /^DATA\.$/, line: "554 5.7.1 spam http://malo.example" } }, "554 5.7.1"],
		["limit", { says: { on: /^DATA\.$/, line: "550 5.4.5 Daily user sending limit" } }, "550 5.4.5"],
		["password", { says: { on: /^AUTH/, line: "535 5.7.8 no" } }, "535 5.7.8"],
		["network", { cut: "before" }, ""],
		["certificate", { open: true }, "502 5.5.1"],
		["server", { inject: "250 2.0.0 de otro\r\n" }, ""],
	];
	for (const [trouble, how, code] of cases) {
		Object.assign(smtp.state, how);
		assert.equal((await desk.letters.send(NADIE, seen)).kind, "queued", trouble);
		const now = await stateOf(desk, id, "failed");
		assert.deepEqual([now.trouble, now.code], [trouble, code]);
		assert.deepEqual(now.people, trouble === "people" ? ["ana@x.example"] : []);
		assert.ok(!JSON.stringify(now).includes("malo.example"), "no word of the server's");
		Object.assign(smtp.state, { says: undefined, cut: undefined, open: false, inject: "" });
		assert.deepEqual(readdirSync(join(folder, "given")), []);
	}
	assert.equal(smtp.got.length, 0);
	assert.ok(!smtp.log.some((line) => /^AUTH/.test(line) && smtp.state.open));
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("refuses all of them when one is refused: a second try reaches nobody twice", async () => {
	const desk = await open();
	const { id, seen } = await draft(desk.letters);
	const to = [...seen.to, { name: "", address: "mal@x.example" }];
	const kept = await desk.letters.keep(NADIE, { ...seen, to, body: "<div>x</div>", quoted: false });
	assert.ok(kept.kind === "kept");
	smtp.state.says = { on: /^RCPT TO:<mal/, line: "550 5.1.1 no" };
	await desk.letters.send(NADIE, { ...seen, to, rev: kept.rev });
	assert.deepEqual((await stateOf(desk, id, "failed")).people, ["mal@x.example"]);
	assert.equal(smtp.got.length, 0);
	await desk.letters.stop();
});

for (const how of ["after", "during", "silent"] as const)
	it(`says that nobody knows when the answer never came (${how}), and tries nothing by itself`, async () => {
		const desk = await open({ pace: { ...QUICK, patience: 150 } });
		const { id, seen } = await draft(desk.letters);
		if (how === "silent") smtp.state.silent = true;
		else smtp.state.cut = how;
		await desk.letters.send(NADIE, seen);
		await stateOf(desk, id, "unknown");
		const took = smtp.got.length;
		assert.equal(took, how === "during" ? 0 : 1);
		// Not by pressing the same button, nor by writing in it, nor by itself, nor when Pi starts again.
		assert.deepEqual(await desk.letters.send(NADIE, seen), { kind: "already", state: "unknown" });
		assert.equal((await desk.letters.keep(NADIE, { ...seen, body: "", quoted: false })).kind, "changed");
		await desk.letters.stop();
		const next = await open();
		await pause(300);
		assert.equal(next.letters.letter(NADIE, id)?.state, "unknown");
		assert.equal(smtp.got.length, took);
		// Only the person, who knows it may arrive twice; it is the same mail for whoever tells them apart.
		smtp.state.silent = false;
		assert.equal((await next.letters.send(NADIE, { ...seen, again: true })).kind, "queued");
		await stateOf(next, id, "sent");
		assert.equal(smtp.got.length, took + 1);
		assert.equal(new Set(smtp.got.map(({ raw }) => /^Message-ID: (.*)$/m.exec(raw)![1])).size, 1);
		await next.letters.stop();
	});
it("finds out by itself that it went, when it is among the sent", async () => {
	const { post, sent } = postOf();
	const desk = await open({ post });
	const { id, seen } = await draft(desk.letters);
	smtp.state.cut = "after";
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "unknown");
	sent.set(desk.keep.read()[0]!.msgid, []);
	const { trouble } = await stateOf(desk, id, "sent");
	assert.equal(trouble, undefined);
	await pause(200);
	assert.equal(smtp.got.length, 1);
	assert.equal(sent.size, 1);
	await desk.letters.stop();
});
it("stays in doubt when a second try is refused, or taken back", async () => {
	const desk = await open({ pace: { ...QUICK, look: [60_000] } });
	const { id, seen } = await draft(desk.letters);
	smtp.state.cut = "after";
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "unknown");
	smtp.state.says = { on: /^RCPT/, line: "550 5.1.1 no" };
	await desk.letters.send(NADIE, { ...seen, again: true });
	for (let tries = 0; tries < 100 && desk.letters.letter(NADIE, id)?.trouble !== "people"; tries += 1) await pause(10);
	assert.deepEqual(
		[desk.letters.letter(NADIE, id)?.state, desk.letters.letter(NADIE, id)?.trouble],
		["unknown", "people"],
	);
	await desk.letters.send(NADIE, { ...seen, again: true });
	assert.equal(await desk.letters.unsend(NADIE, id), true);
	assert.equal(desk.letters.letter(NADIE, id)?.state, "unknown");
	assert.deepEqual(readdirSync(join(folder, "given")), [`${id}.json`]);
	await desk.letters.stop();
});

for (const [at, state, took] of [
	["queued", "failed", 0],
	["sending", "failed", 0],
	["given", "unknown", 0],
	["handed", "unknown", 0],
	["accepted", "unknown", 1],
	["sent", "sent", 1],
] as const)
	it(`Pi killed when it is ${at}: ${state}, and nothing goes when it is back`, async () => {
		const program = fileURLToPath(new URL("desk.ts", import.meta.url));
		const run = spawn(
			process.execPath,
			[
				...["--disable-warning=ExperimentalWarning", "--import", "@earendil-works/pi-roam/v1/testing/register"],
				...[program, folder, String(smtp.port), at, join(work, "ca.pem")],
			],
			{ stdio: "inherit" },
		);
		const signal = await new Promise((resolve) => run.on("exit", (_code, by) => resolve(by)));
		assert.equal(signal, "SIGKILL");
		assert.equal(smtp.got.length, took);
		const { post, sent } = postOf();
		const desk = await open({ post });
		const [line] = desk.letters.lines(NADIE);
		assert.equal(line!.state, state);
		await pause(300);
		assert.equal(smtp.got.length, took);
		if (state === "failed") assert.equal(line!.trouble, "stopped");
		assert.equal(sent.size, state === "sent" ? 1 : 0);
		await desk.letters.stop();
	});
it("believes the disk over a store that lost its last writes, or came back from a backup", async () => {
	const desk = await open();
	const { id, seen } = await draft(desk.letters);
	const old = desk.keep.read();
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	await desk.letters.stop();
	keepIn(folder).write(old);
	const next = await open();
	assert.equal(next.letters.letter(NADIE, id)?.state, "sent");
	assert.equal((await next.letters.send(NADIE, seen)).kind, "already");
	await next.letters.stop();
	// The same, never having heard the answer.
	writeFileSync(join(folder, "given", `${id}.json`), "");
	keepIn(folder).write(old);
	const last = await open();
	assert.equal(last.letters.letter(NADIE, id)?.state, "unknown");
	await last.letters.stop();
	assert.equal(smtp.got.length, 1);
});
it("of two that run at once, as when it is updated, only one sends", async () => {
	const desk = await open({ pace: { ...QUICK, undo: 200 } });
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	// It takes over with one waiting: it doesn't go, and says so.
	const next = await open({ pace: { ...QUICK, grace: 5_000 } });
	assert.equal(next.letters.letter(NADIE, id)?.trouble, "stopped");
	await pause(400);
	assert.equal(smtp.got.length, 0);
	// And with one already given, whose answer the first one hears.
	smtp.state.slow = 1_000;
	await next.letters.send(NADIE, seen);
	for (let tries = 0; tries < 200 && smtp.got.length === 0; tries += 1) await pause(5);
	const last = await open();
	assert.equal(last.letters.letter(NADIE, id)?.state, "unknown");
	await next.letters.stop();
	await last.letters.stop();
	assert.equal(keepIn(folder).read()[0]!.state, "sent");
	assert.equal(smtp.got.length, 1);
});
it("tries its copy among the sent again until it is there, once", async () => {
	const { post, sent } = postOf();
	let fails = 2;
	const desk = await open({
		post: {
			...post,
			keepSent: async (...args) => {
				if (fails-- > 0) throw new Error("no hay línea");
				await post.keepSent(...args);
			},
		},
	});
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	for (let tries = 0; tries < 200 && !desk.letters.lines(NADIE)[0]!.copied; tries += 1) await pause(10);
	assert.equal(sent.size, 1);
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});

it("keeps a draft whole over a restart, and one for each message answered", async () => {
	const desk = await open();
	const ask = { account: "a", message: 1, how: "answer", ...TONGUE } as const;
	const [one, other] = await Promise.all([desk.letters.begin(NADIE, ask), desk.letters.begin(NADIE, ask)]);
	assert.equal(one.id, other.id);
	assert.deepEqual(desk.letters.lines(NADIE), [], "nothing was written yet");
	const seen = { id: one.id, account: "a", from: FROM, to: one.to, cc: [], bcc: [], subject: one.subject };
	await desk.letters.keep(NADIE, { ...seen, rev: 0, body: "<div>A <b>medias</b></div>", quoted: true });
	await desk.letters.attach(NADIE, one.id, "../../nota.txt", async (path) => writeFileSync(path, "contenido"));
	await desk.letters.stop();
	const next = await open();
	const back = await next.letters.begin(NADIE, ask);
	assert.deepEqual([back.id, back.body, back.quoted], [one.id, "<div>A <b>medias</b></div>", true]);
	assert.deepEqual([back.files[0]!.name, back.files[0]!.size], ["nota.txt", 9]);
	assert.match(back.quote!.text, /Hola/);
	// Its files go with it, and are read again when it goes.
	rmSync(join(folder, "files", back.files[0]!.id));
	const files = back.files.map(({ id }) => id);
	await next.letters.send(NADIE, { ...seen, rev: 1, files, again: false });
	assert.equal((await stateOf(next, one.id, "failed")).trouble, "files");
	await next.letters.detach(NADIE, one.id, files[0]!);
	await next.letters.send(NADIE, { ...seen, rev: 1, files: [], again: false });
	await stateOf(next, one.id, "sent");
	assert.match(smtp.got[0]!.raw, /^In-Reply-To: <o@x\.example>\r\nReferences: <o@x\.example>/m);
	await next.letters.stop();
});
it("takes no more files than the servers do, and leaves none behind", async () => {
	const desk = await open();
	const { id } = await draft(desk.letters);
	const put = (size: number) => (path: string) => Promise.resolve(writeFileSync(path, Buffer.alloc(size)));
	await desk.letters.attach(NADIE, id, "a.bin", put(13 * 1024 * 1024));
	await assert.rejects(desk.letters.attach(NADIE, id, "b.bin", put(2 * 1024 * 1024)));
	assert.throws(() => desk.letters.fits(NADIE, id, 2 * 1024 * 1024));
	assert.equal(readdirSync(join(folder, "files")).length, 1);
	await desk.letters.discard(NADIE, id);
	assert.deepEqual(readdirSync(join(folder, "files")), []);
	assert.ok(existsSync(join(folder, "given")));
	await desk.letters.stop();
});

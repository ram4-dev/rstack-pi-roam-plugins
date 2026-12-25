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
import type { Written } from "../letters-store.ts";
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
		may: (address) => address === FROM || address === ALIAS,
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
const until = async (fn: () => boolean) => {
	for (let tries = 0; tries < 400; tries += 1) {
		if (fn()) return;
		await pause(10);
	}
	assert.fail(`never: ${fn}`);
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
				return post.keepSent(...args);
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
	await next.letters.send(NADIE, { ...seen, rev: 1, files, again: false, sure: false });
	assert.equal((await stateOf(next, one.id, "failed")).trouble, "files");
	await next.letters.detach(NADIE, one.id, files[0]!);
	await next.letters.send(NADIE, { ...seen, rev: 1, files: [], again: false, sure: false });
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

/** An address of the person's that isn't the account's own, and a server that says what its copy is from. */
const ALIAS = "hola@estudio.example";
const withAlias = (keeps: boolean) => {
	const { post, sent } = postOf();
	const kept = { from: undefined as string | undefined };
	return {
		...{ kept, sent },
		post: {
			...post,
			...{
				may: (owner: PersonId, _account: string, address: string) =>
					owner === NADIE && [FROM, ALIAS].includes(address),
			},
			...{ keeps: () => keeps, sentFrom: async () => kept.from },
			senders: () => [
				{ account: "a", address: FROM, name: "" },
				{ account: "a", address: ALIAS, name: "" },
			],
			original: async () => ({ ...(await post.original(NADIE, 1)), got: ALIAS }),
		},
	};
};
const answerTo = async ({ letters }: Desk) => {
	const { id, rev, account, from, to, subject, ...rest } = await letters.begin(NADIE, {
		...{ account: "a", message: 1, how: "answer" as const },
		...TONGUE,
	});
	const seen = { ...{ id, rev, account, from: from.address, to, cc: [], bcc: [], subject }, files: [], again: false };
	return { id, rest, seen: { ...seen, sure: false } };
};
it("asks before the first mail from an address nobody has proved, and learns from the copy that it was kept", async () => {
	const { post, kept } = withAlias(true);
	const desk = await open({ post });
	const one = await answerTo(desk);
	assert.deepEqual([one.seen.from, one.rest.stands, one.rest.main], [ALIAS, "new", FROM]);
	assert.deepEqual(await desk.letters.send(NADIE, one.seen), { kind: "unsure", main: FROM });
	await pause(120);
	assert.equal(smtp.got.length, 0);
	kept.from = ALIAS;
	assert.equal((await desk.letters.send(NADIE, { ...one.seen, sure: true })).kind, "queued");
	await until(() => desk.letters.senders(NADIE)[1]!.stands === "yes");
	assert.equal(desk.letters.lines(NADIE)[0]!.note, "");
	// From there on it goes without asking.
	const two = await answerTo(desk);
	assert.equal(two.rest.stands, "yes");
	assert.equal((await desk.letters.send(NADIE, two.seen)).kind, "queued");
	await desk.letters.stop();
});
it("says that it went out as another, and never offers that address as if it worked", async () => {
	const { post, kept } = withAlias(true);
	const desk = await open({ post });
	kept.from = FROM;
	const one = await answerTo(desk);
	await desk.letters.send(NADIE, { ...one.seen, sure: true });
	await until(() => desk.letters.lines(NADIE)[0]!.note === "swapped");
	const [line] = desk.letters.lines(NADIE);
	assert.deepEqual([line!.from, line!.went, line!.state], [ALIAS, FROM, "sent"]);
	await desk.letters.noticed(NADIE, one.id);
	assert.equal(desk.letters.lines(NADIE)[0]!.note, "");
	// From none, and not from the one it would show in its place.
	const two = await answerTo(desk);
	assert.deepEqual([two.seen.from, two.seen.account, two.rest.unfit], ["", "", ALIAS]);
	await assert.rejects(desk.letters.send(NADIE, two.seen));
	const chosen = { ...two.seen, account: "a", from: ALIAS };
	const again = await desk.letters.keep(NADIE, { ...chosen, body: "", quoted: true });
	assert.ok(again.kind === "kept");
	assert.equal((await desk.letters.send(NADIE, { ...chosen, rev: again.rev })).kind, "unsure");
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("says no more than it knows where there is no copy to look at, and that takes back no refusal", async () => {
	const { post } = withAlias(false);
	const desk = await open({ post: { ...post, keepSent: async () => undefined } });
	const stands = () => desk.letters.senders(NADIE)[1]!.stands;
	const one = await answerTo(desk);
	await desk.letters.send(NADIE, { ...one.seen, sure: true });
	await until(() => stands() === "taken");
	const two = await answerTo(desk);
	smtp.state.says = { on: /^MAIL/, line: "550 5.7.0 From address is not one of your addresses" };
	await desk.letters.send(NADIE, two.seen);
	await stateOf(desk, two.id, "failed");
	assert.equal(stands(), "no");
	smtp.state.says = undefined;
	assert.equal((await desk.letters.send(NADIE, two.seen)).kind, "unsure");
	await desk.letters.send(NADIE, { ...two.seen, sure: true });
	await until(() => desk.letters.lines(NADIE).every(({ copied }) => copied));
	assert.equal(stands(), "no");
	await desk.letters.stop();
});

it("sends no second one when the first turns up while it waits, and says so", async () => {
	const { post, sent } = postOf();
	const desk = await open({ post, pace: { ...QUICK, undo: 150, look: [60_000] } });
	const { id, seen } = await draft(desk.letters);
	smtp.state.cut = "after";
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "unknown");
	assert.equal((await desk.letters.send(NADIE, { ...seen, again: true })).kind, "queued");
	sent.set(desk.keep.read()[0]!.msgid, []);
	await stateOf(desk, id, "sent");
	await pause(200);
	assert.equal(desk.letters.lines(NADIE)[0]!.note, "found");
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("a look already under way when it is sent again stops the second one too", async () => {
	const { post } = postOf();
	const asked = Promise.withResolvers<string>();
	const looks: number[] = [];
	const desk = await open({
		post: { ...post, sentFrom: () => (looks.push(1) === 1 ? asked.promise : new Promise(() => undefined)) },
		pace: { ...QUICK, look: [1, 60_000], ask: 400 },
	});
	const { id, seen } = await draft(desk.letters);
	smtp.state.cut = "after";
	await desk.letters.send(NADIE, seen);
	await until(() => looks.length === 1);
	await desk.letters.send(NADIE, { ...seen, again: true });
	asked.resolve(FROM);
	await stateOf(desk, id, "sent");
	await pause(600);
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("goes on when the clock is put back", async () => {
	const desk = await open({ pace: { ...QUICK, patience: 300 } });
	const { id, seen } = await draft(desk.letters);
	smtp.state.silent = true;
	await desk.letters.send(NADIE, seen);
	await until(() => smtp.got.length === 1);
	const real = Date.now;
	Date.now = () => real() - 3_600_000;
	try {
		let turns = 0;
		const beat = setInterval(() => {
			turns += 1;
		}, 10);
		await pause(600);
		clearInterval(beat);
		assert.ok(turns > 20, `Pi answered ${turns} times`);
		assert.equal(desk.letters.letter(NADIE, id)?.state, "unknown");
	} finally {
		Date.now = real;
	}
	await desk.letters.stop();
});
for (const [when, state, took] of [
	["queued", "failed", 0],
	["given", "failed", 0],
	["accepted", "sent", 1],
	["refused", "failed", 0],
] as const)
	it(`puts itself right when the store fails once it is ${when}`, async () => {
		const { post } = postOf();
		let broken = false;
		const keep = keepIn(folder);
		const failing = {
			...keep,
			swap: async (...args: Parameters<typeof keep.swap>) => {
				if (broken) throw new Error("disk full");
				return keep.swap(...args);
			},
			one: async (id: string) => {
				if (broken) throw new Error("disk full");
				return keep.one(id);
			},
		};
		setWorld({
			...{ ca: certs.ca, route: { "smtp.mail.me.com:587": { address: "127.0.0.1", port: smtp.port } } },
			step: (step) => {
				if (step === when) broken = true;
			},
		});
		const desk = await open({ post, keep: failing });
		const { id, seen } = await draft(desk.letters);
		if (when === "refused") smtp.state.says = { on: /^RCPT/, line: "550 5.1.1 no" };
		await desk.letters.send(NADIE, seen);
		if (when === "refused") {
			await until(() => desk.letters.letter(NADIE, id)?.state === "sending");
			broken = true;
		}
		await pause(300);
		broken = false;
		const now = await stateOf(desk, id, state);
		if (state === "failed" && when !== "refused") assert.equal(now.trouble, "store");
		assert.equal(keep.read()[0]!.state, state);
		await pause(200);
		assert.equal(smtp.got.length, took);
		// And it can be gone on with.
		smtp.state.says = undefined;
		setWorld({ ca: certs.ca, route: { "smtp.mail.me.com:587": { address: "127.0.0.1", port: smtp.port } } });
		if (state === "failed") {
			assert.equal((await desk.letters.send(NADIE, seen)).kind, "queued");
			await stateOf(desk, id, "sent");
		}
		assert.equal(smtp.got.length, 1);
		await desk.letters.stop();
	});
it("doesn't go when it was taken back and the store couldn't write it, nor when sending it couldn't be kept", async () => {
	const keep = keepIn(folder);
	let broken: "no" | "lost" | "down" = "no";
	const desk = await open({
		pace: { ...QUICK, undo: 120 },
		keep: {
			...keep,
			swap: async (was, row) => {
				if (broken === "down") throw new Error("down");
				const done = await keep.swap(was, row);
				// Kept, and the word of it lost.
				if (broken === "lost") throw new Error("lost");
				return done;
			},
		},
	});
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	broken = "down";
	assert.equal(await desk.letters.unsend(NADIE, id), true);
	await pause(200);
	broken = "no";
	await stateOf(desk, id, "draft");
	broken = "lost";
	await assert.rejects(desk.letters.send(NADIE, seen), (error: { trouble?: string }) => error.trouble === "store");
	broken = "no";
	await pause(300);
	assert.equal(keep.read()[0]!.state, "draft");
	assert.equal(smtp.got.length, 0);
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	assert.equal(smtp.got.length, 1);
	await desk.letters.stop();
});
it("keeps its words, however old, while its copy isn't among the sent", async () => {
	const { post } = postOf();
	const away = { ...post, keepSent: async () => Promise.reject(new Error("no hay línea")) };
	const desk = await open({ post: away });
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	await desk.letters.stop();
	const month = 40 * 24 * 3_600_000;
	const old = (row: Written) => ({ ...row, changed: row.changed - month, at: row.at - month });
	keepIn(folder).write(keepIn(folder).read().map(old));
	const next = await open({ post });
	assert.equal(next.letters.lines(NADIE)[0]!.copied, false);
	await until(() => next.letters.lines(NADIE).length === 0 || next.letters.lines(NADIE)[0]!.copied);
	await next.letters.stop();
	keepIn(folder).write(keepIn(folder).read().map(old));
	const last = await open();
	assert.deepEqual(keepIn(folder).read(), [], "copied, it goes");
	await last.letters.stop();
});
it("answers the message a draft was written for, or none", async () => {
	const { post } = postOf();
	const desk = await open({
		post: { ...post, named: (_owner, _account, { key }) => (key === "<o@x.example>" ? 7 : undefined) },
	});
	const ask = { account: "a", how: "answer" as const, text: "Hola", ...TONGUE };
	const letter = await desk.letters.begin(NADIE, { ...ask, of: { thread: "t", key: "<o@x.example>" } });
	assert.equal(letter.to[0]!.address, "ana@x.example");
	await assert.rejects(desk.letters.begin(NADIE, { ...ask, of: { thread: "t", key: "<otro@x.example>" } }));
	await desk.letters.stop();
});

it("lets go of what it says of a copy that isn't there, and of all of it with its account", async () => {
	const { post } = postOf();
	const gone = { main: FROM };
	const away = {
		...post,
		...{ main: () => gone.main, keepSent: async () => Promise.reject(new Error("no hay línea")) },
	};
	const desk = await open({ post: away });
	const { id, seen } = await draft(desk.letters);
	await desk.letters.send(NADIE, seen);
	await stateOf(desk, id, "sent");
	assert.equal(desk.letters.lines(NADIE).length, 1);
	await desk.letters.noticed(NADIE, id);
	assert.deepEqual(desk.letters.lines(NADIE), []);
	assert.notEqual(keepIn(folder).read()[0]!.mail.body, "", "its words stay");
	// Also after a restart; and with the account, all of it goes.
	await desk.letters.stop();
	const next = await open({ post: away });
	assert.deepEqual(next.letters.lines(NADIE), []);
	const other = await draft(next.letters);
	const kept = await draft(next.letters);
	await next.letters.send(NADIE, other.seen);
	await stateOf(next, other.id, "sent");
	await next.letters.left("a");
	assert.deepEqual(
		keepIn(folder)
			.read()
			.map(({ id }) => id),
		[kept.id],
		"what is being written stays",
	);
	// Taken away as Pi was cut: found so when it starts.
	await next.letters.send(NADIE, kept.seen);
	await stateOf(next, kept.id, "sent");
	await next.letters.stop();
	gone.main = "";
	const last = await open({ post: away });
	assert.deepEqual(keepIn(folder).read(), []);
	await last.letters.stop();
});
it("puts itself right after several failures of the store, one on another", async () => {
	const keep = keepIn(folder);
	/** For each write to come: `lost`, kept without a word of it; `down`, not kept. */
	const next: ("lost" | "down")[] = [];
	let down = false;
	const desk = await open({
		pace: { ...QUICK, undo: 60, mend: 80 },
		keep: {
			...keep,
			one: async (id) => {
				if (down) throw new Error("down");
				return keep.one(id);
			},
			swap: async (was, row) => {
				const how = down ? "down" : next.shift();
				if (how === "down") throw new Error("down");
				const done = await keep.swap(was, row);
				if (how === "lost") throw new Error("lost");
				return done;
			},
		},
	});
	const fails = (error: { trouble?: string }) => error.trouble === "store";
	// Sent twice in a row: the first was kept without anybody knowing, the second not.
	const one = await draft(desk.letters);
	next.push("lost");
	await assert.rejects(desk.letters.send(NADIE, one.seen), fails);
	down = true;
	await assert.rejects(desk.letters.send(NADIE, one.seen), fails);
	await pause(200);
	down = false;
	await until(() => keep.read().find(({ id }) => id === one.id)!.state === "draft");
	// Its time came and that was kept without a word of it; then nothing is, for a while.
	const two = await draft(desk.letters);
	assert.equal((await desk.letters.send(NADIE, two.seen)).kind, "queued");
	next.push("lost");
	await until(() => next.length === 0);
	down = true;
	await desk.letters.unsend(NADIE, two.id);
	await pause(250);
	await desk.letters.unsend(NADIE, two.id);
	down = false;
	await until(() => keep.read().find(({ id }) => id === two.id)!.state === "failed");
	assert.equal(desk.letters.letter(NADIE, two.id)?.trouble, "store");
	assert.equal(smtp.got.length, 0);
	// Both go on, each once.
	for (const { id, seen } of [one, two]) {
		assert.equal((await desk.letters.send(NADIE, seen)).kind, "queued");
		await stateOf(desk, id, "sent");
	}
	assert.equal(smtp.got.length, 2);
	await desk.letters.stop();
});

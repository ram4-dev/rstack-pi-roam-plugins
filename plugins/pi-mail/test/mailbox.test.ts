// The copy and the acts against a mail server with faults: cuts, new numbers, two programs at once, poor servers.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { Index, LIMITS, type Row } from "../index-db.ts";
import { type Login, Mailbox, type Pace } from "../mailbox.ts";
import { setWorld } from "../network.ts";
import { certificates, type ImapServer, imapServer, type Mail, mail } from "./imap-server.ts";

const certs = certificates("imap.prueba.example");
const PACE = { first: 30, most: 60, slow: 30, rest: 0 };
const { inbox, folder } = LIMITS;
after(() => {
	setWorld(undefined);
	Object.assign(LIMITS, { inbox, folder });
});

type Options = {
	gmail?: boolean;
	capabilities?: string[];
	pace?: Pace;
	login?: () => Promise<Login>;
	before?: (s: ImapServer) => void;
	users?: string[];
	user?: string;
};
async function start({
	gmail = false,
	capabilities,
	pace,
	login,
	before,
	users = ["nadie.de.prueba"],
	user,
}: Options = {}) {
	const server = await imapServer({
		...{ gmail, certs },
		...(capabilities === undefined ? {} : { capabilities }),
		...(user === undefined ? {} : { user }),
	});
	before?.(server);
	const heard: string[] = [];
	setWorld({
		...{ ca: certs.ca, heard: (error) => heard.push(String((error as Error).stack ?? error).slice(0, 600)) },
		route: { "imap.prueba.example:993": { address: "127.0.0.1", port: server.port } },
	});
	const at = mkdtempSync(join(tmpdir(), "mail-test-"));
	const index = new Index(at);
	const acc = index.account("a");
	const make = () =>
		new Mailbox({
			...{ index, acc, host: "imap.prueba.example", users, changed: () => undefined },
			...{ login: login ?? (async () => ({ pass: "secreto" })), turn: (fn) => fn(), pace: { ...PACE, ...pace } },
		});
	let box = make();
	box.start();
	const until = async (what: string, ready: () => boolean) => {
		for (let tries = 0; tries < 400; tries += 1) {
			if (ready()) return;
			await new Promise((resolve) => setTimeout(resolve, 15));
		}
		assert.fail(
			`never: ${what}; ${JSON.stringify(box.status)}\n${heard.slice(-2).join("\n")}\n${server.log.slice(-15).join("\n")}`,
		);
	};
	const role = (name: string) => index.folders(acc).find((each) => each.role === name || each.name === name)!;
	const list = (name: string): Row[] => (role(name) === undefined ? [] : index.list([role(name).id], 1_000));
	const subjects = (name: string) => list(name).map(({ subject }) => subject);
	const on = () =>
		until("connected and at rest", () => box.status.state === "on" && box.status.synced > 0 && !box.status.filling);
	return {
		...{ server, index, acc, until, role, list, subjects, on },
		box: () => box,
		move: (rows: readonly Row[], to: string, due = 0) => {
			const target = role(to);
			const batch = index.do(rows, "move", target.path, due, target.id);
			box.poke();
			return batch;
		},
		/** Pi stops, and starts again. */
		restart: async () => {
			await box.stop();
			box = make();
			box.start();
		},
		stop: () => box.stop(),
		quiet: () => until("nothing pending", () => index.nextDue(acc) === undefined),
		end: async () => {
			await box.stop();
			index.close();
			await server.close();
			rmSync(at, { recursive: true, force: true });
		},
	};
}
type World = Awaited<ReturnType<typeof start>>;
const using = (options: Options, fn: (w: World) => Promise<void>) => async (): Promise<void> => {
	const w = await start(options);
	try {
		await fn(w);
	} finally {
		await w.end();
	}
};
const three = (s: ImapServer) => {
	for (const each of ["uno", "dos", "tres"]) s.arrive(mail("Ana <ana@x.example>", each));
};
/** Every message of the server, by folder. */
const there = (s: ImapServer) =>
	Object.fromEntries(
		s.boxes
			.filter(({ mails }) => mails.length > 0)
			.map(({ name, mails }) => [
				name,
				mails
					.filter(({ flags }) => !flags.has("\\Deleted"))
					.map(({ raw }) => /Subject: (.*)/.exec(raw)![1]!.trim()),
			]),
	);

it(
	"copies the inbox, then follows it live",
	using({ before: three }, async (w) => {
		await w.until("three", () => w.list("inbox").length === 3);
		await w.until("their first words", () => w.list("inbox").every(({ start }) => start === "Hola"));
		w.server.arrive(mail("Bruno <b@x.example>", "cuatro"));
		await w.until("the new one", () => w.list("inbox").length === 4);
		const inboxOf = w.server.box("INBOX")!;
		inboxOf.mails[0]!.flags.add("\\Seen");
		w.server.touch(inboxOf.mails[0]!, "INBOX");
		await w.until("read elsewhere", () => w.list("inbox").some(({ seen }) => seen === 1));
		w.server.leave(inboxOf, inboxOf.mails[1]!);
		w.server.tell(inboxOf);
		await w.until("taken elsewhere", () => !w.subjects("inbox").includes("dos"));
	}),
);

it("goes on with the first copy where a cut left it, with no hole", async () => {
	Object.assign(LIMITS, { inbox: 900 });
	try {
		await using(
			{
				before: (s) => {
					for (let at = 0; at < 1_000; at += 1) s.arrive(mail("A <a@x.example>", `n${at}`));
				},
				pace: { rest: 5 },
			},
			async (w) => {
				await w.until("a part", () => w.index.count(w.role("inbox")?.id ?? 0) >= 400);
				w.server.cutAll();
				await w.until("another part", () => w.index.count(w.role("inbox").id) >= 600);
				await w.restart();
				await w.until("the newest 900", () => w.index.count(w.role("inbox").id) === 900);
				const uids = [...w.index.uids(w.role("inbox").id).keys()].sort((a, b) => a - b);
				assert.deepEqual([uids[0], uids.at(-1), uids.length], [101, 1_000, 900]);
			},
		)();
	} finally {
		Object.assign(LIMITS, { inbox });
	}
});

const PLAIN = ["IDLE", "UIDPLUS", "SPECIAL-USE"];
const POOR = ["SPECIAL-USE"];
for (const [name, capabilities] of [
	["with MOVE", undefined],
	["with COPY and UIDPLUS", PLAIN],
	["with neither", POOR],
] as const)
	for (const when of ["before", "after"] as const)
		for (const on of [/^UID MOVE/, /^UID COPY/, /^UID STORE/, /^UID EXPUNGE/])
			it(
				`moves once and loses nothing, cut ${when} ${on.source.slice(5)} (${name})`,
				using(
					{ before: three, ...(capabilities === undefined ? {} : { capabilities: [...capabilities] }) },
					async (w) => {
						await w.on();
						await w.until("three", () => w.list("inbox").length === 3);
						w.server.state.cut = { on, when };
						w.move([w.list("inbox").find(({ subject }) => subject === "dos")!], "trash");
						assert.deepEqual(w.subjects("inbox").sort(), ["tres", "uno"], "it leaves the list at once");
						await w.quiet();
						await w.on();
						const { INBOX, Trash } = there(w.server);
						assert.deepEqual([INBOX, Trash], [["uno", "tres"], ["dos"]]);
						await w.until("the copy says the same", () => w.subjects("inbox").length === 2);
						assert.equal(w.box().status.refused, 0);
					},
				),
			);

it(
	"never takes what another program marked, without UIDPLUS",
	using({ before: three, capabilities: POOR }, async (w) => {
		await w.until("three", () => w.list("inbox").length === 3);
		w.server.box("INBOX")!.mails[0]!.flags.add("\\Deleted");
		w.move([w.list("inbox").find(({ subject }) => subject === "dos")!], "trash");
		await w.quiet();
		assert.equal(w.server.box("INBOX")!.mails.length, 3, "nothing is expunged");
		assert.ok(!w.server.log.some((each) => /EXPUNGE|^CLOSE/.test(each)));
		await w.until("hidden here", () => w.subjects("inbox").join() === "tres");
	}),
);

it(
	"keeps what is done offline, over a restart, and does it once",
	using({ before: three }, async (w) => {
		await w.on();
		await w.until("three", () => w.list("inbox").length === 3);
		await w.stop();
		const [row] = w.list("inbox");
		w.index.do([row!], "seen", "", 0);
		w.index.do([row!], "flag", "", 0);
		w.move([row!], "trash");
		assert.equal(there(w.server).Trash, undefined);
		await w.restart();
		await w.quiet();
		const [moved] = w.server.box("Trash")!.mails;
		assert.deepEqual([...moved!.flags].sort(), ["\\Flagged", "\\Seen"]);
		assert.equal(w.server.box("INBOX")!.mails.length, 2);
	}),
);

it(
	"undoes what hasn't been told, and says when it is late",
	using({ before: three }, async (w) => {
		await w.on();
		await w.until("three", () => w.list("inbox").length === 3);
		const [row] = w.list("inbox");
		const batch = w.move([row!], "trash", Date.now() + 60_000);
		assert.equal(w.list("inbox").length, 2);
		assert.equal(w.index.undo(w.acc, batch, row!.thread), true);
		assert.equal(w.list("inbox").length, 3);
		assert.equal(w.server.box("INBOX")!.mails.length, 3);
		const late = w.move([row!], "trash");
		await w.quiet();
		assert.equal(w.index.undo(w.acc, late, row!.thread), false);
	}),
);

it(
	"finds the message by its name when the numbers are given anew, never another",
	using({ before: three }, async (w) => {
		await w.on();
		await w.until("three", () => w.list("inbox").length === 3);
		await w.stop();
		w.move([w.list("inbox").find(({ subject }) => subject === "uno")!], "trash");
		// Rebuilt: the same numbers, on other messages.
		const box = w.server.box("INBOX")!;
		box.validity += 100;
		box.mails.reverse();
		for (const [at, each] of box.mails.entries()) each.uid = at + 1;
		await w.restart();
		await w.quiet();
		await w.on();
		const { INBOX, Trash } = there(w.server);
		assert.deepEqual([INBOX!.sort(), Trash], [["dos", "tres"], ["uno"]]);
		await w.until("a new copy", () => w.subjects("inbox").sort().join() === "dos,tres");
	}),
);

it(
	"leaves in peace what another program moved first",
	using({ before: three }, async (w) => {
		await w.on();
		await w.until("three", () => w.list("inbox").length === 3);
		const row = w.list("inbox").find(({ subject }) => subject === "dos")!;
		w.move([row], "trash", Date.now() + 300);
		const box = w.server.box("INBOX")!;
		const each = box.mails.find(({ raw }) => raw.includes("dos"))!;
		w.server.enter(w.server.box("Junk")!, each);
		w.server.leave(box, each);
		w.server.tell(box);
		await w.quiet();
		await w.on();
		const { Trash, Junk } = there(w.server);
		assert.deepEqual([Trash, Junk], [undefined, ["dos"]]);
	}),
);

it("is two at once on one account", async () => {
	const w = await start({ before: three });
	const at = mkdtempSync(join(tmpdir(), "mail-test-"));
	const index = new Index(at);
	const acc = index.account("a");
	const other = new Mailbox({
		...{ index, acc, host: "imap.prueba.example", users: ["nadie.de.prueba"], changed: () => undefined },
		...{ login: async () => ({ pass: "secreto" }), turn: (fn) => fn(), pace: PACE },
	});
	other.start();
	try {
		await w.on();
		const theirs = () => {
			const inboxOf = index.folders(acc).find(({ role }) => role === "inbox");
			return inboxOf === undefined ? [] : index.list([inboxOf.id], 10);
		};
		await w.until("both", () => theirs().length === 3 && w.list("inbox").length === 3);
		const name = ({ subject }: Row) => subject === "dos";
		const trash = index.folders(acc).find(({ role }) => role === "trash")!;
		w.move([w.list("inbox").find(name)!], "trash");
		index.do([theirs().find(name)!], "move", trash.path, 0, trash.id);
		other.poke();
		await w.until("both done", () => index.nextDue(acc) === undefined && w.index.nextDue(w.acc) === undefined);
		assert.deepEqual(there(w.server).Trash, ["dos"]);
		assert.equal(there(w.server).INBOX!.length, 2);
		w.index.do([w.list("inbox")[0]!], "seen", "", 0);
		w.box().poke();
		await w.until("one sees the other's", () => theirs().some(({ seen }) => seen === 1));
	} finally {
		await other.stop();
		index.close();
		rmSync(at, { recursive: true, force: true });
		await w.end();
	}
});

it(
	"shows a refused act as it was, and says so",
	using({ before: three, pace: { tries: 1 } }, async (w) => {
		await w.on();
		await w.until("three", () => w.list("inbox").length === 3);
		w.server.state.no = /^UID MOVE/;
		w.move([w.list("inbox")[0]!], "trash");
		assert.equal(w.list("inbox").length, 2);
		await w.until("it is back", () => w.list("inbox").length === 3 && w.box().status.refused === 1);
	}),
);

const gmailLogin = { gmail: true, login: async () => ({ accessToken: "t", expires: Date.now() + 3_600_000 }) };
it(
	"follows Gmail's labels: archived is what is in no inbox",
	using(
		{
			...gmailLogin,
			before: (s) => {
				s.state.tokens.add("t");
				three(s);
				s.arrive(mail("Nadie <nadie.de.prueba@prueba.example>", "enviado"), "[Gmail]/Sent Mail", ["\\Seen"]);
				s.arrive(mail("Ana <a@x.example>", "viejo"), "[Gmail]/All Mail");
			},
		},
		async (w) => {
			await w.on();
			await w.until("all of them", () => w.list("inbox").length === 3 && w.subjects("all").join() === "viejo");
			const row = w.list("inbox").find(({ subject }) => subject === "dos")!;
			w.index.do([row], "label", "Código", 0);
			w.box().poke();
			await w.quiet();
			assert.deepEqual([...w.server.box("INBOX")!.mails[1]!.labels].sort(), ["Código", "\\Inbox"]);
			w.move([row], "all");
			await w.quiet();
			assert.equal(w.server.box("INBOX")!.mails.length, 2);
			assert.equal(w.server.box("[Gmail]/All Mail")!.mails.length, 5, "archived, not erased");
			await w.until("archived here", () => w.subjects("all").sort().join() === "dos,viejo");
			w.move([w.list("inbox")[0]!], "trash");
			await w.until("in the trash", () => w.server.box("[Gmail]/Trash")!.mails.length === 1);
		},
	),
);

for (const [name, change, trouble] of [
	["a refused password", (s: ImapServer) => void Object.assign(s.state, { pass: "otra" }), "password"],
	[
		"IMAP turned off",
		(s: ImapServer) =>
			void Object.assign(s.state, {
				refuse: "[ALERT] Your account is not enabled for IMAP use. Please visit your settings.",
			}),
		"imapOff",
	],
] as const)
	it(
		`stops at ${name}, and doesn't insist`,
		using({ before: change }, async (w) => {
			await w.until("it says why", () => w.box().status.trouble === trouble);
			assert.equal(w.box().status.state, "stopped");
			const { sessions } = w.server.state;
			await new Promise((resolve) => setTimeout(resolve, 400));
			assert.equal(w.server.state.sessions, sessions);
		}),
	);

const REFUSED = "NO [AUTHENTICATIONFAILED] Authentication Failed";
/** What each name gets at a server that greets as Apple's, and what is told of it. */
for (const [name, short, full, tries, trouble] of [
	["is let in by the name", undefined, REFUSED, ["nadie.de.prueba"], undefined],
	["goes on to the address when the name is refused", REFUSED, undefined, ["nadie.de.prueba", "full"], undefined],
	["goes on to it when refused with no code", "NO no", undefined, ["nadie.de.prueba", "full"], undefined],
	[
		"goes on to it when refused as a bad command",
		"BAD [AUTHENTICATIONFAILED] x",
		undefined,
		["nadie.de.prueba", "full"],
		undefined,
	],
	["goes on to it when the door is slammed", "BYE", undefined, ["nadie.de.prueba", "full"], undefined],
	["goes on to it when the service fails", "NO [UNAVAILABLE] x", undefined, ["nadie.de.prueba", "full"], undefined],
	["says it was refused twice", REFUSED, REFUSED, ["nadie.de.prueba", "full"], "password"],
	[
		"says the service fails, and not that it was refused",
		REFUSED,
		"NO [UNAVAILABLE] x",
		["nadie.de.prueba", "full"],
		"unavailable",
	],
	["doesn't insist after too many tries", "NO [LIMIT] x", undefined, ["nadie.de.prueba"], "tooMany"],
] as const)
	it(`at Apple's, ${name}`, async () => {
		const { connect } = await import("../mailbox.ts");
		const { triesOf, troubleOf } = await import("../trouble.ts");
		const server = await imapServer({ certs, like: "apple", pass: "abcd-efgh-ijkl-mnop" });
		setWorld({ ca: certs.ca, route: { "imap.prueba.example:993": { address: "127.0.0.1", port: server.port } } });
		server.state.signIn = (who) => (who.includes("@") ? full : short);
		try {
			const got = await connect({
				...{ host: "imap.prueba.example", users: ["nadie.de.prueba", "nadie.de.prueba@icloud.com"] },
				login: async () => ({ pass: "abcd-efgh-ijkl-mnop" }),
			}).then(
				({ client, user }) => {
					client.close();
					return { user };
				},
				(error: unknown) => ({ trouble: troubleOf(error), tries: triesOf(error) }),
			);
			const names = tries.map((each) => (each === "full" ? "nadie.de.prueba@icloud.com" : each));
			assert.deepEqual(
				server.state.tried,
				names.map((each) => `${each} abcd-efgh-ijkl-mnop`),
			);
			assert.ok(
				server.log.every((each) => !/^LOGIN/.test(each)),
				"by AUTHENTICATE PLAIN, as it offers",
			);
			if ("user" in got) assert.deepEqual([got.user, trouble], [names.at(-1), undefined]);
			else {
				assert.equal(got.trouble, trouble);
				assert.equal(got.tries.length, tries.length);
			}
		} finally {
			await server.close();
		}
	});

it("says what is wrong with the way there", async () => {
	const { connect } = await import("../mailbox.ts");
	const { troubleOf } = await import("../trouble.ts");
	const server = await imapServer({ certs });
	const nobody = certificates("imap.prueba.example");
	const login = async () => ({ pass: "secreto" });
	const why = (host: string) =>
		connect({ host, users: ["nadie.de.prueba"], login }).then(
			({ client }) => {
				client.close();
				return "nothing";
			},
			(error: unknown) => troubleOf(error),
		);
	const route = (port: number) => ({ address: "127.0.0.1", port });
	try {
		setWorld({ ca: nobody.ca, route: { "imap.prueba.example:993": route(server.port) } });
		assert.equal(await why("imap.prueba.example"), "certificate", "by nobody known");
		setWorld({ ca: certs.ca, route: { "otro.example:993": route(server.port), "nadie.example:993": route(1) } });
		assert.equal(await why("otro.example"), "certificate", "for another name");
		assert.equal(await why("nadie.example"), "refused");
		assert.equal(await why("noexiste.example"), "host");
		setWorld(undefined);
		for (const host of ["localhost", "127.0.0.1", "192.168.1.1", "router.local", "imap.x.example:22", "a/b"])
			assert.equal(await why(host), "host", host);
	} finally {
		await server.close();
	}
});

it("stops, whatever it was doing", async () => {
	for (let at = 0; at < 60; at += 1) {
		const w = await start({
			...gmailLogin,
			before: (s) => {
				s.state.tokens.add("t");
				three(s);
			},
		});
		if (at % 3 === 0) await w.until("some", () => w.list("inbox").length === 3);
		if (at % 6 === 0) w.move([w.list("inbox")[0]!], "trash");
		await new Promise((resolve) => setTimeout(resolve, Math.random() * (at % 2 === 0 ? 150 : 3_000)));
		const { promise, resolve } = Promise.withResolvers<string>();
		const timer = setTimeout(() => resolve("stuck"), 5_000);
		const ended = await Promise.race([w.end().then(() => "ended"), promise]);
		clearTimeout(timer);
		assert.equal(ended, "ended", `${at}: ${w.server.log.slice(-4).join(" | ")}`);
	}
});

/** Three that somebody else sent before, and a server that answers a search with some of them. */
const OTHERS = {
	one: (all: readonly Mail[]) => all.slice(-1),
	several: (all: readonly Mail[]) => [...all],
	none: () => [],
};
const sentBefore = (s: ImapServer) => {
	for (const each of ["uno", "dos", "tres"]) s.arrive(mail("Otra <otra.persona@x.example>", each), "Sent", ["\\Seen"]);
};
for (const [what, finds] of Object.entries(OTHERS))
	it(
		`takes no other mail for the one that went, answered ${what}`,
		using({ before: sentBefore }, async ({ server, box, on }) => {
			await on();
			const msgid = "<mio@estudio.example>";
			const raw = Buffer.from(
				`From: hola@estudio.example\r\nTo: a@x.example\r\nSubject: mio\r\nMessage-ID: ${msgid}\r\nX-Pi-Own-Copy: 1\r\n\r\nHola`,
			);
			server.state.finds = finds;
			assert.equal(await box().sentFrom(msgid), undefined);
			// Nor does another one stand for its copy.
			assert.equal(await box().keepSent(msgid, raw, Date.now()), undefined);
			assert.deepEqual(there(server).Sent, ["uno", "dos", "tres", "mio"]);
			// It, among others, is the one that counts; and one that the server kept says how it went.
			server.state.finds = OTHERS.several;
			assert.equal(await box().keepSent(msgid, raw, Date.now()), undefined);
			assert.equal(there(server).Sent!.length, 4, "once");
			server.arrive(
				raw
					.toString()
					.replace("hola@", "principal@")
					.replace(/X-Pi.*\r\n/, ""),
				"Sent",
			);
			server.arrive(mail("Otra <otra.persona@x.example>", "cinco"), "Sent");
			server.cutAll();
			await on();
			for (let tries = 0; tries < 100; tries += 1) {
				if (
					(await box()
						.sentFrom(msgid)
						.catch(() => undefined)) === "principal@estudio.example"
				)
					return;
				await new Promise((resolve) => setTimeout(resolve, 20));
			}
			assert.fail("never found");
		}),
	);
for (const [what, finds] of Object.entries(OTHERS))
	it(
		`moves no other mail, nor believes it copied, answered ${what}`,
		using(
			{ capabilities: ["UIDPLUS"], before: three },
			async ({ server, index, acc, until, role, list, box, on }) => {
				await on();
				await until("three", () => list("inbox").length === 3);
				// The numbers are given anew: only its name says which it is.
				const target = role("trash");
				const row = list("inbox").find(({ subject }) => subject === "dos")!;
				server.state.finds = (all) => finds(all.filter(({ raw }) => !raw.includes("Subject: dos")));
				server.box("INBOX")!.validity += 100;
				const before = there(server);
				index.do([row], "move", target.path, 0, target.id);
				server.cutAll();
				box().poke();
				await until("settled", () => index.pending(acc, Number.MAX_SAFE_INTEGER) === undefined);
				assert.deepEqual(there(server), before);
			},
		),
	);
it(
	"copies again what a server says that is there and isn't, before it takes it from where it was",
	using({ capabilities: ["UIDPLUS"], before: three }, async ({ server, index, until, role, list, box, on }) => {
		await on();
		await until("three", () => list("inbox").length === 3);
		server.arrive(mail("Otra <o@x.example>", "ajeno"), "Trash");
		server.state.finds = OTHERS.several;
		server.state.cut = { on: /^UID COPY/, when: "before" };
		const row = list("inbox").find(({ subject }) => subject === "dos")!;
		index.do([row], "move", role("trash").path, 0, role("trash").id);
		box().poke();
		await until("moved", () => there(server).INBOX!.length === 2);
		assert.deepEqual(there(server).Trash, ["ajeno", "dos"]);
	}),
);

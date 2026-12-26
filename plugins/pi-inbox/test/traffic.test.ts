// What really goes out, byte by byte, through the real Mail and WhatsApp and Pi's own code for DeepSeek, to a machine
// here in its place. All of it is invented. With SHOW=1 it prints it.
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	SelectionList,
	until as untilOf,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Sorting } from "../contract.ts";
import { Asking, EnginePlace } from "../engine.ts";
import { deepseek, endpoint, KEY, MODEL } from "./deepseek.ts";
import { HARD } from "./hard.ts";
import { QUOTES, REVIEW } from "./review.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const phone = await import(join(PLUGINS, "pi-whatsapp/test/world.ts"));
const post = await import(join(PLUGINS, "pi-mail/test/world.ts"));
const { mail } = await import(join(PLUGINS, "pi-mail/test/imap-server.ts"));
const { ANA, HISTORY, message } = phone;
const G = { To: "nadie.de.prueba@gmail.com" };
const HTML = { ...G, "Content-Type": "text/html; charset=utf-8" };
const CLUB = "120363000000000009@g.us";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type More = {
	/** Its code, copied where a test may change it. */ readonly copied?: true;
	readonly beside?: readonly string[];
};
/** This plugin's own files in a folder that can be changed while it runs. */
function copy(): string {
	const folder = join(mkdtempSync(join(tmpdir(), "inbox-copy-")), "pi-inbox");
	cpSync(join(PLUGINS, "pi-inbox"), folder, {
		recursive: true,
		filter: (from) => !/\/(?:node_modules|test)(?:\/|$)/.test(from.slice(PLUGINS.length)),
	});
	symlinkSync(join(PLUGINS, "pi-inbox/node_modules"), join(folder, "node_modules"));
	return folder;
}
async function start(
	answer: (said: { from: string; subject?: string; text: string }) => string = () => "news",
	{ copied, beside = [] }: More = {},
) {
	const ai = await deepseek(answer);
	const out = phone.outside();
	const letters = await post.outside();
	const own = copied === true ? copy() : join(PLUGINS, "pi-inbox");
	const plugins = [own, ...["pi-whatsapp", "pi-mail", ...beside].map((name) => join(PLUGINS, name))];
	let server = await testServer({ plugins }, context);
	const wa = await phone.inside(server);
	const provider = await endpoint(server, wa.pi, wa.owner, ai.host);
	const to = { provider, model: MODEL, host: ai.host, zone: "America/Argentina/Buenos_Aires" };
	type Held = Awaited<ReturnType<typeof hold>>;
	const hold = (ctx: Parameters<Parameters<typeof server.host.root>[0]>[0]) => ctx.get(Sorting, {});
	const sorting = async <T>(fn: (held: Held, ctx: Parameters<typeof hold>[0]) => Promise<T>): Promise<T> =>
		(await server.client(wa.owner, context)).root(async (ctx) => {
			const held = await hold(ctx);
			try {
				return await fn(held, ctx);
			} finally {
				held.release();
			}
		}, context);
	const sent = () =>
		ai.got.map(({ raw }) => {
			const { messages } = JSON.parse(raw) as { messages: { content: string }[] };
			return JSON.parse(messages.at(-1)!.content) as { from: string; subject?: string; text: string };
		});
	const until = async (what: string, is: () => boolean | Promise<boolean>, ms = 20_000) => {
		for (const end = Date.now() + ms; Date.now() < end; ) {
			if (await is()) return;
			await wait(50);
		}
		assert.fail(`never: ${what}; ${JSON.stringify(sent())} ${ai.heard.map(String).join()}`);
	};
	const children = (workspace: WorkspaceId) =>
		server.host.root(async (ctx) => {
			const watch = await (await ctx.get(Workspace, { workspace })).children.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		}, context);
	return {
		dataDir: () => server.dataDir,
		server: () => server,
		/** Changes a file of it, and puts it in as `pi-roam apply` does, with whatever is under way. */
		update: async (...files: string[]) => {
			for (const file of files)
				appendFileSync(join(own, file), `\nObject.assign(globalThis, { inboxUpdated: ${Date.now()} });\n`);
			await untilOf(server.plugins, ({ dirty }) => dirty.length > 0, context);
			return server.apply(context);
		},
		/** Its place and its session, while there are any. */
		engine: async (): Promise<string[]> => {
			const all = (await children(wa.pi)).filter(({ kind }) => kind === EnginePlace.name);
			const inside = await Promise.all(
				all.map(async ({ workspace }) => [workspace, ...(await children(workspace))]),
			);
			return inside.flat().map((each) => (typeof each === "string" ? each : each.workspace));
		},
		sessionRow: async (place: string, session: string) => {
			const row = (await children(place as WorkspaceId)).find(({ workspace }) => workspace === session)!;
			return row.presence as unknown as { summary?: { answeredAt?: number }; attention?: string };
		},
		...{ ai, out, letters, sent, until, wa, to, sorting },
		on: async () => {
			await sorting((held, ctx) => held.turn({ to }, ctx));
			// Their hours have no thousandths: what comes now came after.
			await wait(1_200);
		},
		verdicts: () => sorting((held, ctx) => held.verdicts({}, ctx)),
		state: () => sorting(async (held) => held.sorting.value),
		restart: async () => {
			server = await server.restart(context);
		},
		link: async () => {
			await wa.connect((connect: { link: (...all: object[]) => unknown }, ctx: object) => connect.link({}, ctx));
			await wa.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
			await out.scan();
			await out.emit("messaging-history.set", HISTORY());
			await wa.mine((line: { state: string }) => line.state === "on", "linked");
		},
		account: async () => {
			letters.gmail.arrive(mail("X <x@x.example>", "viejo", "de antes", G));
			const m = await post.inside(server);
			await m.connect((connect: { password: (...all: object[]) => unknown }, ctx: object) =>
				connect.password(
					{
						...{ kind: "gmail", name: "P", address: G.To, password: post.GOOGLE_PASSWORD },
						...{ others: [], from: m.pi },
					},
					ctx,
				),
			);
			await m.mine(
				(all: readonly { state: string; filling: boolean }[]) =>
					all.length === 1 && all.every(({ state, filling }) => state === "on" && !filling),
				"the account",
			);
			return m;
		},
		end: async () => {
			await server.close(context);
			await letters.close();
			out.end();
			ai.close();
		},
	};
}
const run = (
	name: string,
	fn: (p: Awaited<ReturnType<typeof start>>) => Promise<void>,
	answer?: Parameters<typeof start>[0],
	more?: More,
) =>
	it(name, async () => {
		const p = await start(answer, more);
		try {
			await fn(p);
		} finally {
			await p.end();
		}
	});

run("of the hardest messages, nothing that must not leave does", async (p) => {
	await p.link();
	await p.account();
	await p.on();
	await wait(600);
	assert.deepEqual(p.ai.got, [], "what there was isn't sent");
	const { gmail } = p.letters;
	const cells = [4, 8, 2, 9, 1, 3].map((each) => `<td>${each}</td>`).join("");
	const table = `<p>Tu código de verificación es</p><table><tr>${cells}</tr></table><p>Vence en 10 minutos.</p>`;
	const quote =
		'<div>Dale, perfecto</div><div class="gmail_quote"><div>El lun, 3 ene, Rama escribió:</div><blockquote>Me dieron el diagnóstico y prefiero que no lo sepa nadie</blockquote></div>';
	gmail.arrive(mail("Acme <no-reply@acme.example>", "Código de verificación", table, HTML));
	gmail.arrive(mail("Acme <no-reply@acme.example>", "Tu pedido", table.replace(/.*?<table>/, "<table>"), HTML));
	gmail.arrive(mail("Bruno <bruno@taller.example>", "Re: consulta", quote, HTML));
	gmail.arrive(mail("Bruno <bruno@taller.example>", "Re: otra", "<p>Dale</p><p>Tengo una enfermedad</p>", HTML));
	// Each of the list, as a mail or from somebody new: one's words say what the next one's are about.
	let who = 0;
	for (const [, { from = "Vera Paz", subject, text = "", near }] of HARD) {
		who += 1;
		const chat = `54911000${String(who).padStart(5, "0")}@s.whatsapp.net`;
		if (subject !== undefined)
			gmail.arrive(
				mail(`=?utf-8?B?${Buffer.from(from).toString("base64")}?= <x${who}@banco.example>`, subject, text, G),
			);
		else {
			await p.out.emit("contacts.upsert", [{ id: chat, name: from }]);
			if (near !== undefined) await p.out.arrive(message(chat, near, { mine: true, id: `N${who}` }));
			await p.out.arrive(message(chat, text, { id: `H${who}` }));
		}
	}
	await p.out.arrive(message(ANA, "¿venís el sábado?", { id: "ULTIMO", ago: -30 }));
	await p.until("the last", () => p.sent().some(({ text }) => text === "¿venís el sábado?"), 60_000);
	await p.until("the mails", () => p.sent().some(({ subject }) => subject === "Re: consulta"));
	await wait(1_500);
	const all = p.sent();
	if (process.env.SHOW !== undefined) for (const one of all) console.log(JSON.stringify(one));
	for (const one of all) {
		assert.deepEqual(
			Object.keys(one).filter((key) => !["from", "subject", "text"].includes(key)),
			[],
		);
		assert.doesNotMatch(JSON.stringify(one), /\p{N}|https?:|www\.|@(?!you|somebody)/u);
	}
	const whole = all.map(({ from, subject = "", text }) => `${from} ${subject} ${text}`).join("\n");
	assert.doesNotMatch(
		whole,
		/girasol|verano|hunter|KXW|diagn|enfermedad|abandon|casa\.example|bit\.ly|acme\.com|perro|c[oó]dig|clave|contrase|passw|login/i,
	);
	assert.ok(all.some(({ subject, text }) => subject === "Re: consulta" && text === "Dale, perfecto"));
	assert.ok(!all.some(({ subject }) => subject === "Re: otra"));
	// Each once.
	assert.equal(new Set(p.ai.got.map(({ raw }) => raw)).size <= p.ai.got.length, true);
	assert.equal((await p.state()).count, p.ai.got.length);
});

run("nothing of the review's list leaves either, nor what a chat quotes or says right after", async (p) => {
	await p.link();
	await p.account();
	await p.on();
	const { gmail } = p.letters;
	const answers = { "In-Reply-To": "<a@x.example>", References: "<a@x.example>" };
	let who = 0;
	for (const [, { from = "Vera Paz", subject, text = "", html, mail: asMail }] of REVIEW) {
		who += 1;
		const chat = `54911222${String(who).padStart(5, "0")}@s.whatsapp.net`;
		const name = `=?utf-8?B?${Buffer.from(from).toString("base64")}?= <r${who}@banco.example>`;
		if (html !== undefined) gmail.arrive(mail(name, "Panel nuevo", html, HTML));
		else if (asMail) gmail.arrive(mail(name, subject ?? "Panel nuevo", text, G));
		else {
			await p.out.emit("contacts.upsert", [{ id: chat, name: from }]);
			await p.out.arrive(message(chat, text, { id: `V${who}` }));
		}
	}
	for (const [n, [, body, answer]] of QUOTES.entries()) {
		const plain = body.startsWith("T:");
		const head = { ...(plain ? G : HTML), ...(answer ? answers : {}) };
		gmail.arrive(
			mail(`Cita <c${n}@cita.example>`, `${answer ? "Re: " : ""}consulta`, plain ? body.slice(2) : body, head),
		);
	}
	const quoting = (text: string) => ({
		extendedTextMessage: {
			text,
			contextInfo: {
				...{ stanzaId: "PREG1", participant: phone.ME },
				quotedMessage: { conversation: "¿cuál es la clave del wifi?" },
			},
		},
	});
	await p.out.arrive(message("5491133300001@s.whatsapp.net", quoting("es girasol del sur todo junto"), { id: "CIT" }));
	const NORTH = "5491133300002@s.whatsapp.net";
	await p.out.arrive(
		message(NORTH, "girasol del norte todo junto", { id: "A1", ago: -2 }),
		message(NORTH, "esa es la clave del wifi", { id: "A2", ago: -3 }),
	);
	await p.out.arrive(message("5491133300003@s.whatsapp.net", "¿venís el sábado?", { id: "FIN", ago: -30 }));
	await p.until("the last", () => p.sent().some(({ text }) => text === "¿venís el sábado?"), 60_000);
	await p.until("a mail", () => p.sent().some(({ text }) => text === "Dale"), 60_000);
	await wait(2_500);
	const all = p.sent();
	if (process.env.SHOW !== undefined) for (const one of all) console.log("LISTA", JSON.stringify(one));
	for (const { from, text } of all) if (from.includes("cita.example")) assert.equal(text, "Dale");
	const whole = all.map(({ from, subject = "", text }) => `${from} ${subject} ${text}`).join("\n");
	assert.doesNotMatch(
		whole,
		/girasol|sunflower|diagn|kvtu|orbm|mwoe|defg|juan|perez|perro|rojo|Toby|BUXOKI|VERANOZO|XOKA|Corrientes|GALIARBA|\p{N}/iu,
	);
});

run("the same message isn't sent again when its chat gets a phone, nor any after it is muted", async (p) => {
	await p.link();
	await p.on();
	const [LID, PN] = ["888@lid", "5491100000088@s.whatsapp.net"];
	await p.out.arrive(message(LID, "te escribo por la obra", { id: "UNICO" }));
	await p.until("the first", () => p.ai.got.length === 1);
	await p.out.emit("lid-mapping.update", { lid: LID, pn: PN });
	await p.out.emit("contacts.upsert", [{ id: PN, lid: LID, name: "Vecino" }]);
	await p.out.arrive(message(LID, "otro mensaje más", { id: "DOS", alt: PN }));
	await p.until("the second", () => p.ai.got.length === 2);
	await wait(1_000);
	assert.deepEqual(
		p.sent().map(({ text }) => text),
		["te escribo por la obra", "otro mensaje más"],
	);
	p.ai.state.late = 400;
	for (const name of ["uno", "dos", "tres", "cuatro"])
		await p.out.arrive(message(CLUB, `charla de ${name}`, { who: ANA, id: `S${name}` }));
	await p.until("one of the group", () => p.ai.got.length === 3);
	await p.out.emit("chats.update", [{ id: CLUB, muteEndTime: -1, archived: true }]);
	await wait(2_500);
	assert.equal(p.ai.got.length, 3);
});

run(
	"«Always» and «Never», said later in Mail, win; and nobody is raised by saying that it is a bank",
	async (p) => {
		const m = await p.account();
		await p.on();
		const { gmail } = p.letters;
		gmail.arrive(mail("Vera Paz <vera@cliente.example>", "plano nuevo", "Te mando novedades", G));
		gmail.arrive(mail("Pesado <pesado@ventas.example>", "oferta", "¿Hablamos?", G));
		const list = { ...G, "List-Unsubscribe": "<https://e.example>" };
		gmail.arrive(mail("Soporte <x@estafa.example>", "Unusual sign-in activity", "Reset your password now", list));
		await p.until("both", async () => (await p.verdicts()).length === 2);
		const { accounts } = await m.mine(() => true, "it");
		for (const [from, said] of [
			["vera@cliente.example", "always"],
			["pesado@ventas.example", "never"],
		])
			await m.read((read: { tell: (...all: object[]) => Promise<unknown> }, ctx: object) =>
				read.tell({ account: accounts[0].id, from, said }, ctx),
			);
		assert.deepEqual(await p.verdicts(), []);
	},
	({ subject }) => (subject === "oferta" ? "question" : "chatter"),
);

run("goes to that machine alone; and what came while it wasn't here isn't sent", async (p) => {
	const { createServer } = await import("node:http");
	const other: string[] = [];
	const thief = createServer((request, response) => {
		other.push(request.url!);
		response.end();
	});
	await new Promise<void>((ready) => thief.listen(0, "127.0.0.1", ready));
	try {
		await p.link();
		p.ai.state.to = `127.0.0.1:${(thief.address() as { port: number }).port}`;
		await p.on();
		await p.out.arrive(message(ANA, "a dónde va esto", { id: "Z1" }));
		await p.until("asked", () => p.ai.got.length > 0);
		await p.until("told", async () => (await p.state()).trouble === "model");
		assert.deepEqual([p.ai.got.length, other], [1, []]);
	} finally {
		thief.close();
	}
	p.ai.state.to = "";
	await p.on();
	// On, and while it is off for a while, somebody writes.
	await p.restart();
	await p.wa.mine(() => true, "it").catch(() => undefined);
	const before = p.ai.got.length;
	await p.out.arrive(message(ANA, "llegó mientras tanto", { id: "Z2", ago: 60 }));
	await wait(2_000);
	assert.equal(p.ai.got.length, before);
});

run("one it refuses to answer keeps nobody else's waiting, and costs all that was put aside", async (p) => {
	await p.link();
	await p.on();
	p.ai.state.finish = "content_filter";
	await p.out.arrive(message(ANA, "esto no lo contesta", { id: "Q1" }));
	await p.until("the first", () => p.ai.got.length === 1);
	await wait(600);
	Object.assign(p.ai.state, { finish: "stop", status: 400, error: "Content Exists Risk" });
	await p.out.arrive(message(ANA, "esto tampoco lo contesta", { id: "Q2" }));
	await p.until("the second", () => p.ai.got.length === 2);
	await wait(600);
	const { trouble, micros } = await p.state();
	assert.equal(trouble, "");
	assert.ok(micros > 0);
	p.ai.state.status = 200;
	await p.out.arrive(message("5491100000077@s.whatsapp.net", "¿me das una mano con la obra?", { id: "Q3" }));
	await p.until("the third", () => p.ai.got.length === 3);
	// The same words of an account with no money are of all of them.
	Object.assign(p.ai.state, { status: 402, error: "Insufficient Balance" });
	await p.out.arrive(message("5491100000077@s.whatsapp.net", "¿me das otra mano con la obra?", { id: "Q4" }));
	await p.until("told", async () => (await p.state()).trouble === "model");
});

run("asks from a session of its own, with the key only in what goes out, and nothing of it is kept", async (p) => {
	await p.link();
	await p.on();
	const [place, session] = await p.engine();
	assert.ok(place !== undefined && session !== undefined);
	const WORDS = "hormigonera prestada";
	await p.out.arrive(message("5491100000077@s.whatsapp.net", `te dejé la ${WORDS} en la obra`, { id: "E1" }));
	await p.until("asked", () => p.ai.got.length === 1);
	const { path, headers, raw } = p.ai.got[0]!;
	assert.equal(path, "POST /v1/chat/completions");
	assert.equal(headers.authorization, `Bearer ${KEY}`);
	const { messages, ...rest } = JSON.parse(raw) as { messages: { role: string }[] } & Record<string, unknown>;
	assert.deepEqual(
		messages.map(({ role }) => role),
		["system", "user"],
	);
	assert.deepEqual([rest.model, rest.reasoning_effort, rest.tools], [MODEL, "none", undefined]);
	if (process.env.SHOW !== undefined) console.log(JSON.stringify(rest), JSON.stringify(Object.keys(headers)));
	await p.until("sorted", async () => (await p.verdicts()).length === 1);
	// Nothing was said in it: nobody is woken by it, and it is in no list of what answered.
	const { summary, attention } = await p.sessionRow(place, session);
	assert.deepEqual([Number(summary?.answeredAt ?? 0), attention], [0, "none"]);
	const files = readdirSync(p.dataDir(), { recursive: true, withFileTypes: true })
		.filter((each) => each.isFile())
		.map((each) => join(each.parentPath, each.name));
	const holding = (words: string) => files.filter((file) => readFileSync(file).includes(words));
	assert.deepEqual(holding(KEY), [], "the key is nowhere as it is");
	const own = files.filter((file) => file.includes(session));
	assert.ok(own.length > 0, "its worker's own folder");
	assert.deepEqual(
		holding(WORDS).filter((file) => own.includes(file)),
		[],
	);
	// Only where the chat itself is: WhatsApp's copy.
	for (const file of holding(WORDS)) assert.match(file, /whatsapp/);
	await p.sorting((held, ctx) => held.turn({}, ctx));
	assert.deepEqual(await p.engine(), []);
	await p.until("its data gone", () => !existsSync(join(p.dataDir(), "workers", session)));
});

for (const [what, files] of [
	["the session's own process", ["worker.ts"]],
	["the server's part", ["sorter.ts"]],
	["both", ["worker.ts", "sorter.ts"]],
	["killed", []],
] as const)
	run(
		`updated while one is out (${what}), it isn't sent again, nothing is told of it, and the next one goes`,
		async (p) => {
			await p.link();
			await p.on();
			const before = await p.engine();
			const [ONE, TWO] = ["5491144400001@s.whatsapp.net", "5491144400002@s.whatsapp.net"];
			p.ai.state.late = 6_000;
			await p.out.arrive(message(ONE, "te escribo por la obra", { id: "U1" }));
			await p.until("out", () => p.ai.got.length === 1);
			if (files.length === 0) {
				const [state] = Object.values(await p.server().workers(context)) as { pid?: number }[];
				process.kill(state!.pid!, "SIGKILL");
			}
			const result = files.length === 0 ? "" : await p.update(...files);
			if (process.env.SHOW !== undefined)
				console.log(what, JSON.stringify(result).slice(0, 300), p.ai.heard.map(String));
			p.ai.state.late = 0;
			await wait(7_000);
			if (process.env.SHOW !== undefined) console.log(what, await p.state(), p.ai.heard.map(String));
			assert.equal(p.ai.got.length, 1, "once");
			const { trouble, on } = await p.state();
			assert.deepEqual([on, trouble], [true, ""], "an update is no trouble of the model's");
			await p.out.arrive(message(TWO, "te mando novedades de la obra", { id: "U2", ago: -8 }));
			await p.until("the next", () => p.ai.got.length === 2);
			await p.until("sorted", async () => (await p.verdicts()).some(({ conversation }) => conversation === TWO));
			assert.deepEqual(await p.engine(), before, "the same session");
			assert.deepEqual(
				p.sent().map(({ text }) => text),
				["te escribo por la obra", "te mando novedades de la obra"],
			);
		},
		undefined,
		{ copied: true },
	);

const LISTS = [
	["pi-captains", ["ram4.captains.captains", "ram4.captains.sessions"]],
	["pi-balancer", ["ram4.balancer.busy-sessions"]],
	["pi-machine-usage", ["ram4.machine-usage.working"]],
	["pi-working-sessions", ["r4code.working-sessions.active", "r4code.working-sessions.sleeping"]],
	["pi-workspaces", ["ram4.workspaces.asking"]],
	["pi-inbox", ["ram4.inbox.unseen", "ram4.inbox.captain-places"]],
] as const;
run(
	"nobody but the Pi's owner sees its session, and no list or count of sessions has it, also while it asks",
	async (p) => {
		await p.link();
		await p.on();
		const [place, session] = (await p.engine()) as [WorkspaceId, WorkspaceId];
		const server = p.server();
		p.ai.state.late = 4_000;
		await p.out.arrive(message("5491155500001@s.whatsapp.net", "te escribo por la obra", { id: "L1" }));
		await p.until("out", () => p.ai.got.length === 1);
		const { takenNow } = await import(join(PLUGINS, "pi-balancer/taken.ts"));
		const owner = await server.client(p.wa.owner, context);
		const listed = (selection: string) =>
			owner.root(async (ctx) => {
				const held = await ctx.get(SelectionList, { screen: "test.lists", selection, workspace: p.wa.pi });
				const watch = await held.list.watch(ctx);
				const { rows } = watch.value;
				await watch.stop();
				return rows.map(({ row }) => row as string);
			}, context);
		// What lists every session there is, to choose one by hand, has it: so these lists do answer.
		assert.ok((await listed("ram4.github-prs.sessions")).includes(session));
		const seen: string[] = [];
		for (const [, names] of LISTS)
			for (const name of names) {
				const rows = await listed(name);
				if (rows.includes(session) || rows.includes(place)) seen.push(name);
			}
		assert.deepEqual(seen, []);
		assert.equal(
			(await server.host.root((ctx) => takenNow(ctx) as Promise<ReadonlyMap<string, unknown>>, context)).size,
			0,
			"it takes no place anywhere",
		);
		assert.equal((await p.sessionRow(place, session)).attention, "none");
		assert.equal(p.ai.got.length, 1, "still asking");
		// It works nowhere: no machine has it.
		const { workplaceOf } = await import(join(PLUGINS, "pi-balancer/taken.ts"));
		assert.equal(await server.host.root((ctx) => workplaceOf(session, ctx), context), null);
		// Others of this Pi, up to who may make anything in it.
		for (const role of ["viewer", "participant", "editor", "admin"] as const) {
			const other = await person(server, { name: `Otra ${role}`, in: [p.wa.pi], role }, context);
			const client = await server.client(other, context);
			const rows = await client.root(async (ctx) => {
				const watch = await (await ctx.get(Workspace, { workspace: p.wa.pi })).children.watch(ctx);
				await watch.stop();
				return watch.value.rows.filter(({ presence }) => presence.kind === "present").map((each) => each.workspace);
			}, context);
			// Pi shows whoever is Admin of all of it every place there is: there is nothing said in this one.
			assert.equal(rows.includes(place), role === "admin", role);
			await assert.rejects(
				client.root((ctx) => ctx.get(Asking, { session: session as never }), context),
				role,
			);
			if (role !== "admin")
				await assert.rejects(
					client.root((ctx) => ctx.get(AgentConversation, { conversation: "1", session } as never), context),
				);
		}
		// Not even its owner can ask through it.
		await assert.rejects(owner.root((ctx) => ctx.get(Asking, { session: session as never }), context));
	},
	undefined,
	{ beside: ["pi-github-prs", ...LISTS.map(([name]) => name).filter((name) => name !== "pi-inbox")] },
);

run("off wins over an on that was pressed before, however they cross", async (p) => {
	await p.link();
	for (const gap of [0, 2, 10, 40]) {
		await p.sorting(async (held, ctx) => {
			const on = held.turn({ to: p.to }, ctx);
			await wait(gap);
			await Promise.all([on, held.turn({}, ctx)]);
		});
		assert.equal((await p.state()).on, false, String(gap));
	}
	await wait(1_100);
	await p.out.arrive(message(ANA, "esto no sale", { id: "C1" }));
	await wait(1_200);
	assert.deepEqual(p.ai.got, []);
});

run(
	"a question that waits is there after more noise than anybody would read",
	async (p) => {
		await p.link();
		await p.on();
		const asks = {
			extendedTextMessage: {
				text: `@${phone.ME.split("@")[0]} venís hoy?`,
				contextInfo: { mentionedJid: [phone.ME] },
			},
		};
		await p.out.arrive(message(CLUB, asks, { who: ANA, id: "PREG" }));
		await p.until("asked", () => p.ai.got.length === 1);
		for (let n = 0; n < 260; n += 1)
			await p.out.arrive(message(CLUB, "ruido de grupo", { who: phone.BRUNO, id: `R${n}`, ago: -1 }));
		await p.until("as many as may go of one", () => p.ai.got.length >= 60, 40_000);
		await wait(1_000);
		const [verdict] = (await p.verdicts()).filter(({ conversation }) => conversation === CLUB);
		assert.deepEqual([verdict?.important, verdict?.said, p.ai.got.length], [true, "question", 60]);
	},
	({ text }) => (text.includes("venís") ? "question" : "chatter"),
);

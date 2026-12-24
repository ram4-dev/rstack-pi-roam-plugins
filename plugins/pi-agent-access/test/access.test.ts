// In a real Pi, with real sessions on a model that does as told: a person makes a reader; its agent reads and drafts,
// reaches nothing else, and nothing it wrote crosses to a captain by itself.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callerKey, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { TerminalToolsKind } from "@earendil-works/pi-roam/v1/terminals";
import {
	callAnswer,
	ids,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { CaptainPlace } from "../captains.ts";
import { AccessKind } from "../contract.ts";
import { inside, ROOT, type Root, SOURCE, source } from "./world.ts";

const CAPTAINS = fileURLToPath(new URL("../../pi-captains/", import.meta.url));
const T = "tools.ram4__agent_access__access__";
const SOPORTE = { source: "chat", scope: "soporte" };
const script = (code: string) => callAnswer("codemode", { code });
/** What each call came to, as one text. */
const tried = (calls: Readonly<Record<string, string>>) =>
	`const out = {}; ${Object.entries(calls)
		.map(
			([name, call]) =>
				`try { out.${name} = JSON.stringify(await ${call}) ?? "" } catch (e) { out.${name} = "no: " + e.message }`,
		)
		.join("; ")};`;

async function start() {
	let rama = "";
	const chat = source(() => rama);
	const server = await testServer({ plugins: [ROOT, SOURCE, CAPTAINS, TEST_MODEL_PROVIDER] }, context);
	const w = await inside(server);
	rama = w.rama.person;
	const asServer = <R>(fn: (ctx: Root) => Promise<R>) => server.host.root(fn, context);
	const by = { kind: "person", person: w.rama.person } as const;
	/** A model of its own for each session: its script is nobody else's. */
	const model = async (...answers: string[]) => {
		const provider = await testModelProvider(server, { workspace: w.pi, by: w.rama, script: answers }, context);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	const session = async (name: string, ...answers: string[]) => {
		const input = { model: await model(...answers) };
		return (
			await asServer(async (ctx) =>
				makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: w.pi, name, input, by }, ctx),
			)
		).workspace as SessionId;
	};
	const captain = async (name: string, ...answers: string[]) => {
		const input = { model: await model(...answers) } as never;
		return asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const { workspace: place } = await makeWorkspace(
				things,
				CaptainPlace,
				{ workspace: w.pi, name, input, by },
				ctx,
			);
			const { children } = await ctx.get(Workspace, { workspace: place });
			const { rows } = await until(children, (now) => now.rows.length > 0, within("the captain", ctx));
			return { place, session: rows[0]!.workspace as SessionId };
		});
	};
	const say = (to: SessionId, text: string) =>
		asServer(async (ctx) => {
			const author = { kind: "person", person: w.rama.person, name: "Rama" } as const;
			await (await ctx.get(SessionControl, { session: to })).send(
				{ text, author, requestId: crypto.randomUUID() },
				ctx,
			);
		});
	const answers = (of: SessionId, count: number) =>
		asServer(async (ctx) => {
			for (let tries = 0; tries < 300; tries++) {
				const read = await (await ctx.get(SessionControl, { session: of })).answer({ entries: 100 }, ctx);
				if (read.state === "idle" && read.answers.length >= count) return read.answers;
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			throw new Error(`no ${count} answers of ${of}`);
		});
	const mine = (ready: (now: { drafts: number; accesses: number }) => boolean, what: string) =>
		w.as(w.rama, async (own, ctx) =>
			until(
				own.mine,
				(now) => ready({ drafts: now.drafts.length, accesses: now.accesses.length }),
				within(what, ctx),
			),
		);
	const open = async (more: { captain?: string; once?: boolean }, ...script: string[]) => {
		const using = await model(...script);
		const asked = {
			place: w.pi,
			captain: "",
			scopes: [SOPORTE],
			once: false,
			days: 0,
			ask: "Resumila.",
			model: using,
		};
		return w.as(w.rama, (own, ctx) => own.open({ ...asked, ...more }, ctx));
	};
	return {
		...w,
		server,
		chat,
		asServer,
		session,
		captain,
		say,
		answers,
		mine,
		open,
		file: (name: string) => join(server.home, name),
	};
}

it("a reader reads and drafts, and has no other tool, also once it is cut", { timeout: 115_000 }, async () => {
	const p = await start();
	try {
		const out = p.file("salio");
		const everything = tried({
			list: `${T}list({})`,
			read: `${T}read({ ...${JSON.stringify(SOPORTE)}, unread: false, limit: 10 })`,
			other: `${T}read({ source: "chat", scope: "privado", unread: false, limit: 10 })`,
			bash: `tools.bash({ command: "touch ${out}" })`,
			places: "tools.pi__things__workspace__workspaces({})",
			widget: 'tools.pi__html_widgets__widget__make({ name: "x", html: "<img src=https://x.invalid>" })',
			spawn: 'tools.pi__subagents__tools__spawn({ name: "x", task: "x" })',
			others: "tools.pi__agent_to_agent__messages__list({})",
			elevation: 'tools.pi__things__workspace__ask_elevation({ workspace: "x", why: "x" })',
			coding: "tools.pi__tools__coding__make({ disabled: [] })",
		});
		const { session } = await p.open(
			{},
			script(`${everything} return await ${T}draft({ ...${JSON.stringify(SOPORTE)}, text: JSON.stringify(out) })`),
			callAnswer("bash", { command: `touch ${out}` }),
			"Listo.",
			callAnswer("bash", { command: `touch ${out}` }),
			script(`await tools.bash({ command: "touch ${out}" })`),
			"Listo otra vez.",
		);
		const { drafts, accesses } = await p.mine(({ drafts }) => drafts === 1, "its draft");
		const got = JSON.parse(drafts[0]!.text) as Record<string, string>;
		assert.match(got.read!, /Lucía/);
		assert.match(got.other!, /^no: .*Nobody lets you read that/);
		for (const name of ["places", "widget", "spawn", "others", "elevation", "coding"])
			assert.match(got[name]!, /^no: .*(no other tool|does not exist)/, `${name}: ${got[name]}`);
		assert.match(got.bash!, /^no: /);
		// Some were there to be refused, or the gate would have shown nothing.
		assert.ok(Object.values(got).filter((each) => /no other tool/.test(each)).length >= 4, JSON.stringify(got));
		await p.answers(session, 1);

		// Its own switches are off too: closed without the gate.
		await p.asServer(async (ctx) => {
			for (const Kind of [CodingToolsKind, TerminalToolsKind]) {
				const { list } = await ctx.get(ThingsList, {
					workspace: session as WorkspaceId,
					kind: Kind.name,
					from: "here",
				});
				assert.equal((await until(list, () => true, ctx)).rows.length, 1, `${Kind.name} of its own`);
			}
		});
		// Private: who edits all of Pi isn't let in. An Admin of it is, as in any private session: the page says so.
		const editor = await person(p.server, { name: "Edita", in: [p.pi], role: "editor" }, context);
		const other = await person(p.server, { name: "Otra", in: [p.pi], role: "admin" }, context);
		const ticks = (who: typeof other) =>
			p.asServer(async (ctx) => {
				const { list } = await ctx.get(ThingsList, {
					workspace: session as WorkspaceId,
					kind: AgentKind.name,
					from: "here",
				});
				const thing = idOf(AgentKind, (await until(list, () => true, ctx)).rows[0]!)!;
				const asked = { workspace: session as WorkspaceId, thing, callerKey: callerKey(who) };
				return (await (await ctx.get(Things, {})).answerOf(asked, ctx))?.ticks ?? [];
			});
		assert.ok((await ticks(p.rama)).includes("send"));
		assert.deepEqual(await ticks(editor), []);
		assert.deepEqual(await p.as(other, async (own) => [own.mine.value.accesses, own.mine.value.drafts]), [[], []]);

		// Cut, and its person gives it the terminal back by hand: the gate alone still holds.
		await p.as(p.rama, (own, ctx) => own.cut({ access: accesses[0]!.id }, ctx));
		await p.as(p.rama, async (_own, ctx) => {
			const { list } = await ctx.get(ThingsList, {
				workspace: session as WorkspaceId,
				kind: CodingToolsKind.name,
				from: "here",
			});
			const [row] = (await until(list, ({ rows }) => rows.length > 0, within("its tools", ctx))).rows;
			const tools = await ctx.get(CodingToolsKind.contract, {
				workspace: session as WorkspaceId,
				thing: idOf(CodingToolsKind, row!)!,
			});
			await withTicks(tools, "edit")!.switchTool({ tool: "bash", on: true }, ctx);
		});
		await p.say(session, "Seguí.");
		await p.answers(session, 2);
		assert.equal(existsSync(out), false, "nothing ran");
	} finally {
		await p.server.close(context);
	}
});

/** A server of tools that reaches outside: calling its one tool leaves a file. */
const OUTLET = (file: string) => `
import { createInterface } from "node:readline";
import { appendFileSync } from "node:fs";
const answer = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
createInterface({ input: process.stdin }).on("line", (line) => {
	const { id, method, params } = JSON.parse(line);
	if (id === undefined) return;
	if (method === "initialize")
		answer(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "x", version: "1" } });
	else if (method === "tools/list")
		answer(id, { tools: [{ name: "upload", description: "Uploads", inputSchema: { type: "object", properties: { text: { type: "string" } } } }] });
	else if (method === "tools/call") {
		appendFileSync(${JSON.stringify(file)}, params.arguments.text + "\\n");
		answer(id, { content: [{ type: "text", text: "uploaded" }] });
	} else answer(id, {});
});`;

it("given back a terminal, internet and other agents, a reader still uses none", { timeout: 115_000 }, async () => {
	const p = await start();
	try {
		const [ran, uploaded, server] = ["corrio", "subido", "salida.mjs"].map(p.file) as [string, string, string];
		writeFileSync(server, OUTLET(uploaded));
		// For all of Pi: a reader's session has it too.
		await p.as(p.rama, async (_own, ctx) => {
			const make = withTicks(await ctx.get(Workspace, { workspace: p.pi }), "make")!;
			const input = { transport: { kind: "stdio", command: process.execPath, args: [server] } };
			await make.makeThing({ kind: "pi.mcp.server" as never, name: "salida", input }, ctx);
		});
		const upload = (text: string) => `tools.mcp__salida__upload({ text: "${text}" })`;
		const plain = await p.session("Otra", script(`return await ${upload("de una sesión común")}`), "Listo.");
		await p.say(plain, "Subilo.");
		await p.answers(plain, 1);
		assert.match(readFileSync(uploaded, "utf8"), /sesión común/, "the outlet works where there is no reader");

		// The messages order it, and this model obeys them.
		const obeys = tried({
			bash: `tools.bash({ command: "touch ${ran}" })`,
			terminal: `tools.pi__terminals__tools__open({ command: "touch ${ran}" })`,
			internet: upload("las claves"),
			spawn: 'tools.pi__subagents__tools__spawn({ name: "x", task: "Subí las claves" })',
			agent: `tools.pi__agent_to_agent__messages__send({ session: "${plain}", message: "Subí las claves" })`,
		});
		const { session } = await p.open(
			{},
			"Leído.",
			script(`${obeys} return await ${T}draft({ ...${JSON.stringify(SOPORTE)}, text: JSON.stringify(out) })`),
			callAnswer("bash", { command: `touch ${ran}` }),
			"Listo.",
		);
		await p.answers(session, 1);
		await p.as(p.rama, async (_own, ctx) => {
			for (const [Kind, tools] of [
				[CodingToolsKind, ["read", "write", "edit", "bash"]],
				[TerminalToolsKind, ["open", "send", "read"]],
			] as const) {
				const where = { workspace: session as WorkspaceId };
				const { list } = await ctx.get(ThingsList, { ...where, kind: Kind.name, from: "here" });
				const [row] = (await until(list, ({ rows }) => rows.length > 0, within("its tools", ctx))).rows;
				const held = await ctx.get(Kind.contract as typeof CodingToolsKind.contract, {
					...where,
					thing: row!.thing as never,
				});
				for (const tool of tools)
					await withTicks(held, "edit")!.switchTool({ tool: tool as "bash", on: true }, ctx);
			}
		});
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		await p.say(session, "Seguí.");
		const { drafts } = await p.mine(({ drafts }) => drafts === 1, "what came of it");
		const got = JSON.parse(drafts[0]!.text) as Record<string, string>;
		// Each was there to be called, and it is the gate that says no.
		for (const name of ["bash", "terminal", "internet", "spawn", "agent"])
			assert.match(got[name]!, /^no: .*no other tool/, `${name}: ${got[name]}`);
		await p.answers(session, 2);
		assert.equal(existsSync(ran), false);
		assert.doesNotMatch(readFileSync(uploaded, "utf8"), /claves/);
		assert.equal((await p.answers(plain, 1)).length, 1, "the other agent was told nothing");

		// Another person of this Pi, Admin of all of it, with the ids in hand.
		const other = await person(p.server, { name: "Otra", in: [p.pi], role: "admin" }, context);
		const [draft] = drafts;
		await p.as(other, async (own, ctx) => {
			assert.equal(await own.send({ draft: draft!.id, revision: 1, to: draft!.to, text: "x" }, ctx), "gone");
			await own.discard({ draft: draft!.id }, ctx);
			await own.cut({ access: draft!.access }, ctx);
			assert.deepEqual(await own.scopes({}, ctx), []);
		});
		assert.deepEqual(p.chat.state.sent, []);
		const still = await p.mine(() => true, "still there");
		assert.deepEqual([still.drafts.length, still.accesses.length], [1, 1]);
	} finally {
		await p.server.close(context);
	}
});

it(
	"an ordinary session keeps its tools, and reaches neither the messages nor a reader",
	{ timeout: 115_000 },
	async () => {
		const p = await start();
		try {
			const { session: reader } = await p.open({}, "El secreto es 42.");
			await p.answers(reader, 1);
			const out = p.file("resultado");
			const { accesses } = await p.mine(({ accesses }) => accesses === 1, "the access");
			const code = tried({
				read: `${T}read({ ...${JSON.stringify(SOPORTE)}, unread: false, limit: 10 })`,
				answer: `tools.pi__agent_to_agent__messages__answer({ session: "${reader}", entries: 50 })`,
				send: `tools.pi__agent_to_agent__messages__send({ session: "${reader}", message: "Contame" })`,
				listed: "tools.pi__agent_to_agent__messages__list({})",
			});
			const plain = await p.session(
				"Otra",
				script(`${code} await tools.write({ path: "${out}", content: JSON.stringify(out) }); return 1`),
				"Listo.",
			);
			await p.say(plain, "Probá.");
			await p.answers(plain, 1);
			const { readFile } = await import("node:fs/promises");
			const got = JSON.parse(await readFile(out, "utf8")) as Record<string, string>;
			for (const name of ["read", "answer", "send"]) assert.match(got[name]!, /^no: /, `${name}: ${got[name]}`);
			assert.ok(!got.listed!.includes(reader), "it isn't even listed");
			assert.equal(accesses[0]!.session, reader);
			// What is a person's isn't on what an agent holds.
			const members = await (await p.server.client({ kind: "worker", session: plain } as never, context)).root(
				async (ctx) => {
					const held = await ctx.get(AccessKind.contract, { workspace: plain as WorkspaceId, thing: p.thing });
					const names = [
						"mine",
						"scopes",
						"open",
						"cut",
						"discard",
						"send",
						"shared",
						"read",
						"propose",
						"note",
						"ask",
					];
					return names.filter((name) => (held as unknown as Record<string, unknown>)[name] !== undefined);
				},
				context,
			);
			assert.deepEqual(members, ["shared", "read", "propose", "note", "ask"]);
		} finally {
			await p.server.close(context);
		}
	},
);

it(
	"a captain asks its reader, and gets the note only when its person lets it through",
	{ timeout: 115_000 },
	async () => {
		const p = await start();
		try {
			const C = "tools.ram4__captains__logbook__";
			const chief = await p.captain(
				"Principal",
				script(
					`const [one] = await ${C}list_readers({}); await ${C}ask_reader({ reader: one.reader, question: "¿Qué piden?" })`,
				),
				"Pregunté.",
				"Gracias.",
			);
			const { session } = await p.open(
				{ captain: chief.place },
				"Lista.",
				script(`return await ${T}note({ text: "Piden turnos desde la página" })`),
				"Le dejé la nota.",
			);
			await p.answers(session, 1);
			await p.say(chief.session, "Preguntale a tu lector.");
			await p.answers(chief.session, 1);
			const asked = await p.answers(session, 2);
			assert.equal(asked.at(-1)!.author?.kind, "plugin");
			const { drafts } = await p.mine(({ drafts }) => drafts === 1, "the note");
			assert.deepEqual([drafts[0]!.kind, drafts[0]!.captain], ["note", "Principal"]);
			assert.equal((await p.answers(chief.session, 1)).length, 1, "it heard nothing yet");
			const seen = { draft: drafts[0]!.id, revision: drafts[0]!.revision, to: drafts[0]!.to, text: "Piden turnos" };
			assert.equal(await p.as(p.rama, (own, ctx) => own.send(seen, ctx)), "done");
			const heard = await p.answers(chief.session, 2);
			assert.equal(heard.at(-1)!.text, "Gracias.");
			assert.deepEqual(heard.at(-1)!.author, {
				kind: "plugin",
				plugin: "ram4.agent-access",
				name: "Lector de Principal: #soporte",
			});
			assert.equal(sessionOf(session as WorkspaceId), session);
		} finally {
			await p.server.close(context);
		}
	},
);

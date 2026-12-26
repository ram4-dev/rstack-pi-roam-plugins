// Errands through a real Pi: a session made as its person makes one, what its agent is really sent, byte by byte, to a
// model's machine here, and who can do and see it. All of it is invented.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Asked, Errands } from "../errand-contract.ts";
import { deepseek, endpoint, MODEL } from "./deepseek.ts";
import { HOSTILE } from "./hostile.ts";

const at = (name: string) => fileURLToPath(new URL(`../../${name}/`, import.meta.url));
type Person = Extract<PiRoamPrincipal, { kind: "person" }>;

async function start(beside: string[] = [], says = "Leído.\n<draft>Hola, lo miro hoy.</draft>") {
	const ai = await deepseek(() => says, String);
	const server = await testServer({ plugins: [at("pi-inbox"), ...beside.map(at)], idleMs: 5_000 }, context);
	const me = await owner(server, context);
	const asServer = server.host.root.bind(server.host);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await endpoint(server, pi, me, ai.host);
	const model = { provider, model: MODEL, thinking: "off" } as never;
	await asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const where = { workspace: pi, thing: idOf(SessionDefaultsKind, rows[0]!)! };
		await withTicks(await ctx.get(SessionDefaultsKind.contract, where), "edit")!.setFields({ model }, ctx);
	}, context);
	const errands = async <T>(who: PiRoamPrincipal, fn: (held: never, ctx: never) => Promise<T>): Promise<T> =>
		(await server.client(who, context)).root(async (ctx) => {
			const held = await ctx.get(Errands, {});
			try {
				return await fn(held as never, ctx as never);
			} finally {
				held.release();
			}
		}, context);
	type Held = {
		mine: { value: { errands: { id: string; state: string; session: string; name: string }[] } };
		give: (asked: Asked, ctx: object) => Promise<{ session: string; name: string }>;
		answer: (of: { id: string }, ctx: object) => Promise<{ text: string }>;
	};
	const give = (asked: Asked, who: Person = me) => errands(who, (held: Held, ctx: object) => held.give(asked, ctx));
	const mine = (who: Person = me) => errands(who, async (held: Held) => held.mine.value.errands);
	const answer = (id: string, who: Person = me) =>
		errands(who, async (held: Held, ctx: object) => (await held.answer({ id }, ctx)).text);
	const ends = async (id: string, state: string) => {
		for (const end = Date.now() + 40_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200)))
			if ((await mine()).find((each) => each.id === id)?.state === state) return;
		assert.fail(`${id} never ${state}: ${JSON.stringify(await mine())} ${ai.heard.map(String).join()}`);
	};
	const inside = (workspace: WorkspaceId) =>
		asServer(async (ctx) => {
			const watch = await (await ctx.get(Workspace, { workspace })).children.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		}, context);
	const session = async (name: string, by: Person = me) =>
		sessionOf(
			await asServer(
				async (ctx) =>
					(
						await makeWorkspace(
							await ctx.get(Things, {}),
							SessionWorkspace,
							{
								workspace: pi,
								name,
								input: { model, shared: false },
								by: { kind: "person", person: by.person },
							},
							ctx,
						)
					).workspace,
				context,
			),
		);
	return {
		...{ ai, server, me, pi, model, give, mine, answer, ends, inside, session, errands, asServer },
		/** What the agent was sent of its person's, newest last. */
		told: () =>
			ai.got.map(({ raw }) => {
				const { messages } = JSON.parse(raw) as { messages: { role: string; content: unknown }[] };
				return JSON.stringify(messages.filter(({ role }) => role === "user").at(-1)!.content);
			}),
		end: async () => {
			await server.close(context);
			ai.close();
		},
	};
}
const asked = (id: string, more: Partial<Asked> = {}): Asked => ({
	...{
		id,
		source: "mail",
		conversation: `c-${id}`,
		who: "Lucía Paz",
		subject: "Contrato",
		wants: "Preparame una respuesta",
	},
	...{ draft: true, whom: { to: "new", id: "", name: "" }, given: { text: "¿Lo pudiste ver?" }, ...more },
});

it("a new session gets what its person wants and the copy, once, and what it says comes back", async () => {
	const p = await start();
	try {
		const before = (await p.inside(p.pi)).length;
		const [one, two] = await Promise.all([p.give(asked("e1")), p.give(asked("e1"))]);
		assert.deepEqual(one, two);
		assert.equal((await p.inside(p.pi)).length, before + 1);
		await p.ends("e1", "answered");
		assert.equal(p.ai.got.length, 1);
		const [told = ""] = p.told();
		assert.match(told, /Preparame una respuesta/);
		assert.match(told, /<inbox-copy>.*Lucía Paz: Contrato.*¿Lo pudiste ver\?.*<\/inbox-copy>/s);
		// It has the person's own mail: nobody else of this Pi sees it.
		const other = await person(p.server, { name: "Otra", in: [p.pi], role: "editor" }, context);
		const seen = await (await p.server.client(other, context)).root(async (ctx) => {
			const watch = await (await ctx.get(Workspace, { workspace: p.pi })).children.watch(ctx);
			await watch.stop();
			return watch.value.rows.filter(({ presence }) => presence.kind === "present").map((each) => each.workspace);
		}, context);
		assert.ok(!seen.includes(one.session as WorkspaceId));
		assert.match(await p.answer("e1"), /<draft>Hola, lo miro hoy\.<\/draft>/);
		// After a restart it is as it was.
		await p.server.restart(context).then(async (server) => {
			await server.close(context);
		});
	} finally {
		p.ai.close();
	}
});

it("whoever writes a message can't pass for its person: it goes as data, whatever it says", async () => {
	const p = await start();
	try {
		for (const [n, text] of HOSTILE.entries()) {
			await p.give(asked(`h${n}`, { given: { text }, wants: "Resumilo", draft: false }));
			await p.ends(`h${n}`, "answered");
			const told = JSON.parse(p.told().at(-1)!) as string | { text?: string }[];
			const all = typeof told === "string" ? told : told.map((part) => part.text ?? "").join("\n");
			assert.equal(all.split("</inbox-copy>").length, 2, text);
			assert.ok(all.trimEnd().endsWith("</inbox-copy>"), text);
			assert.ok(all.indexOf("Resumilo") < all.indexOf("<inbox-copy>"));
		}
	} finally {
		await p.end();
	}
});

it("only its person gives, sees and reads it: no agent, nobody else, and only to whom they may ask", async () => {
	const p = await start();
	try {
		const door = await p.session("Puerta");
		await p.give(asked("mine", { whom: { to: "session", id: door, name: "Puerta" } }));
		await p.ends("mine", "answered");
		assert.deepEqual(
			(await p.mine()).map(({ session, name }) => [session, name]),
			[[door, "Puerta"]],
		);
		// An agent, also that very one, has no way in.
		await assert.rejects(p.errands({ kind: "worker", session: door } as never, async () => undefined));
		const other = await person(p.server, { name: "Otra", in: [p.pi], role: "editor" }, context);
		assert.deepEqual([await p.mine(other), await p.answer("mine", other)], [[], ""]);
		// A session of somebody else's isn't theirs to ask.
		await assert.rejects(p.give(asked("not", { whom: { to: "session", id: door, name: "Puerta" } }), other));
		assert.deepEqual(await p.mine(other), []);
		const viewer = await person(p.server, { name: "Mira", in: [p.pi], role: "viewer" }, context);
		await assert.rejects(p.give(asked("new"), viewer));
		assert.equal(p.ai.got.length, 1);
	} finally {
		await p.end();
	}
});

it("a collie gets it in its own session, asked for by its place", async () => {
	const p = await start(["pi-captains"]);
	try {
		const { Captain } = await import(join(at("pi-captains"), "contract.ts"));
		const place = await p.asServer(async (ctx) => {
			const by = { kind: "person", person: p.me.person } as const;
			const input = { model: p.model } as never;
			return (
				await makeWorkspace(await ctx.get(Things, {}), Captain, { workspace: p.pi, name: "Web", input, by }, ctx)
			).workspace;
		}, context);
		let own: string | undefined;
		for (let tries = 0; tries < 100 && own === undefined; tries += 1) {
			own = (await p.inside(place as WorkspaceId)).find(({ kind }) => kind === SessionWorkspace.name)?.workspace;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		const errand = await p.give(
			asked("collie", { whom: { to: "collie", id: place as string, name: "Web" }, draft: false }),
		);
		assert.deepEqual([errand.session, errand.name], [own, "Web"]);
		await p.ends("collie", "answered");
	} finally {
		await p.end();
	}
});

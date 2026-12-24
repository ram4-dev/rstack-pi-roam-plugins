// The plugin in a real Pi: signing in, whose mail is whose, what is kept where, and taking an account away.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { Place, person, TEST_PLACES, testServer } from "@earendil-works/pi-roam/v1/testing";
import { HOSTILE } from "./hostile.ts";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, CLIENT, GOOGLE_PASSWORD, inside, outside, ROOT } from "./world.ts";

const NADIE = { name: "iCloud", address: "nadie.de.prueba@icloud.com", others: ["hola@estudio.example"] };
const GMAIL = { name: "Personal", address: "nadie.de.prueba@gmail.com", others: [] };

async function start() {
	const out = await outside();
	let server = await testServer({ plugins: [ROOT, TEST_PLACES] }, context);
	let w = await inside(server);
	return {
		out,
		server: () => server,
		w: () => w,
		icloud: (password = APP_PASSWORD, more: object = {}) =>
			w.connect((connect, ctx) =>
				connect.password({ kind: "icloud", ...NADIE, password, from: w.pi, ...more }, ctx),
			),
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
const LIST = { account: "", place: "inbox", got: "", words: "", limit: 50 };

it("signs in to iCloud, reads, acts, and keeps no secret in sight", { timeout: 90_000 }, async () => {
	const p = await start();
	const { out } = p;
	try {
		out.icloud.arrive(mail("Ana <ana@x.example>", "A la principal", "Hola", { To: "nadie.de.prueba@icloud.com" }));
		out.icloud.arrive(mail("Bruno <b@x.example>", "Al dominio", "Buenas", { To: "Estudio <hola@estudio.example>" }));
		out.icloud.arrive(mail("Banco <b@y.example>", "Trampa", HOSTILE, { "Content-Type": "text/html; charset=utf-8" }));
		assert.deepEqual(await p.icloud("otra"), {
			...{ kind: "trouble", trouble: "password" },
			tries: [
				{ as: "short", code: "AUTHENTICATIONFAILED" },
				{ as: "full", code: "AUTHENTICATIONFAILED" },
			],
		});
		assert.deepEqual(out.icloud.state.tried, ["nadie.de.prueba otra", "nadie.de.prueba@icloud.com otra"]);
		await p.w().mine((all) => all.length === 0, "nothing kept of a refused one");
		const done = await p.icloud();
		assert.equal(done.kind, "done");
		const { accounts } = await p.w().mine((all) => all[0]?.unread === 3, "three unread");
		assert.deepEqual(
			[accounts[0]!.name, accounts[0]!.labels, accounts[0]!.own.map(({ name }) => name)],
			["iCloud", false, ["Clientes"]],
		);
		const page = await p.w().read((read, ctx) => read.list(LIST, ctx));
		assert.deepEqual(page.rows.map(({ subject, got }) => [subject, got]).sort(), [
			["A la principal", ""],
			["Al dominio", "hola@estudio.example"],
			["Trampa", ""],
		]);
		const only = await p
			.w()
			.read((read, ctx) => read.list({ ...LIST, account: accounts[0]!.id, got: "hola@estudio.example" }, ctx));
		assert.deepEqual(
			only.rows.map(({ subject }) => subject),
			["Al dominio"],
		);
		const row = page.rows.find(({ subject }) => subject === "Trampa")!;
		const one = { account: row.account, thread: row.thread };
		const thread = await p.w().read((read, ctx) => read.thread(one, ctx));
		assert.ok("messages" in thread);
		const body = await p.w().read((read, ctx) => read.body({ message: thread.messages[0]!.id, images: false }, ctx));
		assert.ok(body.kind === "html" && body.blocked === 1, JSON.stringify([body, p.out.icloud.log.slice(-4)]));
		const bare = new URL(body.url.split("?")[0]!, `http://127.0.0.1:${p.server().port}`);
		assert.notEqual((await fetch(bare)).status, 200, "no body without the person's sign-in");

		// To the trash, back, and to the trash for good; a folder of its own.
		const act = (what: "trash" | "archive") =>
			p.w().read((read, ctx) => read.act({ ...one, place: "inbox", act: what }, ctx));
		const first = await act("trash");
		assert.ok(first.kind === "done");
		assert.equal((await p.w().read((read, ctx) => read.list(LIST, ctx))).rows.length, 2);
		assert.equal(await p.w().read((read, ctx) => read.undo({ ...one, batch: first.undo }, ctx)), true);
		assert.equal((await p.w().read((read, ctx) => read.list(LIST, ctx))).rows.length, 3);
		assert.equal(out.icloud.box("INBOX")!.mails.length, 3);

		// Neither in Pi's data nor in its cache, its log or what went wrong.
		await p.restart();
		await p.w().mine((all) => all[0]?.state === "on", "in again by itself");
		const found = (what: string) => {
			try {
				return execFileSync("grep", ["-rlaF", what, p.server().dataDir], { encoding: "utf8" });
			} catch {
				return "";
			}
		};
		assert.equal(found(APP_PASSWORD), "");
		assert.equal(found(Buffer.from(`\0rama\0${APP_PASSWORD}`).toString("base64")), "");
		assert.notEqual(found("hola@estudio.example"), "", "it looks where things are");
		assert.ok(!out.heard.join("\n").includes(APP_PASSWORD));
	} finally {
		await p.end();
	}
});

it("shows nobody another's mail, and an agent none", { timeout: 90_000 }, async () => {
	const p = await start();
	try {
		p.out.icloud.arrive(mail("Ana <ana@x.example>", "Privado"));
		assert.equal((await p.icloud()).kind, "done");
		const { accounts } = await p.w().mine((all) => all[0]?.unread === 1, "one unread");
		const { rows } = await p.w().read((read, ctx) => read.list(LIST, ctx));
		const one = { account: accounts[0]!.id, thread: rows[0]!.thread };
		const thread = await p.w().read((read, ctx) => read.thread(one, ctx));
		assert.ok("messages" in thread);
		const message = thread.messages[0]!.id;
		const { pi, owner } = p.w();
		// As much as may be given: Admin of all of Pi.
		const other = await person(p.server(), { name: "Otra", in: [pi], role: "admin" }, context);
		await p.w().mine((all) => all.length === 0, "none of hers", other);
		await p.w().holding(other, pi, async ({ read }, ctx) => {
			assert.deepEqual((await read.list(LIST, ctx)).rows, []);
			assert.deepEqual((await read.list({ ...LIST, account: one.account, words: "privado" }, ctx)).rows, []);
			assert.deepEqual(await read.thread(one, ctx), { kind: "gone" });
			assert.equal((await read.body({ message, images: false }, ctx)).kind, "trouble");
			assert.equal((await read.file({ message, part: "1" }, ctx)).kind, "trouble");
			assert.equal((await read.act({ ...one, place: "inbox", act: "trash" }, ctx)).kind, "trouble");
			await assert.rejects(read.remove({ account: one.account }, ctx));
			await assert.rejects(read.change({ account: one.account, name: "x", others: [] }, ctx));
		});
		assert.equal(p.out.icloud.box("INBOX")!.mails.length, 1);
		// Who only edits adds no account.
		const editor = await person(p.server(), { name: "Edita", in: [pi], role: "editor" }, context);
		await p.w().holding(editor, pi, async ({ connect, read }) => {
			assert.notEqual(read, undefined);
			assert.equal(connect, undefined);
		});
		// An agent: of the owner's own Pi, and still nothing.
		const session = await p.w().asServer(async (ctx) => {
			const by = { kind: "person", person: owner.person } as const;
			const { SessionWorkspace } = await import("@earendil-works/pi-roam/v1/sessions");
			return (
				await makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{ workspace: pi, name: "S", input: { model: null }, by },
					ctx,
				)
			).workspace;
		});
		const agent = { kind: "worker", session } as never;
		const got = await p
			.w()
			.holding(agent, pi, async ({ read, connect }) => [read, connect])
			.catch(() => "refused");
		assert.ok(got === "refused" || (got[0] === undefined && got[1] === undefined), "no tick for an agent");
	} finally {
		await p.end();
	}
});

it("signs in with Google, over its faults, and lets go of it", { timeout: 90_000 }, async () => {
	const p = await start();
	const { gmail, google, allow } = p.out;
	try {
		gmail.arrive(mail("Ana <ana@x.example>", "Uno"));
		const go = (more: object = {}) =>
			p.w().connect(async (connect, ctx) => {
				const { id: clientId, secret: clientSecret } = CLIENT;
				const answer = await connect.google({ ...GMAIL, clientId, clientSecret, from: p.w().pi, ...more }, ctx);
				assert.ok(answer.kind === "go", JSON.stringify(answer));
				return answer;
			});
		const back = (attempt: string, address: string) =>
			p.w().connect((connect, ctx) => connect.googleBack({ attempt, address }, ctx));
		const { url, attempt } = await go();
		const asked = Object.fromEntries(new URL(url).searchParams);
		assert.equal(new URL(url).origin, "https://accounts.google.com");
		assert.deepEqual(
			[asked.scope, asked.access_type, asked.code_challenge_method, asked.redirect_uri],
			["https://mail.google.com/", "offline", "S256", "http://127.0.0.1:47125"],
		);
		assert.ok(!url.includes(CLIENT.secret));
		assert.deepEqual(await back(attempt, "cualquier cosa"), { kind: "trouble", trouble: "state", tries: [] });
		assert.deepEqual(await back(attempt, allow(url, { state: "de-otro" })), {
			kind: "trouble",
			trouble: "state",
			tries: [],
		});
		assert.equal((await back(attempt, allow(url))).kind, "done");
		assert.deepEqual(await back(attempt, allow(url)), { kind: "trouble", trouble: "state", tries: [] }, "good once");
		await p.w().mine((all) => all[0]?.unread === 1, "one unread");

		for (const [change, says, trouble] of [
			[{ error: "access_denied" }, undefined, "denied"],
			[{}, { status: 401, body: { error: "invalid_client" } }, "client"],
			[{}, { status: 503, body: {} }, "network"],
			[{}, { status: 200, body: { access_token: "x", refresh_token: "y", scope: "openid" } }, "denied"],
		] as const) {
			const again = await go();
			google.says = says;
			assert.deepEqual(await back(again.attempt, allow(again.url, change)), { kind: "trouble", trouble, tries: [] });
			google.says = undefined;
		}

		// Google takes its permission back.
		google.refresh = "1//otro";
		gmail.state.tokens.clear();
		await p.restart();
		const { accounts } = await p.w().mine((all) => all[0]?.trouble === "expired", "it says so");
		assert.equal(accounts[0]!.state, "stopped");
		const before = google.asked.length;
		await new Promise((resolve) => setTimeout(resolve, 300));
		assert.equal(google.asked.length, before, "and doesn't insist");
		// In again, with the client it had.
		const again = await go({ account: accounts[0]!.id, clientId: "", clientSecret: "" });
		assert.equal((await back(again.attempt, allow(again.url))).kind, "done");
		const now = await p.w().mine((all) => all[0]?.state === "on" && all[0].unread === 1, "in again");
		assert.equal(now.accounts.length, 1);

		await p.w().read((read, ctx) => read.remove({ account: accounts[0]!.id }, ctx));
		assert.deepEqual(google.revoked, ["1//otro"]);
		await p.w().mine((all) => all.length === 0, "it is gone");
		assert.equal(gmail.box("INBOX")!.mails.length, 1, "the mail stays where it is");
		assert.equal(
			p.out.gmail.log.some((each) => /^UID (EXPUNGE|MOVE|STORE)/.test(each)),
			false,
		);
	} finally {
		await p.end();
	}
});

it("shows an account in its workspace and in Pi's own", { timeout: 60_000 }, async () => {
	const p = await start();
	try {
		const { pi, owner } = p.w();
		const [home, work] = await p.w().asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: owner.person } as const;
			const make = async (name: string) =>
				(await makeWorkspace(things, Place, { workspace: pi, name, input: {} as never, by }, ctx)).workspace;
			return [await make("Casa"), await make("Trabajo")];
		});
		assert.equal((await p.icloud(APP_PASSWORD, { from: home })).kind, "done");
		const { accounts } = await p.w().mine((all) => all.length === 1, "all in Pi's own");
		await p.w().mine((all) => all.length === 1, "in its own", owner, home);
		const elsewhere = await p.w().mine((all) => all.length === 0, "not in another", owner, work);
		assert.deepEqual(
			elsewhere.elsewhere.map(({ name }) => name),
			["iCloud"],
		);
		await p.w().read((read, ctx) => read.show({ account: accounts[0]!.id }, ctx), owner, work);
		await p.w().mine((all) => all.length === 1, "moved here", owner, work);
		await p.w().mine((all) => all.length === 0, "and not there", owner, home);
	} finally {
		await p.end();
	}
});

it(
	"signs in to Gmail with an app password, as pasted, and leaves the person's own app behind",
	{ timeout: 90_000 },
	async () => {
		const p = await start();
		const { gmail, google, allow } = p.out;
		try {
			gmail.arrive(mail("Ana <ana@x.example>", "Uno"));
			const enter = (password: string, more: object = {}) =>
				p
					.w()
					.connect((connect, ctx) =>
						connect.password({ kind: "gmail", ...GMAIL, password, from: p.w().pi, ...more }, ctx),
					);
			const { id: clientId, secret: clientSecret } = CLIENT;
			const { url, attempt } = await p.w().connect(async (connect, ctx) => {
				const answer = await connect.google({ ...GMAIL, clientId, clientSecret, from: p.w().pi }, ctx);
				assert.ok(answer.kind === "go");
				return answer;
			});
			await p.w().connect((connect, ctx) => connect.googleBack({ attempt, address: allow(url) }, ctx));
			const { accounts } = await p.w().mine((all) => all[0]?.unread === 1, "one unread");
			const done = await enter(`\u200b ${GOOGLE_PASSWORD.replace(" ", "\u00a0")}\n`, { account: accounts[0]!.id });
			assert.equal(done.kind, "done");
			assert.equal(gmail.state.tried.at(-1), `nadie.de.prueba@gmail.com ${GOOGLE_PASSWORD.replaceAll(" ", "")}`);
			const now = await p.w().mine((all) => all[0]?.state === "on" && all[0].unread === 1, "in with it");
			assert.equal(now.accounts.length, 1);
			assert.deepEqual(google.revoked, [google.refresh], "nobody uses that permission any more");
			await p.restart();
			await p.w().mine((all) => all[0]?.state === "on", "and after a restart");

			for (const [says, trouble, code] of [
				["NO [ALERT] Application-specific password required: https://x.example (Failure)", "appPassword", "ALERT"],
				["NO [WEBALERT https://x.example/nadie.de.prueba] Web login required. (Failure)", "web", "WEBALERT"],
				["NO [ALERT] Too many login attempts for nadie.de.prueba@gmail.com", "tooMany", "ALERT"],
				["NO [UNAVAILABLE] Temporary System Error", "unavailable", "UNAVAILABLE"],
				["NO [SECRETO-DE-ALGUIEN] algo", "password", "NO"],
			] as const) {
				gmail.state.signIn = () => says;
				const answer = await enter(GOOGLE_PASSWORD);
				assert.deepEqual(answer, { kind: "trouble", trouble, tries: [{ as: "full", code }] });
				assert.doesNotMatch(JSON.stringify(answer), /nadie.de.prueba|x\.example|qrst/i);
			}
		} finally {
			await p.end();
		}
	},
);

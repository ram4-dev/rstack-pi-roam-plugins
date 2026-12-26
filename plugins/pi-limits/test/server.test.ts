import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	until,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import {
	owner as machineOwner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { AccountLimits } from "../contract.ts";
import { Ledger } from "../own.ts";
import { tokensOf } from "../report.ts";
import {
	answering,
	asPerson,
	asServer,
	CLAUDE_TOKEN,
	CLAUDE_USAGE,
	makeSession,
	piOf,
	ROOT,
	signedIn,
	signIn,
	TOKEN,
	tell,
} from "./world.ts";

let t: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
let faux: ProviderId;
let status = 200;
const net = answering({
	[CLAUDE_TOKEN]: signedIn,
	[CLAUDE_USAGE]: () => ({
		status,
		body: { limits: [{ kind: "session", group: "session", percent: 83, resets_at: null }], account: "acct_private" },
	}),
});
const logged: string[] = [];
const info = console.info;

before(async () => {
	console.info = (...all) => void logged.push(all.join(" "));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
	pi = await piOf(t);
	faux = await testModelProvider(t, { workspace: pi, by: owner, script: ["one", "two"] }, context);
});
after(async () => {
	console.info = info;
	net.stop();
	await t.close(context);
});

const START = () => [Math.floor(Date.now() / 86_400_000) * 86_400_000 - 86_400_000];

it("a subscription's limits, asked with what Pi authorizes, and only the windows come out", async () => {
	const claude = await signIn(t, owner, pi, "anthropic", {
		...{ method: "oauth", name: "Claude", answers: ["code"] },
	});
	const key = await signIn(t, owner, pi, "openai", { method: "api_key", name: "OpenAI", answers: ["sk-test"] });
	await asPerson(t, owner, pi, async (ref, ctx) => {
		const done = (all: readonly AccountLimits[]) => all.length === 3 && all.every(({ state }) => state !== "waiting");
		const all = await until(ref.accounts, done, within("the limits", ctx));
		const of = (id: string) => all.find(({ providers }) => (providers as readonly string[]).includes(id))!;
		assert.deepEqual(of(claude).windows, [{ minutes: 300, scope: "", percent: 83, resetsAt: 0 }]);
		assert.deepEqual([of(claude).state, of(claude).documented, of(claude).account], ["ok", false, "known"]);
		assert.deepEqual([of(key).state, of(key).why], ["silent", "apiKey"]);
		assert.deepEqual([of(faux).state, of(faux).why], ["silent", "unknown"]);
		assert.doesNotMatch(JSON.stringify(all), /acct_private|sk-|example\.com|org-of/);
	});
	const usage = net.asked.filter(({ url }) => url.includes("/oauth/usage"));
	assert.equal(usage.length, 1);
	assert.equal(usage[0]!.headers.get("authorization"), `Bearer ${TOKEN}`);
	assert.doesNotMatch(logged.join("\n"), new RegExp(`${TOKEN}|acct_private|example|org-of`));
});

it("what sessions spend, counted once, and each reader sees only their own", async () => {
	const shared = await makeSession(t, owner, pi, "Compartida", faux);
	const mine = await makeSession(t, owner, pi, "Privada", faux, false);
	const guest = await person(t, { name: "Ana", in: [pi], role: "viewer" }, context);
	await tell(t, shared, "hola");
	await tell(t, mine, "hola");
	const read = (who: PagePerson) => asPerson(t, who, pi, async (ref, ctx) => ref.report({ starts: START() }, ctx));
	const until2 = Date.now() + 60_000;
	let all = await read(owner);
	while (all.sessionCount < 2 && Date.now() < until2) {
		await new Promise((done) => setTimeout(done, 500));
		all = await read(owner);
	}
	assert.deepEqual(new Set(all.sessions.map(({ session }) => session)), new Set([shared, mine]));
	assert.deepEqual([all.models.length, all.models[0]!.type, all.models[0]!.model], [1, "faux", "faux-1"]);
	assert.ok(tokensOf(all.buckets[0]!) > 0);
	const hers = await read(guest);
	assert.deepEqual(
		hers.sessions.map(({ session }) => session),
		[shared],
	);
	assert.ok(tokensOf(hers.buckets[0]!) < tokensOf(all.buckets[0]!));
});

it("told twice counts once; one from before only from here on; a removed one goes", async () => {
	const at = { provider: "faux", model: "m/x", output: 0, cacheRead: 0, cacheWrite: 0, cost: 0.5 };
	const say = (session: SessionId, input: number) =>
		t.host.root(async (ctx) => (await ctx.get(Ledger, {})).tell({ spent: [{ ...at, input }] }, ctx), context, {
			principal: { kind: "worker", session },
		});
	const spent = async (session: SessionId) => {
		const { Store } = await import("../store.ts");
		const rows = await asServer(t, async (ctx) => (await ctx.get(Store, {})).hours({ from: 0 }, ctx));
		return rows.filter((row) => row.session === session).reduce((sum, { input }) => sum + input, 0);
	};
	const fresh = await makeSession(t, owner, pi, "Nueva");
	await say(fresh, 100);
	await say(fresh, 100);
	await say(fresh, 130);
	assert.equal(await spent(fresh), 130);
	// Made in 2020, by its id.
	const old = `016f5e66${uuidv7().slice(8)}` as SessionId;
	await say(old, 5000).catch(() => undefined);
	const { Store } = await import("../store.ts");
	const put = (input: number) =>
		asServer(t, async (ctx) =>
			(await ctx.get(Store, {})).tell({ session: old, madeAt: 1, now: Date.now(), spent: [{ ...at, input }] }, ctx),
		);
	await put(5000);
	assert.equal(await spent(old), 0);
	await put(5007);
	assert.equal(await spent(old), 7);
	await asServer(t, async (ctx) => (await ctx.get(Store, {})).forget({ session: old }, ctx));
	assert.equal(await spent(old), 0);
});

it("a stranger holds nothing, and a person can't tell what a session spent", async () => {
	const stranger = await person(t, { name: "Nadie" }, context);
	await assert.rejects(asPerson(t, stranger, pi, async (ref) => ref.providers.value));
	await assert.rejects(
		t.host.root(async (ctx) => (await ctx.get(Ledger, {})).tell({ spent: [] }, ctx), context, { principal: owner }),
	);
	status = 200;
});

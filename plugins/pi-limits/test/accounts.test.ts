// Several machines and Pi itself with one account, on a real server: who is asked, and what comes out.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	owner as machineOwner,
	type PagePerson,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { AccountLimits } from "../contract.ts";
import { box, claude, codex, MACHINES, timesAsked } from "./boxes.ts";
import {
	answering,
	asPerson,
	CLAUDE_TOKEN,
	CLAUDE_USAGE,
	MAIL,
	ORGANIZATION,
	piOf,
	ROOT,
	signedIn,
	signIn,
} from "./world.ts";

const HARNESSES = fileURLToPath(new URL("../../pi-antigravity/", import.meta.url));
let t: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
const boxes: Awaited<ReturnType<typeof box>>[] = [];
let refuses = false;
const net = answering({
	[CLAUDE_TOKEN]: signedIn,
	[CLAUDE_USAGE]: () =>
		refuses
			? { status: 403, body: {} }
			: { body: { limits: [{ kind: "session", group: "session", percent: 41, resets_at: null }] } },
});
const logged: string[] = [];
const info = console.info;

before(async () => {
	console.info = (...all) => void logged.push(all.join(" "));
	t = await testServer({ plugins: [ROOT, HARNESSES, MACHINES] }, context);
	owner = await machineOwner(t, context);
	pi = await piOf(t);
	const mine = { mail: MAIL, of: ORGANIZATION, week: 9 };
	const chat = { mail: "ana@example.com", of: "workspace-1", week: 9 };
	const add = async (name: string, sign?: (home: string) => void, off = false) =>
		boxes.push(await box(t, owner, pi, name, sign, off));
	await add("uno", (home) => {
		claude(home, { ...mine, short: 42 });
		codex(home, { ...chat, short: 11 });
	});
	await add("dos", (home) => {
		claude(home, { ...mine, short: 43 });
		codex(home, { ...chat, short: 12 });
	});
	await add("tres", (home) => {
		claude(home, { ...mine, mail: "luz@example.com", short: 77 });
		codex(home, { ...chat, mail: null, short: 0 });
	});
	await add("cuatro", (home) => claude(home, { mail: "ana@example.com", short: 50, week: 1 }));
	await add("cinco", undefined, true);
});
after(async () => {
	console.info = info;
	net.stop();
	await t.close(context);
});

const settled = (all: readonly AccountLimits[], count: number) =>
	all.filter(({ account }) => account === "known").length === count && all.every(({ state }) => state !== "waiting");

it("one entry for each account, asked on one machine alone", async () => {
	const [all, apart] = await asPerson(t, owner, pi, async (ref, ctx) => {
		const all = await until(ref.accounts, (each) => settled(each, 3), within("the accounts", ctx));
		return [all, await until(ref.apart, (lines) => lines.length === 2, within("those apart", ctx))] as const;
	});
	const known = all.filter(({ account }) => account === "known");
	const placesOf = ({ places }: AccountLimits) =>
		places
			.map(({ machine }) => machine)
			.sort()
			.join();
	const [ana, luz] = ["dos,uno", "tres"].map(
		(places) => known.find((each) => each.family === "anthropic" && placesOf(each) === places)!,
	);
	assert.ok(ana!.windows[0]!.percent === 42 || ana!.windows[0]!.percent === 43);
	assert.equal(luz!.windows[0]!.percent, 77);
	assert.deepEqual([ana!.hint, luz!.hint], ["pe…", "lu…"]);
	const chat = known.find(({ family }) => family === "chatgpt")!;
	assert.deepEqual([placesOf(chat), chat.hint], ["dos,uno", ""]);
	assert.deepEqual(all.filter(({ account }) => account === "unknown").map(placesOf), ["cuatro"]);
	assert.deepEqual(apart.map(({ machine, why }) => `${machine} ${why}`).sort(), ["cinco offline", "tres signIn"]);
	for (const name of ["claude", "codex"] as const)
		assert.equal(timesAsked(boxes[0]!.home, name) + timesAsked(boxes[1]!.home, name), 1, `${name}, once for both`);
	const said = JSON.stringify([all, apart, logged]);
	assert.doesNotMatch(said, new RegExp(`example\\.com|${ORGANIZATION}|workspace-1|user-`));
});

it("Pi's own provider of that account joins it", async () => {
	const provider = await signIn(t, owner, pi, "anthropic", { method: "oauth", name: "Anthropic", answers: ["code"] });
	const joined = await asPerson(t, owner, pi, async (ref, ctx) => {
		const find = (all: readonly AccountLimits[]) => all.find(({ providers }) => providers.includes(provider));
		const all = await until(
			ref.accounts,
			(each) => find(each)?.account === "known" && find(each)!.state === "ok",
			within("the join", ctx),
		);
		return find(all)!;
	});
	assert.equal(joined.name, "Anthropic");
	assert.deepEqual(new Set(joined.places.map(({ machine }) => machine)), new Set(["uno", "dos", ""]));
});

it("one that is off, or Pi's own refused, leaves the account to another machine", async () => {
	const busy = timesAsked(boxes[0]!.home, "codex") === 1 ? 0 : 1;
	boxes[busy]!.off();
	const other = boxes[1 - busy]!;
	// As if its turn had come: by hand it is a minute from the last.
	await new Promise((done) => setTimeout(done, 61_000));
	refuses = true;
	const told = await asPerson(t, owner, pi, async (ref, ctx) => {
		const before = await until(ref.accounts, (all) => all.length > 0, within("the accounts", ctx));
		const shared = before.filter(({ account, places }) => account === "known" && places.length > 1);
		await ref.refresh({}, ctx);
		const again = (all: readonly AccountLimits[]) =>
			shared.map(({ id, at }) => all.find((each) => each.id === id && each.at > at && each.state === "ok"));
		return again(
			await until(ref.accounts, (all) => !again(all).includes(undefined), within("the other machine", ctx)),
		);
	});
	assert.equal(told.length, 2);
	assert.equal(net.asked.filter(({ url }) => url.includes("/oauth/usage")).length, 1, "Pi's own was asked first");
	assert.notEqual(told.find((each) => each!.family === "anthropic")!.windows[0]!.percent, 41);
	assert.equal(timesAsked(other.home, "codex"), 1);
});

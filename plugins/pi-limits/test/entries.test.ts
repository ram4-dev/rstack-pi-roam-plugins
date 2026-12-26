import assert from "node:assert/strict";
import { it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { type Account, chatgptAccount, claudeAccount } from "../account.ts";
import { KINDS, type Provider, type Why } from "../contract.ts";
import { entriesOf, type Source, sourcesOf, type Told } from "../entries.ts";
import type { Known } from "../poller.ts";

const provider = (id: string, kind: string, name: string): Provider => ({
	...{ provider: id as ProviderId, kind: kind as Provider["kind"], type: id, name },
});
const PI = provider("pi", KINDS.anthropic, "Anthropic");
const CLAUDE = provider("cc", KINDS.claudeCode, "Claude Code");
const CODEX = provider("cx", KINDS.codex, "Codex");
const OPENCODE = provider("oc", KINDS.openCode, "OpenCode");
const machines = (...names: string[]) =>
	names.map((name) => ({ machine: name as MachineId, name, ready: !name.startsWith("off") }));
const sources = (providers: Provider[], ...names: string[]): Source[] =>
	sourcesOf("w" as WorkspaceId, providers, machines(...names));

const ORG = "0b0e7a4c-0000-4000-8000-000000000001";
const ANA = claudeAccount(ORG, "ana@example.com")!;
const LUZ = claudeAccount(ORG, "luz@example.com")!;
const ok = <T>(value: T): Known<T> => ({ state: "ok", why: "none", at: 1000, value });
const not = (why: Why): Known<never> => ({ state: "failed", why, at: 0, value: undefined });
const TOLD: Told = { windows: [{ minutes: 300, scope: "", percent: 40, resetsAt: 0 }], documented: true };
const entries = (all: Source[], who: Record<string, Known<Account>>, limits: Record<string, Known<Told>> = {}) =>
	entriesOf(all, { who: (id) => who[id], limits: (key) => limits[key] });

it("an account is its ids and never its figures; what comes out names nobody", () => {
	assert.equal(claudeAccount(ORG, "Ana@Example.com ")!.key, ANA.key);
	assert.notEqual(LUZ.key, ANA.key, "two of one organization have a limit each");
	assert.equal(claudeAccount(ORG, ""), undefined);
	assert.equal(claudeAccount(undefined, "ana@example.com"), undefined);
	assert.equal(chatgptAccount("w", null, "ana@example.com"), undefined);
	assert.notEqual(chatgptAccount("w", "u", "")!.key, chatgptAccount("x", "u", "")!.key);
	assert.deepEqual([ANA.letters, claudeAccount(ORG, "x@y.z")!.letters], ["an…", "x…"]);
	assert.doesNotMatch(JSON.stringify([ANA, LUZ]), /example|0b0e7a4c|ana|luz/);
});

it("one account on three machines and in Pi is one entry, which says where it is", () => {
	const { accounts, apart } = entries(
		sources([CLAUDE, PI], "uno", "dos", "off-tres"),
		{ "cc@uno": ok(ANA), "cc@dos": ok(ANA), "cc@off-tres": ok(ANA), pi: ok(ANA) },
		{ [ANA.key]: ok(TOLD) },
	);
	assert.equal(accounts.length, 1);
	const [one] = accounts;
	assert.deepEqual([one!.id, one!.name, one!.hint, one!.state], [ANA.key, "Anthropic", "", "ok"]);
	assert.deepEqual(one!.providers, ["cc", "pi"]);
	assert.deepEqual(
		one!.places.map(({ machine, reached }) => `${machine}${reached ? "" : " no"}`),
		["uno", "dos", "off-tres no", ""],
	);
	assert.deepEqual(apart, []);
});

it("two accounts stay two, each with what tells it apart", () => {
	const who = { "cc@uno": ok(ANA), "cc@dos": ok(LUZ) };
	const { accounts } = entries(sources([CLAUDE], "uno", "dos"), who);
	assert.deepEqual(
		accounts.map(({ id, hint, state }) => [id, hint, state]),
		[
			[ANA.key, "an…", "waiting"],
			[LUZ.key, "lu…", "waiting"],
		],
	);
	const other = claudeAccount("another", "ana@example.com")!;
	const same = entries(sources([CLAUDE], "uno", "dos"), { ...who, "cc@dos": ok(other) }).accounts;
	assert.match(same.map(({ hint }) => hint).join(), /^an…[0-9a-f]{3},an…[0-9a-f]{3}$/);
	assert.notEqual(same[0]!.hint, same[1]!.hint);
});

it("one that doesn't say whose it is joins nobody", () => {
	const { accounts } = entries(
		sources([CLAUDE], "uno", "dos"),
		{ "cc@uno": ok(ANA), "cc@dos": not("noAccount") },
		{ [ANA.key]: ok(TOLD), "cc@dos": ok(TOLD) },
	);
	assert.deepEqual(
		accounts.map(({ id, account, places }) => [id, account, places.map(({ machine }) => machine).join()]),
		[
			[ANA.key, "known", "uno"],
			["cc@dos", "unknown", "dos"],
		],
	);
});

it("off, signed out, without the program: a line each, and no entry", () => {
	const { accounts, apart } = entries(sources([CLAUDE, CODEX, OPENCODE], "uno", "off-dos", "tres"), {
		...{ "cc@uno": ok(ANA), "cc@tres": not("signIn") },
		...{ "cx@uno": not("notInstalled"), "cx@tres": not("signIn") },
	});
	assert.deepEqual(
		accounts.map(({ id, state, why }) => [id, state, why]),
		[
			[ANA.key, "waiting", "none"],
			["oc", "silent", "noReport"],
		],
	);
	assert.deepEqual(apart, [
		{ machine: "off-dos", why: "offline", names: ["Claude Code", "Codex"] },
		{ machine: "tres", why: "signIn", names: ["Claude Code", "Codex"] },
	]);
	const nowhere = entries(sources([CODEX], "uno", "dos"), {
		...{ "cx@uno": not("notInstalled"), "cx@dos": not("notInstalled") },
	});
	assert.deepEqual([nowhere.accounts.map(({ id, why }) => [id, why]), nowhere.apart], [[["cx", "notInstalled"]], []]);
});

it("while it is asked whose they are, one waits for all of a family", () => {
	const all = sources([CLAUDE, PI], "uno", "dos");
	const { accounts } = entries(all, {});
	assert.deepEqual(
		accounts.map(({ id, account, state }) => [id, account, state]),
		[["anthropic:", "asking", "waiting"]],
	);
	assert.deepEqual(
		entries(all, { "cc@uno": ok(ANA) }).accounts.map(({ id }) => id),
		[ANA.key],
	);
});

it("off everywhere, it keeps what it said last", () => {
	const off = entries(sources([CLAUDE], "off-uno"), { "cc@off-uno": ok(ANA) }, { [ANA.key]: ok(TOLD) }).accounts[0]!;
	assert.deepEqual([off.state, off.why, off.at, off.windows.length], ["failed", "offline", 1000, 1]);
});

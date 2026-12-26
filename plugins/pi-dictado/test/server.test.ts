// The plugin in a real server, with This device as the machine that has Hex.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner as machineOwner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Dictation, RATE } from "../contract.ts";
import { askedOfHex, HOME, installHex, removeHex, tellHex } from "./apart.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const NOWHERE = "00000000-0000-7000-8000-000000000000" as MachineId;
const SAID = { model: "", language: "es" as const, terms: [{ write: "PR", heard: ["pi ar"] }] };
let t: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
let here: MachineId;

type Dictating = Reference<typeof Dictation>;
const as = <T>(who: PagePerson, fn: (ref: Dictating, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(async (ctx) => fn(await ctx.get(Dictation, { workspace: pi }), ctx), context, { principal: who });

before(async () => {
	installHex();
	t = await testServer({ plugins: [ROOT] }, context);
	owner = await machineOwner(t, context);
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	here = await t.host.root(
		async (ctx) => {
			const ref = await ctx.get(Machines, { workspace: pi });
			const { rows } = await until(ref.machines, ({ rows }) => rows.length > 0, within("a machine", ctx));
			return rows[0]!.machine;
		},
		context,
		{ principal: owner },
	);
});
after(() => t.close(context));
beforeEach(() => {
	installHex();
	tellHex({ says: "Eh, mergeá la pi ar del Inbox, no la del worker." });
});

const seconds = (n: number) => Buffer.alloc(n * RATE * 2, 1).toString("base64");
/** A recording of two seconds, sent as the page does, up to its text. */
async function dictate(ref: Dictating, ctx: Ctx<PiRoamPrincipal>, machines = [here], given = {}) {
	const { take } = await ref.begin({ machines, clean: true }, ctx);
	await ref.record({ take, from: 0, samples: seconds(1) }, ctx);
	await ref.record({ take, from: RATE, samples: seconds(1) }, ctx);
	return ref.finish({ take, ...SAID, ...given }, ctx);
}
const left = () => readdirSync(join(HOME, "tmp")).filter((name) => name.startsWith("pi-dictation"));
async function gone() {
	for (let tries = 0; left().length > 0 && tries < 50; tries++) await new Promise((done) => setTimeout(done, 100));
	assert.deepEqual(left(), []);
}

it("heard with the person's words, clean, and with the original beside it", async () => {
	const heard = await as(owner, (ref, ctx) => dictate(ref, ctx));
	assert.deepEqual(heard, {
		why: "none",
		machine: here,
		raw: "Eh, mergeá la PR del Inbox, no la del worker.",
		text: "Mergeá la PR del Inbox, no la del worker.",
		removed: ["eh"],
	});
	const [asked] = askedOfHex();
	assert.deepEqual(asked!.args.slice(2), ["--language", "es", "--json"]);
	assert.deepEqual([asked!.bytes, asked!.mode], [44 + 2 * RATE * 2, "700"]);
	await gone();
});

it("the model chosen is told for that one call; cleaning off leaves it as heard", async () => {
	const heard = await as(owner, async (ref, ctx) => {
		const { take } = await ref.begin({ machines: [here], clean: false }, ctx);
		await ref.record({ take, from: 0, samples: seconds(1) }, ctx);
		return ref.finish({ take, ...SAID, model: "whisper_turbo" }, ctx);
	});
	assert.deepEqual([heard.text, heard.removed], [heard.raw, []]);
	assert.deepEqual(askedOfHex()[0]!.args.slice(2), ["--language", "es", "--model", "whisper_turbo", "--json"]);
});

it("Hex busy with a dictation of its own is waited for", async () => {
	tellHex({ says: "listo", busy: 2 });
	const heard = await as(owner, (ref, ctx) => dictate(ref, ctx));
	assert.equal(heard.text, "listo");
	assert.equal(askedOfHex().length, 3);
});

it("says why it couldn't, and nothing of it stays", async () => {
	const why = async (machines = [here]) => (await as(owner, (ref, ctx) => dictate(ref, ctx, machines))).why;
	tellHex({ code: "model-unavailable" });
	assert.equal(await why(), "model");
	tellHex({ code: "no-speech" });
	assert.deepEqual(await as(owner, async (ref, ctx) => (await dictate(ref, ctx)).text), "");
	removeHex();
	assert.equal(await why(), "notInstalled");
	assert.equal(await why([NOWHERE]), "noAccess");
	await gone();
});

it("the other machine is asked when the first can't", async () => {
	const heard = await as(owner, (ref, ctx) => dictate(ref, ctx, [NOWHERE, here], { model: "whisper_turbo" }));
	assert.deepEqual([heard.why, heard.machine], ["none", here]);
});

it("another's take can't be named, and a machine they may not use hears nothing of theirs", async () => {
	const guest = await person(t, { name: "Ana", in: [pi], role: "viewer" }, context);
	await as(owner, async (mine, ctx) => {
		const { take } = await mine.begin({ machines: [here], clean: true }, ctx);
		await mine.record({ take, from: 0, samples: seconds(1) }, ctx);
		await as(guest, async (hers, ctx) => {
			await assert.rejects(hers.finish({ take, ...SAID }, ctx));
			await assert.rejects(hers.record({ take, from: RATE, samples: "" }, ctx));
			assert.equal((await dictate(hers, ctx)).why, "noAccess");
			assert.equal((await hers.models({ machine: here }, ctx)).why, "noAccess");
		});
		assert.equal((await mine.finish({ take, ...SAID }, ctx)).why, "none");
		// It ended with its text.
		await assert.rejects(mine.finish({ take, ...SAID }, ctx));
	});
});

it("dropped or left half way, it goes from the machine too", async () => {
	await as(owner, async (ref, ctx) => {
		const { take } = await ref.begin({ machines: [here], clean: true }, ctx);
		assert.equal((await ref.opened({ take }, ctx)).why, "none");
		assert.equal(left().length, 1);
		await ref.drop({ take }, ctx);
		await gone();
		await ref.begin({ machines: [here], clean: true }, ctx);
	});
	await gone();
});

it("only the models installed there; a model's name is a name", async () => {
	await as(owner, async (ref, ctx) => {
		const { why, models } = await ref.models({ machine: here }, ctx);
		assert.deepEqual([why, models.map(({ id }) => id)], ["none", ["parakeet_v3", "whisper_turbo"]]);
		await assert.rejects(dictate(ref, ctx, [here], { model: "$(reboot)" }));
	});
});

it("neither what was said nor the recording is in anything Pi keeps", async () => {
	tellHex({ says: "palabra secretisima" });
	await as(owner, (ref, ctx) => dictate(ref, ctx));
	const files = readdirSync(t.dataDir, { recursive: true, withFileTypes: true }).filter((each) => each.isFile());
	assert.ok(files.length > 0);
	for (const { parentPath, name } of files) {
		const file = readFileSync(join(parentPath, name));
		assert.equal(file.includes("secretisima") || file.includes(seconds(1).slice(0, 200)), false, name);
	}
});

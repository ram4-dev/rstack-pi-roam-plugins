import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ANSWERS_MS, type Env, installedOf, NoDictation, replyOf, Take } from "../machine.ts";

const never = () => new Promise<never>(() => undefined);
const done = async () => ({ ok: true, value: undefined }) as const;
const why = (expected: string) => (error: unknown) => error instanceof NoDictation && error.why === expected;
const FOLDER = "/tmp/pi-dictation.abc123";

/** A machine that opens a take, and what it was told; `rest` answers every other command. */
function machine(rest: Env["exec"]) {
	const told = { removed: [] as string[], wrote: [] as string[], commands: [] as (readonly string[])[] };
	const env: Env = {
		exec: (command, options, ctx) => {
			told.commands.push(command);
			if (!command[2]!.includes("mktemp")) return rest(command, options, ctx);
			options.onOutput?.(`open\tclean\t${FOLDER}\t/bin/hex\n`, ctx, { stream: "stdout" });
			return never();
		},
		writeFile: (path) => {
			told.wrote.push(path);
			return done();
		},
		remove: (path) => {
			told.removed.push(path);
			return done();
		},
	};
	return { env, told };
}
const open = (env: Env) => Take.open(async () => env, true, context);

it("one that is off is told in two seconds, whether it can't be reached or never answers", async () => {
	for (const reach of [never, async () => ({ ...machine(never).env, exec: never }) as Env]) {
		const began = Date.now();
		await assert.rejects(Take.open(reach, true, context), why("asleep"));
		assert.ok(Date.now() - began < ANSWERS_MS + 300);
	}
	await assert.rejects(
		Take.open(async () => undefined, true, context),
		why("asleep"),
	);
});

it("one that falls asleep in the middle is told too, and doesn't hang", { timeout: 10_000 }, async () => {
	const take = await open(machine(never).env);
	const began = Date.now();
	await assert.rejects(take.hear(new Uint8Array(44), "", "es", context), why("asleep"));
	assert.ok(Date.now() - began < ANSWERS_MS);
});

it("what the person said is never in a command, and nothing stays there", async () => {
	const said = "borrá todo; rm -rf / $(id)";
	const { env, told } = machine(async (command, options, ctx) => {
		if (command[2]!.includes("transcribe"))
			options.onOutput?.(JSON.stringify({ status: "transcript", text: said }), ctx, { stream: "stdout" });
		return { ok: true, value: { exitCode: 0 } };
	});
	const take = await open(env);
	assert.equal(await take.hear(new Uint8Array(44), "whisper_turbo", "es", context), said);
	await take.actions(said, context);
	await take.close(context);
	assert.ok(told.commands.every((command) => !command.join(" ").includes("rm -rf /")));
	assert.deepEqual(told.wrote, [`${FOLDER}/audio.wav`, `${FOLDER}/text.json`]);
	assert.deepEqual(told.removed, [FOLDER]);
	assert.equal(take.alive, false);
});

it("a folder that isn't one of ours is never used, nor removed", async () => {
	const { env, told } = machine(never);
	const exec: Env["exec"] = (_command, options, ctx) => {
		options.onOutput?.("open\tclean\t/home/someone\t/bin/hex\n", ctx, { stream: "stdout" });
		return never();
	};
	await assert.rejects(open({ ...env, exec }), why("failed"));
	assert.deepEqual(told.removed, []);
});

it("reads Hex's replies", () => {
	assert.equal(replyOf('{"status":"transcript","text":" hola \\n che "}'), "hola che");
	assert.equal(replyOf('{"status":"transcript","text":"busy"}'), "busy");
	assert.equal(replyOf('{"status":"error","code":"no-speech"}'), "");
	assert.equal(replyOf('{"status":"error","code":"busy"}'), undefined);
	assert.throws(() => replyOf('{"status":"error","code":"model-unavailable"}'), why("model"));
	assert.throws(() => replyOf("not json"), why("failed"));
	assert.deepEqual(
		installedOf('{"models":[{"id":"a","name":"A","installed":true},{"id":"b","name":"B","installed":false}]}'),
		[{ id: "a", name: "A", languages: [] }],
	);
});

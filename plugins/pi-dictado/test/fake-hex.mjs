// Hex's CLI as the plugin uses it: `--version`, `transcribe`, `model list` and `dev cleanup-eval`, whose model here would
// delete every word there is.
import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { tokensOf } from "../words.ts";

const HOME = process.env.HOME;
const args = process.argv.slice(2);
/** Hex prints its replies over several lines, and the cleanup its own on one. */
const reply = (value) => process.stdout.write(`${JSON.stringify(value, undefined, 2)}\n`);
const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

if (args[0] === "--version") process.stdout.write("hex 3.8.1\n");
else if (args[0] === "model")
	reply({
		version: 6,
		status: "models",
		models: [
			{ id: "parakeet_v3", name: "Parakeet v3", installed: true, languages: ["en", "es"] },
			{ id: "whisper_turbo", name: "Whisper large-v3-turbo", installed: true, languages: ["en", "es"] },
			{ id: "other", name: "Not here", installed: false, languages: ["en"] },
		],
	});
else if (args[0] === "transcribe") {
	const told = JSON.parse(readFileSync(join(HOME, "told.json"), "utf8"));
	const file = readFileSync(args[1]);
	const mode = (statSync(dirname(args[1])).mode & 0o777).toString(8);
	appendFileSync(join(HOME, "asked.jsonl"), `${JSON.stringify({ args, bytes: file.length, mode })}\n`);
	if (told.takes) await new Promise((done) => setTimeout(done, told.takes));
	if (told.busy > 0) {
		writeFileSync(join(HOME, "told.json"), JSON.stringify({ ...told, busy: told.busy - 1 }));
		reply({ version: 6, status: "error", code: "busy", message: "busy" });
		process.exit(1);
	}
	if (told.code) {
		reply({ version: 6, status: "error", code: told.code, message: told.code });
		process.exit(1);
	}
	reply({ version: 6, status: "transcript", text: told.says });
} else if (args[0] === "dev")
	for await (const line of createInterface({ input: process.stdin })) {
		const { id, text } = JSON.parse(line);
		say({ id, rendered: "", actions: [tokensOf(text).map(() => "DeleteRestart")], trace: [], latency_ms: 1 });
	}

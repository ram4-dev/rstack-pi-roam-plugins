// The captain's view of `captain-view.tsx` as a plugin of its own, in a folder of its own: Pi refuses one inside another.
import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CAPTAIN_APP = "ram4-test.captainview.app";

export async function captainStandIn(): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "captain-view-"));
	const manifest = {
		name: "ram4-test.captainview",
		version: "0.0.1",
		title: "Captain stand-in",
		description: "A conversation with no session area around it, and a log beside it.",
	};
	await writeFile(join(folder, "plugin.json"), JSON.stringify(manifest));
	await writeFile(
		join(folder, "package.json"),
		JSON.stringify({ name: "captain-view", version: "0.0.1", type: "module" }),
	);
	await cp(fileURLToPath(new URL("./captain-view.tsx", import.meta.url)), join(folder, "web.tsx"));
	return folder;
}

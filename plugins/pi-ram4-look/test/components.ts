// `components-page.tsx` as a plugin of its own, in a folder of its own: Pi refuses one inside another.
import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export async function componentsPage(): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "components-page-"));
	const manifest = {
		name: "ram4-test.components",
		version: "0.0.1",
		title: "Components",
		description: "Every component the look dresses, on one page.",
	};
	await writeFile(join(folder, "plugin.json"), JSON.stringify(manifest));
	await writeFile(
		join(folder, "package.json"),
		JSON.stringify({ name: "components-page", version: "0.0.1", type: "module" }),
	);
	await cp(fileURLToPath(new URL("./components-page.tsx", import.meta.url)), join(folder, "web.tsx"));
	return folder;
}

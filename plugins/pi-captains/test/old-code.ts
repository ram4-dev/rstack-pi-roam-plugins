// The plugin as it was at a commit of this repository, and as it is now, in a folder of a test's own: for the tests of
// an update. All comes from git and from where this clone finds its packages, wherever it and TMPDIR are.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const git = (...args: string[]) =>
	execFileSync("git", ["-C", ROOT, ...args], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });

/** Whether this clone has `commit`: one that isn't whole, or another repository's, may not. */
export function hasCommit(commit: string): boolean {
	try {
		git("cat-file", "-e", `${commit}^{commit}`);
		return true;
	} catch {
		return false;
	}
}

/** The nearest `node_modules` with Pi Roam in it, as Node looks for it from here. */
function packages(): string {
	for (let at = resolve(ROOT); ; at = dirname(at)) {
		const found = join(at, "node_modules");
		if (existsSync(join(found, "@earendil-works", "pi-roam"))) return found;
		if (at === dirname(at)) throw new Error("no node_modules with @earendil-works/pi-roam: see CONTRIBUTING.md");
	}
}

const unpack = (archive: Buffer, folder: string) => execFileSync("tar", ["-x", "-C", folder], { input: archive });

/** A folder for the plugin in `work`, its code to be put there by `putOld` and `putNew`. */
export function pluginFolder(work: string) {
	const folder = join(resolve(work), "plugins", "pi-captains");
	mkdirSync(folder, { recursive: true });
	symlinkSync(packages(), join(folder, "node_modules"));
	return {
		folder,
		putOld: (commit: string) => {
			// From the top: in a folder git gives of a tree only what has that folder's name. And a commit from before this
			// repository has the plugin there.
			const [here, top] = ["--show-prefix", "--show-toplevel"].map((what) =>
				git("rev-parse", what).toString().trim(),
			);
			const inside = git("ls-tree", "--full-tree", "--name-only", commit, here!).length > 0;
			const tree = inside ? `${commit}:${here!.replace(/\/$/, "")}` : `${commit}^{tree}`;
			unpack(git("-C", top!, "archive", "--format=tar", tree), folder);
			if (!existsSync(join(folder, "contract.ts"))) throw new Error(`git gave no plugin at ${commit}`);
		},
		putNew: () => {
			// What is linked for this clone's own use is no part of the plugin.
			const files = git("ls-files", "-co", "--exclude-standard", "--exclude=node_modules", "-z");
			unpack(
				execFileSync("tar", ["-c", "-C", ROOT, "--null", "-T", "-"], { input: files, maxBuffer: 1 << 28 }),
				folder,
			);
		},
		contract: async () =>
			(await import(pathToFileURL(join(folder, "contract.ts")).href)) as typeof import("../contract.ts"),
	};
}

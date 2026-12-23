// Which Pi this is, so that a copy of its data doesn't run the same automations beside it. Pi's backup carries the
// stores and not this file; a copy of the whole data directory carries it, but to another machine, path or inode.
// Not told apart: a whole disk cloned with the machine's own id.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const FILE = "automations-pi.json";
const run = promisify(execFile);

async function machineId(): Promise<string> {
	try {
		if (process.platform === "linux") return (await readFile("/etc/machine-id", "utf8")).trim();
		if (process.platform === "darwin") {
			const { stdout } = await run("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { timeout: 5_000 });
			return /"IOPlatformUUID" = "([^"]+)"/.exec(stdout)?.[1] ?? "";
		}
	} catch {
		// It has none to tell: its path and the file still say.
	}
	return "";
}

async function tokenIn(path: string): Promise<string | undefined> {
	try {
		const { token } = JSON.parse(await readFile(path, "utf8")) as { token?: unknown };
		return typeof token === "string" && token !== "" ? token : undefined;
	} catch (error) {
		// Missing or torn: another Pi, as far as anyone can tell. Any other failure is no answer.
		if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
}

export async function identityOf(dataDir: string): Promise<string> {
	const folder = await realpath(dataDir);
	const path = join(folder, FILE);
	let token = await tokenIn(path);
	if (token === undefined) {
		token = randomUUID();
		await writeFile(`${path}.tmp`, JSON.stringify({ token }), { mode: 0o600 });
		await rename(`${path}.tmp`, path);
	}
	const { ino } = await stat(path);
	return [token, await machineId(), folder, ino].join("|");
}

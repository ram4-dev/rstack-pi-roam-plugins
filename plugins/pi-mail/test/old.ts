// Mail 0.4.1 as it was published, from this repository's history: what makes the copies that the tests of the update open.
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./world.ts";

export const OLD = "967d526";
/** 0.5.0: it knows who waits, by another rule. */
export const BEFORE = "3884270";
/** 0.5.1: it knows who may be a person, and counts who waits for an answer. */
export const LAST = "d13e2fd";
/** 0.5.3: it only reads. */
export const READS = "c4652a6";
export function oldPlugin(version = OLD): { readonly work: string; readonly folder: string } {
	const work = mkdtempSync(join(tmpdir(), "mail-old-"));
	const folder = join(work, "pi-mail");
	mkdirSync(folder);
	execSync(`git -C "${ROOT}" archive ${version} | tar x -C "${folder}"`);
	symlinkSync(join(ROOT, "node_modules"), join(work, "node_modules"));
	return { work, folder };
}
export const fromOld = async <T>(folder: string, file: string): Promise<T> =>
	(await import(pathToFileURL(join(folder, file)).href)) as T;

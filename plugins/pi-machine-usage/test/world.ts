// A real server with machines of the test's own, each told what to answer (`machines/`), and this plugin beside them.
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import type { PagePerson, TestServer } from "@earendil-works/pi-roam/v1/testing";
import { Usage } from "../contract.ts";
import { type Says, shared, TestMachine } from "./machines/contract.ts";

const PLUGIN = fileURLToPath(new URL("../", import.meta.url));
/** A plugin lies in no other plugin's folder: both run from copies, gone with the tests. */
const COPIES = realpathSync(mkdtempSync(join(tmpdir(), "machine-usage-")));
process.once("exit", () => rmSync(COPIES, { recursive: true, force: true }));
export const ROOT = join(COPIES, "pi-machine-usage");
export const MACHINES = join(COPIES, "test-machines");
cpSync(PLUGIN, ROOT, {
	recursive: true,
	filter: (path) => !["node_modules", "test"].includes(relative(PLUGIN, path).split("/")[0]!),
});
cpSync(join(PLUGIN, "test/machines"), MACHINES, { recursive: true });

export const asServer = <T>(t: TestServer, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
export const piOf = (t: TestServer) => asServer(t, async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));

/** A machine named `name` at `workspace` that answers as `says`. */
export async function machine(t: TestServer, by: PagePerson, workspace: WorkspaceId, name: string, says: Says) {
	const id: MachineId = await asServer(
		t,
		async (ctx) =>
			(
				await makeThing(
					await ctx.get(Things, {}),
					TestMachine,
					{ workspace, name, input: {}, by: { kind: "person", person: by.person } },
					ctx,
				)
			).thing,
	);
	shared().says.set(id, says);
	return id;
}

export const asPerson = <T>(
	t: TestServer,
	person: PagePerson,
	workspace: WorkspaceId,
	fn: (ref: Reference<typeof Usage>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => t.host.root(async (ctx) => fn(await ctx.get(Usage, { workspace }), ctx), context, { principal: person });

/** Waits until `ready` answers something, for at most `seconds`. */
export async function eventually<T>(what: string, ready: () => T | undefined | false, seconds = 20): Promise<T> {
	for (let tries = 0; tries < seconds * 20; tries++) {
		const value = ready();
		if (value !== undefined && value !== false) return value;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new Error(`not yet: ${what}`);
}

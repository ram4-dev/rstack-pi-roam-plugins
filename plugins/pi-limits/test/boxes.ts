// Machines for the tests, each with a home of its own where its CLIs are signed in as the test says. The CLIs are
// stand-ins that answer as the real ones do, and write down what they were asked. Every account is invented.
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import type { PagePerson, TestServer } from "@earendil-works/pi-roam/v1/testing";
import { shared, TestMachine } from "./machines/contract.ts";
import { asServer } from "./world.ts";

/** A plugin lies in no other plugin's folder: this one runs from a copy, gone with the tests. */
const COPIES = realpathSync(mkdtempSync(join(tmpdir(), "limits-boxes-")));
process.once("exit", () => rmSync(COPIES, { recursive: true, force: true }));
export const MACHINES = join(COPIES, "test-machines");
cpSync(fileURLToPath(new URL("./machines", import.meta.url)), MACHINES, { recursive: true });

export type SignedIn = {
	/** The person's mail; `null`: nobody is signed in. */
	readonly mail: string | null;
	/** The organization or the workspace; left out: the CLI doesn't say. */
	readonly of?: string;
	readonly short: number;
	readonly week: number;
};

const write = (home: string, name: string, script: string) => {
	const bin = join(home, ".local/bin");
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, name), `#!/bin/sh\necho "$*" >> "$HOME/${name}-asked"\n${script}`);
	chmodSync(join(bin, name), 0o755);
};
const later = (hours: number) => Math.round(Date.now() / 1000) + Math.round(hours * 3600);

export function claude(home: string, { mail, of, short, week }: SignedIn): void {
	const status =
		mail === null
			? { loggedIn: false }
			: { loggedIn: true, authMethod: "claude.ai", email: mail, ...(of === undefined ? {} : { orgId: of }) };
	const limits = [
		{ kind: "session", group: "session", percent: short, resets_at: new Date(later(2.4) * 1000).toISOString() },
		{ kind: "weekly_all", group: "weekly", percent: week, resets_at: new Date(later(76) * 1000).toISOString() },
	];
	const report = mail === null ? "" : JSON.stringify({ usage_report: { rate_limits: { limits } } });
	write(
		home,
		"claude",
		`case "$1" in auth) echo '${JSON.stringify(status, null, 2)}' ;; *) echo '${report}' ;; esac\n`,
	);
}

export function codex(home: string, { mail, of, short, week }: SignedIn): void {
	const account = {
		id: 3,
		result: {
			...{
				requiresOpenaiAuth: true,
				account: mail === null ? null : { type: "chatgpt", email: mail, planType: "pro" },
			},
			...(mail === null || of === undefined
				? {}
				: { userId: `user-${mail}`, workspaceRouting: { chatgptAccountId: of } }),
		},
	};
	const windows = {
		primary: { usedPercent: short, windowDurationMins: 300, resetsAt: later(1.1) },
		secondary: { usedPercent: week, windowDurationMins: 10080, resetsAt: later(69) },
	};
	const limits =
		mail === null ? { id: 2, error: { code: -32600, message: "no" } } : { id: 2, result: { rateLimits: windows } };
	write(
		home,
		"codex",
		`while read -r line; do case "$line" in
*account/read*) echo '${JSON.stringify(account)}' ;;
*account/rateLimits/read*) echo limits >> "$HOME/codex-asked"; echo '${JSON.stringify(limits)}' ;;
esac; done\n`,
	);
}

/** How many times a machine's CLI was asked for its limits, which is the work of it. */
export function timesAsked(home: string, name: "claude" | "codex"): number {
	const file = join(home, `${name}-asked`);
	if (!existsSync(file)) return 0;
	return readFileSync(file, "utf8")
		.split("\n")
		.filter((line) => (name === "claude" ? line.startsWith("-p /usage") : line === "limits")).length;
}

/** A machine named `name` at `workspace`; `sign`: signs its CLIs in, in the home it is given. */
export async function box(
	t: TestServer,
	by: PagePerson,
	workspace: WorkspaceId,
	name: string,
	sign: (home: string) => void = () => undefined,
	off = false,
): Promise<{ readonly machine: MachineId; readonly home: string; readonly off: () => void }> {
	const home = join(COPIES, `home-${name}`);
	mkdirSync(home, { recursive: true });
	sign(home);
	const machine: MachineId = await asServer(t, async (ctx) => {
		const things = await ctx.get(Things, {});
		const input = { workspace, name, input: {}, by: { kind: "person", person: by.person } } as const;
		return (await makeThing(things, TestMachine, input, ctx)).thing;
	});
	shared().homes.set(machine, home);
	if (off) shared().off.add(machine);
	return { machine, home, off: () => void shared().off.add(machine) };
}

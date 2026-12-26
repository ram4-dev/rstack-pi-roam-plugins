// Looks at the machines sessions work on: one past its limits is told to Pi's owner, with what takes the most there and
// of which session, once until it is well again.

import { type Ctx, epochNow, type PiRoamPrincipal, type SessionId, until, Workspace } from "@earendil-works/pi-roam/v1";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { Strained } from "./contract.ts";
import { braked, swapping } from "./limits.ts";
import type { Heavy } from "./measure.ts";
import type { Machine, Placer } from "./placer.ts";
import { balancerPlugin } from "./plugin.ts";
import { BalancerStore } from "./store.ts";
import { workingNow } from "./taken.ts";

type Root = Ctx<PiRoamPrincipal>;

export const WATCH_MS = Number(process.env.RAM4_BALANCER_LOOK_MS ?? 60_000);
/** Past its limits at two looks in a row: a moment's peak is told to nobody. */
const LASTS_MS = 50_000;
/** Well for this long, the next time is another. */
const WELL_MS = 10 * 60_000;

/** The programs that hold the most memory, without their arguments: those may hold a secret. */
const PROGRAMS = `LC_ALL=C; export LC_ALL
ps -axo pid=,rss=,comm= | sort -k2 -nr | head -12 | while read -r pid rss name; do
	at=$(readlink "/proc/$pid/cwd" 2>/dev/null) || at=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
	printf '%s\\t%s\\t%s\\n' "$rss" "$name" "\${at:--}"
done
exit 0`;

/** Why a machine is past its limits; `null`: it isn't. The CPU isn't one: busy for hours, it only goes slower. */
export function strainOf({ measured, rule, most }: Pick<Machine, "measured" | "rule" | "most">): string | null {
	if (measured === null) return null;
	const { ramGb, diskGb, memoryPressure } = measured;
	if (rule.minRamGb !== null && ramGb < rule.minRamGb)
		return `${ramGb} GB of RAM available, under the ${rule.minRamGb} to be left free`;
	if (memoryPressure) return braked(measured, most);
	const swap = swapping(measured, most);
	if (swap !== null) return swap;
	return rule.minDiskGb !== null && diskGb < rule.minDiskGb
		? `${diskGb} GB of disk free, under the ${rule.minDiskGb} to be left`
		: null;
}

type Working = { readonly session: SessionId; readonly folder: string };
export type Who = { readonly what: string; readonly ramGb: number; readonly session: SessionId | null };

/** The one session `folder` is of; `null`: none, or it can't be told. */
export function sessionAt(folder: string, working: readonly Working[]): SessionId | null {
	const inside = working.filter((each) => folder === each.folder || folder.startsWith(`${each.folder}/`));
	const longest = Math.max(...inside.map((each) => each.folder.length));
	const nearest = inside.filter((each) => each.folder.length === longest);
	return nearest.length === 1 ? nearest[0]!.session : null;
}

/** What takes the most memory, the heavy commands by their names; `programs`: lines of KB, name and folder. */
export function whoTakes(programs: string, heavy: readonly Heavy[], working: readonly Working[]): Who[] {
	const all = new Map<string, Who>();
	for (const { what, usedGb, folder } of heavy)
		all.set(`heavy ${all.size}`, { what, ramGb: usedGb, session: sessionAt(folder, working) });
	for (const line of programs.split("\n")) {
		const [kb, name = "", folder = "-"] = line.split("\t");
		// What a heavy command runs is in its count.
		if (!(Number(kb) > 0) || heavy.some((each) => each.folder !== "-" && each.folder === folder)) continue;
		const what = name.split("/").at(-1)!;
		const session = sessionAt(folder, working);
		const key = `${session} ${what}`;
		all.set(key, { what, session, ramGb: (all.get(key)?.ramGb ?? 0) + Number(kb) / 1024 ** 2 });
	}
	return [...all.values()]
		.map((each) => ({ ...each, ramGb: Math.round(each.ramGb * 10) / 10 }))
		.filter(({ ramGb }) => ramGb >= 0.1)
		.sort((a, b) => b.ramGb - a.ramGb)
		.slice(0, 5);
}

export async function watchMachines(placer: Placer, root: Root): Promise<void> {
	const store = await root.get(BalancerStore, {});
	const [{ all }, strains] = await Promise.all([placer.everywhere(root), store.strains({}, root)]);
	const now = epochNow();
	for (const one of all) {
		const machine = one.ids[0]!;
		const before = strains.find((each) => one.ids.includes(each.machine));
		const why = one.sessions > 0 || one.heavy.length > 0 ? strainOf(one) : null;
		if (why === null) {
			if (before === undefined || one.measured === null) continue;
			if (before.told && before.well === 0) await store.strain({ row: { ...before, well: now } }, root);
			else if (!before.told || now - before.well > WELL_MS) await store.unstrain({ machine: before.machine }, root);
			continue;
		}
		const row = { ...(before ?? { machine, since: now, told: false }), well: 0 };
		if (before === undefined || before.well !== 0) await store.strain({ row }, root);
		if (row.told || now - row.since < LASTS_MS) continue;
		await tell(placer, one, why, row.since, root);
		await store.strain({ row: { ...row, told: true } }, root);
	}
}

async function tell(placer: Placer, one: Machine, why: string, since: number, root: Root): Promise<void> {
	const things = await root.get(Things, {});
	const machine = one.ids[0]!;
	const working = (await workingNow(root)).filter((each) => one.ids.includes(each.machine));
	// One that has no memory left may not answer: it is told without that.
	const programs = await placer.run(machine, PROGRAMS, root).catch(() => "");
	const who = await Promise.all(
		whoTakes(programs, one.heavy, working).map(async (each) => ({
			...each,
			of: each.session === null ? "" : await nameOf(each.session, root),
		})),
	);
	const [pi, owner] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
	await raiseAsServer(
		things,
		Strained,
		{
			workspace: pi,
			input: { machine, name: one.name, why, sessions: one.sessions, who },
			// Pi shows this as it is, in no language of its own: the form says the reason in the reader's.
			why: one.name,
			by: { kind: "plugin", plugin: balancerPlugin.name },
			key: `strained:${machine}:${since}`,
			to: [owner],
		},
		root,
	);
}

const nameOf = async (session: SessionId, root: Root): Promise<string> =>
	(await until((await root.get(Workspace, { workspace: session })).info, () => true, root)).name;

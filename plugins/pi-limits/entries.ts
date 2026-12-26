// What each place asks and shows: one entry for each account, however many machines and providers are signed in with it,
// from what is known of whose each one is. Nothing here asks anything.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type Account, familyOf } from "./account.ts";
import { machineTells } from "./ask-machine.ts";
import { type AccountLimits, type Apart, KINDS, type LimitWindow, type Provider, type Why } from "./contract.ts";
import type { Known } from "./poller.ts";

/** A machine as far as an entry says it; `ready`: it can be asked now. */
export type Machine = { readonly machine: MachineId; readonly name: string; readonly ready: boolean };
/** One sign-in: a provider in Pi itself, or a harness on a machine. */
export type Source = {
	readonly id: string;
	readonly workspace: WorkspaceId;
	readonly provider: Provider;
	/** `null`: Pi asks the provider itself, or nobody can. */
	readonly machine: Machine | null;
	/** Whose accounts it may be of; `null`: it tells no limit. */
	readonly family: string | null;
};
/** What a question about limits answers. */
export type Told = { readonly windows: LimitWindow[]; readonly documented: boolean };
export type Knows = {
	readonly who: (source: string) => Known<Account> | undefined;
	/** By an account's key, or by a source's id where whose it is isn't known. */
	readonly limits: (key: string) => Known<Told> | undefined;
};

export function sourcesOf(
	workspace: WorkspaceId,
	providers: readonly Provider[],
	machines: readonly Machine[],
): Source[] {
	return providers.flatMap((provider): Source[] => {
		const { provider: id, kind } = provider;
		if (!machineTells(kind)) return [{ id, workspace, provider, machine: null, family: familyOf(kind) }];
		if (machines.length === 0) return [{ id, workspace, provider, machine: null, family: null }];
		return machines.map((machine) => ({
			...{ id: `${id}@${machine.machine}`, workspace, provider, machine, family: familyOf(kind) },
		}));
	});
}

export const reached = ({ machine }: Source): boolean => machine === null || machine.ready;

/** What says that nobody is signed in there: whoever was, is no more. */
const NOBODY: ReadonlySet<Why> = new Set(["signIn", "notInstalled", "apiKey", "chatgpt", "ownAddress"]);
/** Whose a source is now; one that can't be reached is still whose it was. */
export function accountAt(source: Source, knows: Knows): Account | undefined {
	const known = knows.who(source.id);
	return known === undefined || NOBODY.has(known.why) ? undefined : known.value;
}
/** Signed in, and whose it is can't be told: it is asked by itself, and joined to no other. */
export function isUnknown(source: Source, knows: Knows): boolean {
	const known = knows.who(source.id);
	if (source.family === null || known === undefined || known.value !== undefined || !reached(source)) return false;
	return !NOBODY.has(known.why) && known.why !== "offline";
}

const SILENT_WHY: Readonly<Record<string, Why>> = {
	[KINDS.compatible]: "ownAddress",
	[KINDS.claudeCode]: "offline",
	[KINDS.codex]: "offline",
	[KINDS.antigravity]: "noReport",
	[KINDS.openCode]: "noReport",
};

export function entriesOf(
	sources: readonly Source[],
	knows: Knows,
): { readonly accounts: AccountLimits[]; readonly apart: Apart[] } {
	const accounts: AccountLimits[] = [];
	const add = (
		id: string,
		account: AccountLimits["account"],
		of: readonly Source[],
		known: Known<Told> | undefined,
		otherwise: { readonly state: AccountLimits["state"]; readonly why: Why },
	) => {
		// Pi's own provider names it, where there is one.
		const first = (of.find(({ machine }) => machine === null) ?? of[0]!).provider;
		accounts.push({
			...{ id, account, family: of[0]!.family ?? first.provider },
			...{ kind: first.kind, name: first.name, hint: "" },
			providers: [...new Set(of.map(({ provider }) => provider.provider))],
			places: of.map((source) => ({ machine: source.machine?.name ?? "", reached: reached(source) })),
			...(known === undefined ? otherwise : { state: known.state, why: known.why }),
			...{ documented: known?.value?.documented ?? true, at: known?.at ?? 0, windows: known?.value?.windows ?? [] },
		});
	};
	const done = new Set<Source>();
	const groups = new Map<string, { readonly account: Account; readonly of: Source[] }>();
	for (const source of sources) {
		const account = accountAt(source, knows);
		if (account === undefined) continue;
		done.add(source);
		const group = groups.get(account.key) ?? { account, of: [] };
		groups.set(account.key, group);
		group.of.push(source);
	}
	for (const [key, { of }] of groups) {
		const known = knows.limits(key);
		// Off everywhere, what it said last is all there is.
		if (of.some(reached)) add(key, "known", of, known, { state: "waiting", why: "none" });
		else {
			const off = { state: "failed", why: "offline" } as const;
			add(key, "known", of, known === undefined ? undefined : { ...known, ...off }, off);
		}
	}
	tellApart(accounts, groups);
	const asking = new Map<string, Source[]>();
	for (const source of sources) {
		if (done.has(source) || source.family === null) continue;
		if (isUnknown(source, knows)) {
			done.add(source);
			add(source.id, "unknown", [source], knows.limits(source.id), { state: "waiting", why: "none" });
		} else if (reached(source) && knows.who(source.id) === undefined) {
			done.add(source);
			asking.set(source.family, [...(asking.get(source.family) ?? []), source]);
		}
	}
	for (const [family, of] of asking)
		if (!accounts.some((each) => each.family === family && each.account === "known"))
			add(`${family}:`, "asking", of, undefined, { state: "waiting", why: "none" });
	const apart = new Map<string, Apart>();
	const leave = (source: Source, why: Why) => {
		const machine = source.machine?.name ?? "";
		const line = apart.get(`${machine}\n${why}`) ?? { machine, why, names: [] };
		apart.set(`${machine}\n${why}`, { ...line, names: [...new Set([...line.names, source.provider.name])] });
	};
	for (const source of sources) {
		if (done.has(source)) continue;
		const { provider, machine } = source;
		const known = source.family === null ? undefined : knows.who(source.id);
		if (machine !== null) {
			const why = machine.ready ? (known?.why ?? "none") : "offline";
			const installed = sources.some(
				(each) => each.provider.provider === provider.provider && knows.who(each.id)?.why !== "notInstalled",
			);
			if (why !== "notInstalled") leave(source, why);
			// Worth a word only when no machine has it, and once.
			else if (!installed && !accounts.some(({ id }) => id === provider.provider))
				add(provider.provider, "none", [{ ...source, machine: null }], undefined, { state: "silent", why });
			continue;
		}
		const why = known?.why ?? SILENT_WHY[provider.kind] ?? "unknown";
		const state = why === "signIn" ? "failed" : "silent";
		add(source.id, "none", [source], undefined, { state, why });
	}
	return { accounts, apart: [...apart.values()] };
}

/** Two accounts of one family say two letters each of whose they are; the same two, a little of the digest too. */
function tellApart(accounts: AccountLimits[], groups: ReadonlyMap<string, { readonly account: Account }>): void {
	const lettersOf = ({ id }: AccountLimits) => groups.get(id)!.account.letters;
	const all = accounts.map((each) => ({ each, same: accounts.filter(({ family }) => family === each.family) }));
	for (const { each, same } of all) {
		if (same.length < 2) continue;
		const letters = lettersOf(each);
		const alone = letters !== "" && same.filter((other) => lettersOf(other) === letters).length === 1;
		each.hint = alone ? letters : `${letters}${each.id.slice(each.id.indexOf(":") + 1).slice(0, 3)}`;
	}
}

// What runs on this machine for Pi's agents, as Linux tells it. Three ways to know whose a program is: it hangs from a
// session's worker; it carries the mark the worker gives to all it starts (`MARK`), which it keeps when it is let loose;
// or it is a stray in the server's own control group, in the folder Pi made for a session. A stray in another folder is
// nobody's. Only what can be told is told: elsewhere than on Linux nothing is.

import { readdir, readFile, readlink, stat } from "node:fs/promises";
import { basename } from "node:path";
import { type Live, MARK } from "./contract.ts";

type Raw = {
	readonly pid: number;
	readonly parent: number;
	readonly group: number;
	readonly tty: number;
	/** Since the machine started, in its ticks: with the pid, it names one process and no other. */
	readonly start: number;
	readonly comm: string;
};
type Known = {
	readonly mark: string;
	readonly cgroup: string;
	readonly exe: string;
	readonly words: readonly string[];
	readonly folder: string;
};
type Process = Raw & Known;

export type Running = Live & { readonly pid: number; readonly start: number; readonly session: string };
export type Seen = {
	/** By session: what hangs from its worker, and what it let loose. */
	readonly of: ReadonlyMap<string, readonly Running[]>;
	readonly nobodys: readonly Running[];
};

/** The ticks of a second: 100 on every Linux Pi runs on. */
const TICKS = 100;
/** Its own programs, and those of whoever signed in to the machine. */
const NOT_AN_AGENTS = new Set(["systemd", "(sd-pam)", "sshd", "sshd-session", "login", "dbus-daemon", "pi-env"]);
/** The folder Pi makes for a session that chose none (`machineScratch`): named by it. */
const SCRATCH = /\/scratch\/([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/;
/** How the shell that ends a worker's programs with it begins (`pi.environments`, `WATCHDOG`). */
const WATCHDOG = "trap '' INT HUP TERM\ngroups=";

export const canLook = process.platform === "linux";

export class Processes {
	/** What doesn't change while a process lives, by pid and start. */
	#known = new Map<string, Known>();
	readonly #uid = process.getuid?.() ?? -1;

	async look(workers: ReadonlyMap<string, number>, server = process.pid): Promise<Seen> {
		if (!canLook) return { of: new Map(), nobodys: [] };
		const [all, bootedAt] = await Promise.all([this.#all(), booted()]);
		const children = new Map<number, Process[]>();
		for (const each of all.values()) children.set(each.parent, [...(children.get(each.parent) ?? []), each]);
		const under = (pid: number, stop: (each: Process) => boolean = () => false): Process[] =>
			(children.get(pid) ?? []).flatMap((each) => (stop(each) ? [] : [each, ...under(each.pid, stop)]));
		const isPiEnv = ({ exe, comm }: Process) => exe === "pi-env" || comm === "pi-env";

		// Pi itself: its server, what started it, and all that hangs from it.
		const pis = new Set<number>([server, ...under(server).map(({ pid }) => pid)]);
		for (let at = all.get(server); at !== undefined && !pis.has(at.parent); at = all.get(at.parent))
			pis.add(at.parent);
		// Terminals are counted as terminals.
		for (const each of all.values())
			if (isPiEnv(each)) for (const { pid } of [each, ...under(each.pid)]) pis.add(pid);

		const of = new Map<string, Running[]>();
		const add = (session: string, each: Process, kind: Live["kind"]) =>
			of.set(session, [...(of.get(session) ?? []), running(each, kind, session, bootedAt)]);
		for (const [session, worker] of workers) {
			// A program has a group of its own; the worker's own helpers share the worker's.
			const own = all.get(worker)?.group;
			for (const each of under(worker, isPiEnv))
				if (each.pid === each.group && each.group !== own && !each.words.some((word) => word.startsWith(WATCHDOG)))
					add(session, each, "command");
		}

		const strays = [...all.values()].filter(({ pid }) => !pis.has(pid));
		const marked = new Set(strays.flatMap(({ pid, mark }) => (mark === "" ? [] : [pid])));
		for (const each of strays) if (marked.has(each.pid) && !marked.has(each.parent)) add(each.mark, each, "program");
		const home = all.get(server)?.cgroup ?? "";
		const nobodys = strays.filter(
			({ pid, parent, cgroup, tty, comm }) =>
				!marked.has(pid) &&
				home !== "" &&
				cgroup === home &&
				// Someone's own shell has a screen; what hangs from a program is that program's.
				tty === 0 &&
				!NOT_AN_AGENTS.has(comm) &&
				(all.get(parent) === undefined || NOT_AN_AGENTS.has(all.get(parent)!.comm)),
		);
		// One in the folder that Pi made for a session is that session's, whatever it did with its mark.
		const found = nobodys.map((each) => running(each, "program", SCRATCH.exec(each.folder)?.[1] ?? "", bootedAt));
		for (const each of found) if (each.session !== "") of.set(each.session, [...(of.get(each.session) ?? []), each]);
		return { of, nobodys: found.filter(({ session }) => session === "") };
	}

	/** Ends `those` and all that hangs from them, asking first and then not. Answers once they are gone, or it gave up. */
	async end(those: readonly Pick<Running, "pid" | "start">[]): Promise<void> {
		if (!canLook) return;
		for (const signal of ["SIGTERM", "SIGKILL", "SIGKILL"] as const) {
			const all = await this.#all();
			const there = those.filter(({ pid, start }) => all.get(pid)?.start === start);
			if (there.length === 0) return;
			const hit = new Set<number>();
			const take = (pid: number) => {
				if (hit.has(pid)) return;
				hit.add(pid);
				for (const each of all.values()) if (each.parent === pid || each.group === pid) take(each.pid);
			};
			for (const { pid } of there) take(pid);
			// Never Pi, whatever the list said.
			for (let at = all.get(process.pid); at !== undefined; at = all.get(at.parent)) hit.delete(at.pid);
			for (const pid of hit) {
				try {
					process.kill(pid, signal);
				} catch {
					// Gone already.
				}
			}
			for (let tries = 0; tries < 20; tries++) {
				await new Promise((done) => setTimeout(done, 75));
				const now = await this.#all();
				if (those.every(({ pid, start }) => now.get(pid)?.start !== start)) return;
			}
		}
	}

	/** This user's processes. */
	async #all(): Promise<ReadonlyMap<number, Process>> {
		const names = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
		const found = await Promise.all(names.map((name) => this.#one(Number(name)).catch(() => undefined)));
		const all = new Map(found.flatMap((each) => (each === undefined ? [] : [[each.pid, each] as const])));
		const alive = new Set([...all.values()].map(({ pid, start }) => `${pid}:${start}`));
		for (const key of this.#known.keys()) if (!alive.has(key)) this.#known.delete(key);
		return all;
	}

	async #one(pid: number): Promise<Process | undefined> {
		const at = `/proc/${pid}`;
		if ((await stat(at)).uid !== this.#uid) return undefined;
		const text = await readFile(`${at}/stat`, "utf8");
		const comm = text.slice(text.indexOf("(") + 1, text.lastIndexOf(")"));
		// After the name, from the third field on.
		const rest = text.slice(text.lastIndexOf(")") + 2).split(" ");
		if (rest[0] === "Z" || rest[0] === "X") return undefined;
		const raw = {
			...{ pid, comm, parent: Number(rest[1]), group: Number(rest[2]), tty: Number(rest[4]) },
			start: Number(rest[19]),
		};
		const key = `${pid}:${raw.start}`;
		const before = this.#known.get(key);
		// One that just forked still has its parent's words: asked again until it is a program of its own.
		if (before !== undefined && before.words.length > 0) return { ...raw, ...before };
		const read = (name: string) => readFile(`${at}/${name}`, "utf8").catch(() => "");
		const [environment, cgroup, words, exe, folder] = await Promise.all([
			read("environ"),
			read("cgroup"),
			read("cmdline"),
			readlink(`${at}/exe`).catch(() => ""),
			readlink(`${at}/cwd`).catch(() => ""),
		]);
		const mark = environment.split("\0").find((each) => each.startsWith(`${MARK}=`));
		const known: Known = {
			mark: mark?.slice(MARK.length + 1) ?? "",
			cgroup: cgroup.trim(),
			exe: basename(exe),
			words: words.split("\0").filter((word) => word !== ""),
			folder,
		};
		const up = Number((await read("../uptime")).split(" ")[0]) * 1000;
		if (raw.start * (1000 / TICKS) + 2_000 < up) this.#known.set(key, known);
		return { ...raw, ...known };
	}
}

const booted = async (): Promise<number> => {
	const line = (await readFile("/proc/stat", "utf8")).split("\n").find((each) => each.startsWith("btime "));
	return Number(line?.slice("btime ".length) ?? 0) * 1000;
};

/** What a person reads: the program and what it was told first, and no more, as the rest may carry a key. */
function running(each: Process, kind: Live["kind"], session: string, bootedAt: number): Running {
	const [first = each.comm, second = ""] = each.words;
	const name = `${basename(first)}${second === "" || second.startsWith("-") ? "" : ` ${basename(second)}`}`;
	return {
		id: `p:${each.pid}:${each.start}`,
		...{ kind, session, name: name.slice(0, 80), folder: each.folder },
		since: bootedAt + each.start * (1000 / TICKS),
		...{ pid: each.pid, start: each.start },
	};
}

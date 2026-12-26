// What needs no server: which machine is chosen and why, what a measure reads, rstack's file and its import.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { anyway, type Candidate, choose, fullness, reason, type Wanted } from "../choose.ts";
import { type Config, type FileView, type MachineRule, type Measured, NEW_MACHINE, NO_CONFIG } from "../contract.ts";
import { dispatchPath, parseDispatch, readDispatch, viewOf } from "../dispatch.ts";
import { governed } from "../governed.ts";
import { fromV1, usualMinRam } from "../limits.ts";
import { lines } from "../lines.ts";
import { isAnother, readMeasure } from "../measure.ts";
import { whoTakes } from "../watch.ts";

const ON: MachineRule = { ...NEW_MACHINE, receives: "on" };
const one = (
	name: string,
	rule: Partial<MachineRule> = {},
	has: Partial<Candidate> & { cpu?: number; ram?: number } = {},
): Candidate => {
	const { cpu = 10, ram = 12, ...rest } = has;
	return {
		ids: [name],
		name,
		rule: { ...ON, ...rule },
		busy: [],
		changed: false,
		barred: null,
		access: true,
		measured: {
			cores: 4,
			cpuPercent: cpu,
			ramGb: ram,
			ramTotalGb: 16,
			swapUsedGb: 0,
			memoryPressure: false,
			loadPerCore: 0.1,
			cpuWaitPercent: 0,
			diskGb: 100,
			swapTotalGb: 0,
			promisedGb: 0,
		},
		problem: null,
		sessions: 0,
		fresh: 0,
		promised: 0,
		...rest,
	};
};
const names = (all: readonly Candidate[], wanted: Wanted = {}, config: Partial<Config> = {}, worker: string[] = []) =>
	choose({ ...NO_CONFIG, ...config }, all, wanted, worker).ranked.map(({ name }) => name);
const whyNot = (it: Candidate, wanted: Wanted = {}, config: Partial<Config> = {}, worker: string[] = []) =>
	choose({ ...NO_CONFIG, ...config }, [it], wanted, worker).discarded[0]?.why;

describe("the choice", () => {
	it("goes by priority first, then by the fullest of CPU, memory and places", () => {
		assert.deepEqual(
			names([
				one("last", { priority: "last" }, { cpu: 0 }),
				one("high", { priority: "high" }, { cpu: 90 }),
				one("b", {}, { cpu: 50 }),
				one("a", {}, { cpu: 20 }),
			]),
			["high", "a", "b", "last"],
		);
		// A free CPU doesn't make up for no memory, nor for no places left.
		assert.deepEqual(names([one("no memory", {}, { cpu: 0, ram: 3 }), one("busy", {}, { cpu: 60 })]), [
			"busy",
			"no memory",
		]);
		assert.deepEqual(names([one("nearly full", { maxSessions: 4 }, { sessions: 3 }), one("busy", {}, { cpu: 60 })]), [
			"busy",
			"nearly full",
		]);
		assert.equal(fullness(one("a", { maxSessions: 4 }, { sessions: 1, ram: 8 })), 0.5);
	});

	it("leaves out those that can't, each with why", () => {
		assert.equal(whyNot(one("a", { receives: "never" })), "excluded");
		assert.equal(whyNot(one("a", { receives: "off" })), "not let in yet");
		assert.equal(whyNot(one("a", { paused: true })), "paused");
		assert.match(whyNot(one("a", {}, { access: false }))!, /may not work there/);
		assert.equal(whyNot(one("a", { roles: ["worker"] }), { role: "verifier" }), "takes no verifier");
		assert.equal(whyNot(one("a", { maxSessions: 2 }, { sessions: 3 })), "full: 3 of 2 sessions");
		assert.equal(whyNot(one("a", {}, { measured: null, problem: "no answer in 8 s" })), "no answer in 8 s");
		assert.match(
			whyNot(one("a", { minRamGb: 4 }, { ram: 3 }))!,
			/^3 GB of RAM available, needs 5: 1 for it and 4 left free$/,
		);
		assert.match(whyNot(one("a", { minDiskGb: 200 }))!, /100 GB of disk free, needs 200/);
		assert.match(whyNot(one("a", { maxCpuPercent: 50 }, { cpu: 51 }))!, /CPU at 51%/);
		const short = one("a");
		assert.match(whyNot({ ...short, measured: { ...short.measured!, memoryPressure: true } })!, /short of memory/);
	});

	it("keeps room for what was promised and what is asked for, and tells no room now from never", () => {
		const mini = (has: Partial<Candidate>, ram = 5.5) => {
			const { measured, ...rest } = one("mini", {}, { ram, ...has });
			return { ...rest, measured: { ...measured!, ramTotalGb: 8 } };
		};
		const later = (it: Candidate, wanted: Parameters<typeof choose>[2]) =>
			choose(NO_CONFIG, [it], wanted, []).later.length === 1;
		// A build that will need 5 GB, on a machine of 8 with 5.5 available and 1.5 to be left free.
		assert.equal(whyNot(mini({}), { ramGb: 5 }), "5.5 GB of RAM available, needs 6.5: 5 for it and 1.5 left free");
		assert.equal(later(mini({}), { ramGb: 5 }), true);
		assert.equal(whyNot(mini({}, 6.5), { ramGb: 5 }), undefined);
		// With it running and 4 GB of it not used yet, no session comes in on what it was promised.
		assert.match(whyNot(mini({ promised: 4 }))!, /^1.5 GB of RAM available of 5.5, the rest promised, needs 2.5/);
		assert.equal(whyNot(mini({}), { ramGb: 7 }), "7 GB never fit there: it has 8 and keeps 1.5 free");
		assert.equal(later(mini({}), { ramGb: 7 }), false);
		assert.equal(later(one("a", { paused: true }), {}), false);
		assert.equal(later(one("a", {}, { measured: null }), {}), true, "one that doesn't answer may later");
	});

	it("with no minimum takes a session whatever there is, but one that says what it needs only where there is that", () => {
		const free = one("a", { minRamGb: 0 }, { ram: 0.5 });
		assert.equal(whyNot(free), undefined);
		assert.equal(whyNot(free, { ramGb: 5 }), "0.5 GB of RAM available, needs 5: 5 for it and 0 left free");
		assert.equal(whyNot(one("a", { minRamGb: null }, { ram: 6 }), { ramGb: 5 }), undefined);
	});

	it("says one never fits also while the machine doesn't answer, by what it last told", () => {
		const silent = one("a", {}, { measured: null, problem: "no answer in 8 s", ramTotalGb: 8 });
		assert.equal(whyNot(silent, { ramGb: 7 }), "7 GB never fit there: it has 8 and keeps 1.5 free");
		assert.equal(choose(NO_CONFIG, [silent], { ramGb: 5 }, []).later.length, 1);
	});

	it("leaves out a machine that swaps, but not for swap it no longer needs", () => {
		const swaps = (ramGb: number, swapUsedGb: number, swapPercent = 50) => {
			const it = one("a", { brake: false });
			const most = { swapPercent, cpuWaitPercent: 60 };
			return { ...it, most, measured: { ...it.measured!, ramGb, swapUsedGb, swapTotalGb: 2 } };
		};
		assert.equal(whyNot(swaps(3, 1.5)), "75% of its swap in use, up to 50%, with 3 GB of RAM available");
		assert.equal(whyNot(swaps(3, 1)), undefined);
		assert.equal(whyNot(swaps(9, 2)), undefined, "it has plenty now");
		assert.equal(whyNot(swaps(3, 2, 0)), undefined, "not looked at");
	});

	it("counts a session just opened as load no measure shows yet", () => {
		assert.match(
			whyNot(one("a", { minRamGb: 4 }, { ram: 6, fresh: 2 }))!,
			/4 GB of RAM available of 6, the rest promised/,
		);
		assert.deepEqual(names([one("a", {}, { fresh: 2 }), one("b", {}, { cpu: 30 })]), ["b", "a"]);
	});

	it("keeps a repo to its machines and complexity, and a verifier off its worker's", () => {
		const repos = [{ repo: "Acme/Tienda", machines: { a: "high", b: "low" } as const }];
		const all = [one("a"), one("b"), one("c")];
		assert.deepEqual(names(all, { repo: "acme/tienda" }, { repos }), ["a", "b"]);
		assert.deepEqual(names(all, { repo: "acme/tienda", complexity: "medium" }, { repos }), ["a"]);
		assert.deepEqual(names(all, { repo: "acme/otro", complexity: "high" }, { repos }), ["a", "b", "c"]);
		const twice = one("a", {}, { ids: ["a", "a by another way"] });
		assert.equal(
			whyNot(twice, { role: "verifier" }, { separateVerifier: true }, ["a by another way"]),
			"its worker ran there",
		);
		assert.equal(whyNot(twice, { role: "verifier" }, {}, ["a"]), undefined);
	});

	it("isn't a machine busy by what a person said: all that is set holds at once", () => {
		const busy = [{ cpuPercent: 50, ramGb: 7 }];
		const mac = (cpu: number, ram: number, has: Partial<Candidate> = {}) =>
			one("mac", {}, { busy, cpu, ram, ...has });
		assert.equal(whyNot(mac(62, 9)), undefined, "only its CPU");
		assert.equal(whyNot(mac(20, 5.8)), undefined, "only its RAM");
		assert.equal(whyNot(mac(50, 5.8)), undefined, "at 50% it isn't over it");
		assert.equal(whyNot(mac(62, 7)), undefined, "with 7 GB it isn't under them");
		assert.equal(whyNot(mac(62, 5.8)), "busy: CPU at 62% (over 50%) and 5.8 GB of RAM available (under 7)");
		// One just opened counts: 25% of its 4 cores, 1 GB.
		assert.match(whyNot(mac(40, 7.5, { fresh: 1 }))!, /^busy: CPU at 65% .* 6.5 GB/);
		// One that isn't set doesn't count; none set is no rule.
		assert.equal(whyNot(mac(62, 9, { busy: [{ cpuPercent: 50, ramGb: null }] })), "busy: CPU at 62% (over 50%)");
		assert.equal(
			whyNot(mac(20, 5.8, { busy: [{ cpuPercent: null, ramGb: 7 }] })),
			"busy: 5.8 GB of RAM available (under 7)",
		);
		assert.equal(whyNot(mac(100, 3, { busy: [{ cpuPercent: null, ramGb: null }] })), undefined);
		// Of a machine with more than one id, any one's rule.
		assert.match(whyNot(mac(62, 5.8, { busy: [{ cpuPercent: 90, ramGb: null }, ...busy] }))!, /^busy/);
	});

	it("isn't a busy one for a person's session either, though a full one is", () => {
		const mac = one("mac", {}, { busy: [{ cpuPercent: 50, ramGb: 7 }], cpu: 62, ram: 5.8 });
		const full = one("full", { maxSessions: 1 }, { sessions: 1, cpu: 95, ram: 1 });
		assert.equal(anyway(NO_CONFIG, [mac, full])?.name, "full");
		assert.equal(anyway(NO_CONFIG, [mac]), undefined);
		assert.equal(anyway(NO_CONFIG, [{ ...mac, busy: [] }])?.name, "mac");
	});

	it("sends an architect where workers go, past the limit: it takes no place", () => {
		assert.deepEqual(
			names([one("a", { maxSessions: 1 }, { sessions: 1 }), one("b", { roles: ["verifier"] })], {
				role: "architect",
			}),
			["a"],
		);
	});

	it("says why in a line", () => {
		assert.match(
			reason(choose(NO_CONFIG, [one("a"), one("b", {}, { cpu: 40 })], {}, [])),
			/^the freest of normal priority: CPU 10%/,
		);
	});
});

const FILE = {
	machines: {
		faro: { roles: ["captain"] },
		taller: { roles: ["captain", "worker", "verifier"], maxSessions: 4 },
		patio: { roles: ["worker"] },
		banco: { roles: ["validation"] },
		ausente: { roles: ["worker"] },
	},
	minFree: { ramGb: 4 },
	verifier: { separateMachine: true },
	repos: { "acme/tienda": { taller: "high", ausente: "low" } },
};

describe("what a machine can take", () => {
	it("is what its CPU and memory allow when nobody set a number", () => {
		assert.equal(whyNot(one("a", { maxSessions: "auto" }, { sessions: 40 })), undefined);
		assert.match(whyNot(one("a", { maxSessions: "auto" }, { ram: 1 }))!, /RAM available/);
	});

	it("is only for the repos that name it when everything else has its own machines", () => {
		const config: Config = {
			...NO_CONFIG,
			repos: [
				{ repo: "acme/tienda", machines: { mac: "high" } },
				{ repo: "*/*", machines: { taller: "medium" } },
			],
		};
		const all = [one("mac"), one("taller")];
		const able = (wanted: Wanted) => choose(config, all, wanted, []).ranked.map(({ name }) => name);
		assert.deepEqual(able({ repo: "Acme/Tienda" }), ["mac"]);
		assert.deepEqual(able({ repo: "acme/otro" }), ["taller"]);
		assert.deepEqual(able({}), ["taller"], "work that names no repo");
		assert.deepEqual(able({ complexity: "high" }), []);
		assert.equal(choose(config, all, {}, []).discarded[0]?.why, "only for the repos that name it");
		assert.equal(anyway(config, all)?.name, "taller", "a person's too");
	});

	const with_ = (measured: Partial<Measured>, rule: Partial<MachineRule> = {}, name = "a") => {
		const it = one(name, rule);
		return { ...it, measured: { ...it.measured!, ...measured } };
	};

	it("is nothing while its CPU is saturated for a minute, unless a person took the brake off", () => {
		assert.match(whyNot(with_({ cpuWaitPercent: 83 }))!, /saturated for the last minute: work waited for it 83%/);
		assert.equal(whyNot(with_({ cpuWaitPercent: 59, cpuPercent: 100 })), undefined, "a moment's peak");
		assert.match(whyNot(with_({ cpuWaitPercent: null, loadPerCore: 6.5 }))!, /6.5 tasks per core/);
		assert.equal(whyNot(with_({ cpuWaitPercent: null, loadPerCore: 1.9 })), undefined);
		assert.equal(whyNot(with_({ cpuWaitPercent: 83, memoryPressure: true }, { brake: false })), undefined);
	});

	it("weighs the last minute's wait, so work this Pi doesn't count shows", () => {
		assert.deepEqual(names([with_({ cpuWaitPercent: 50 }, {}, "capy's"), one("own", {}, { sessions: 4 })]), [
			"own",
			"capy's",
		]);
	});

	it("stays as 0.1 had it, but for a machine nobody touched", () => {
		const { brake: _brake, ...old } = { ...NEW_MACHINE, maxSessions: 2 };
		const after = fromV1({
			...NO_CONFIG,
			machines: {
				new: old,
				on: { ...old, receives: "on" },
				own: { ...old, maxSessions: 1 },
				free: { ...old, maxSessions: null },
			},
		});
		assert.deepEqual(
			Object.values(after.machines).map(({ maxSessions, brake }) => [maxSessions, brake]),
			[
				["auto", true],
				[2, true],
				[1, true],
				[null, true],
			],
		);
	});
});

describe("rstack's file over the settings", () => {
	const view = (status: FileView["status"] = "ok", text = JSON.stringify(FILE)): FileView => ({
		path: "/dispatch.json",
		status,
		problem: null,
		dispatch: viewOf(text),
	});
	const rows = [
		{ machine: "faro", name: "Faro" },
		{ machine: "taller", name: "taller" },
		{ machine: "patio", name: "patio" },
		{ machine: "b1", name: "banco" },
		{ machine: "b2", name: "Banco" },
		{ machine: "mac", name: "macbook" },
	];
	const set: Config = {
		...NO_CONFIG,
		machines: {
			taller: {
				...ON,
				maxSessions: 1,
				minRamGb: 9,
				priority: "high",
				paused: true,
				maxCpuPercent: 70,
				brake: false,
			},
			patio: { ...NEW_MACHINE, receives: "never" },
			mac: ON,
		},
		repos: [{ repo: "acme/otro", machines: { mac: "low" } }],
	};

	it("says who receives and how many; the rest, and a person's never, stay", () => {
		const { config, barred, unmatched } = governed(set, view(), rows);
		const { taller: made } = config.machines;
		const { priority, paused, maxCpuPercent, brake, ...taller } = made!;
		assert.deepEqual(taller, {
			receives: "on",
			roles: ["worker", "verifier"],
			maxSessions: 4,
			minRamGb: 4,
			minDiskGb: 3,
		});
		assert.deepEqual([priority, paused, maxCpuPercent, brake], ["high", true, 70, false]);
		assert.deepEqual(
			["faro", "patio", "mac", "b1"].map((id) => [config.machines[id]!.receives, barred[id]]),
			[
				["never", "captain"],
				["never", undefined],
				["off", "absent"],
				["off", "absent"],
			],
		);
		assert.deepEqual(unmatched, ["banco", "ausente"]);
		assert.equal(config.separateVerifier, true);
		assert.deepEqual(config.repos, [{ repo: "acme/tienda", machines: { taller: "high" } }]);
	});

	it("leaves the limit to the machine where it gives none", () => {
		const { config } = governed(set, view("ok", '{"machines":{"taller":{"roles":["worker"]}}}'), rows);
		const { taller } = config.machines;
		assert.equal(taller!.maxSessions, "auto");
	});

	it("says each machine's own limits, and the usual ones where it says none", () => {
		const machines = {
			taller: { roles: ["worker"], minFree: { ramGb: 3 }, max: { swapPercent: 20 } },
			patio: { roles: ["worker"] },
		};
		const text = JSON.stringify({ machines, minFree: { diskGb: 0 }, queue: { hours: 6 } });
		const { config, most } = governed(NO_CONFIG, view("ok", text), rows);
		assert.deepEqual([config.machines.taller!.minRamGb, config.machines.taller!.minDiskGb], [3, 0]);
		assert.equal(config.machines.patio!.minRamGb, 1.5, "its size isn't known");
		const small = governed(NO_CONFIG, view("ok", text), rows, (id) => (id === "mac" ? 24 : 7.6)).config.machines;
		assert.deepEqual([small.taller!.minRamGb, small.patio!.minRamGb], [3, 1], "by its size, but for one that is set");
		assert.deepEqual([7.6, 8, 8.1, 24, undefined].map(usualMinRam), [1, 1, 1.5, 1.5, 1.5]);
		assert.deepEqual(most.taller, { swapPercent: 20, cpuWaitPercent: 60 });
		assert.deepEqual(viewOf(text).queue, { hours: 6, pauseSeconds: 60 });
		const bad = '{"machines":{"a":{"roles":["worker"],"max":{"swap":1}}},"queue":{"hours":0}}';
		assert.throws(() => parseDispatch(bad), {
			message:
				/unknown key "swap"[\s\S]*queue\.hours: must be above 0|queue\.hours: must be above 0[\s\S]*unknown key "swap"/,
		});
	});

	it("holds with what it said last, and closes all when it never was valid", () => {
		assert.deepEqual(governed(set, view("invalid"), rows).config, governed(set, view(), rows).config);
		const { config, barred } = governed(set, { ...view("invalid"), dispatch: null }, rows);
		assert.ok(Object.values(config.machines).every(({ receives }) => receives !== "on"));
		assert.ok(rows.every(({ machine }) => barred[machine] === "invalid"));
		assert.equal(governed(set, null, rows).config, set);
	});

	it("is read with every problem at once, and where rstack reads it", async () => {
		const bad = { machines: { Uno: { roles: ["worker"], maxSesions: 2 } }, minFree: { ramGb: "4" } };
		assert.throws(
			() => parseDispatch(JSON.stringify(bad)),
			({ message }: Error) =>
				["machines.Uno: a name", '"maxSesions"', "minFree.ramGb"].every((part) => message.includes(part)),
		);
		assert.deepEqual(dispatchPath("/home/a", {}), { path: "/home/a/.config/rstack/dispatch.json", named: false });
		assert.deepEqual(dispatchPath("/home/a", { RSTACK_DISPATCH: "~/x.json" }), {
			path: "/home/a/x.json",
			named: true,
		});
		const home = await mkdtemp(join(tmpdir(), "dispatch-"));
		try {
			const path = join(home, "mine.json");
			assert.deepEqual(await readDispatch(path), { kind: "missing" });
			await writeFile(path, JSON.stringify(FILE).slice(0, 80));
			assert.equal((await readDispatch(path)).kind, "invalid");
			assert.equal((await readDispatch(home)).kind, "invalid", "a folder can't be read");
			await writeFile(path, JSON.stringify(FILE));
			assert.equal((await readDispatch(path)).kind, "ok");
		} finally {
			await rm(home, { recursive: true, force: true });
		}
	});
});

describe("a measure", () => {
	const disk = "@disk\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/a 99 9 10485760 9% /\n";

	it("reads macOS", () => {
		const output =
			`@os\nDarwin\n@host\nmac.local\n@cores\n10\n${disk}@id\n    "IOPlatformUUID" = "ABC-1"\n@load\n{ 1.50 2.00 2.10 }\n` +
			"@total\n17179869184\n@swap\ntotal = 2048.00M  used = 1024.00M  free = 1024.00M  (encrypted)\n@pressure\n2\n@memory\n" +
			"Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:   65536.\nPages active:  9.\n" +
			"Pages inactive:  65536.\nPages speculative:   65536.\n" +
			"@cpu\nCPU usage: 1.0% user, 1.0% sys, 98.0% idle\nCPU usage: 15.1% user, 7.20% sys, 77.77% idle\n";
		assert.deepEqual(readMeasure(output), {
			identity: "ABC-1",
			heavy: [],
			measured: {
				cores: 10,
				cpuPercent: 22.2,
				ramGb: 3,
				ramTotalGb: 16,
				swapUsedGb: 1,
				memoryPressure: true,
				loadPerCore: 0.2,
				cpuWaitPercent: null,
				diskGb: 10,
				swapTotalGb: 0,
				promisedGb: 0,
			},
		});
	});

	const linux = (load: string, pressure: string, available = 2_097_152, waiting = "") =>
		`@os\nLinux\n@host\nbox\n@cores\n4\n${disk}@id\nabc\n@load\n${load}\n@pressure\n${pressure}\n@waiting\n${waiting}\n@memory\nMemTotal: 8388608 kB\n` +
		`MemAvailable:    ${available} kB\n` +
		"SwapTotal: 2097152 kB\nSwapFree: 1048576 kB\n" +
		"@cpu\ncpu  100 0 100 800 0 0 0 0 0 0\ncpu  150 0 100 940 10 0 0 0 0 0\n";

	it("reads Linux: memory available, its pressure, and the load when it says more than the CPU's sample", () => {
		assert.deepEqual(readMeasure(linux("0.10 0.10 0.10 1/99 5", "some avg10=0.00 avg60=9.90 avg300=0.00 total=1")), {
			identity: "abc|box",
			heavy: [],
			measured: {
				cores: 4,
				cpuPercent: 25,
				ramGb: 2,
				ramTotalGb: 8,
				swapUsedGb: 1,
				memoryPressure: false,
				loadPerCore: 0,
				cpuWaitPercent: null,
				diskGb: 10,
				swapTotalGb: 2,
				promisedGb: 0,
			},
		});
		const { measured } = readMeasure(
			linux("3.00 0.10 0.10 1/99 5", "some avg10=0.00 avg60=10.00 avg300=0.00 total=1"),
		);
		assert.deepEqual([measured.cpuPercent, measured.memoryPressure], [75, true]);
		// Work held to a limit of its own waits for memory on a machine with plenty.
		const waits = "some avg10=0.00 avg60=50.00 avg300=0.00 total=1";
		const held = readMeasure(
			linux("0 0 0 1/9 5", waits, 6_000_000, "some avg10=9.00 avg60=83.25 avg300=1.00 total=1"),
		);
		assert.deepEqual([held.measured.memoryPressure, held.measured.cpuWaitPercent], [false, 83.3]);
		// An old kernel has no pressure to tell.
		assert.equal(readMeasure(linux("0 0 0 1/9 5", "")).measured.memoryPressure, false);
	});

	it("knows a machine by its id, whatever its host name; a container may have none", () => {
		assert.equal(readMeasure(linux("0 0 0 1/9 5", "").replace("\nabc\n", "\nuninitialized\n")).identity, null);
		assert.equal(isAnother("ABC|mac.local", "ABC"), false);
		assert.equal(isAnother("abc|box", "abc|other"), false);
		assert.equal(isAnother("ABC|mac.local", "def|pi-roam"), true);
		assert.equal(isAnother("ABC", ""), true);
		assert.equal(isAnother("", "abc|box"), false);
	});

	it("reads what heavy commands were let have and don't use yet", () => {
		const report =
			"@heavy\nheavy-turn\t1\t7800\t5500\t1536\nrun\t12\t60\t5120\t5120\t1024\td\tcargo build\t/work/a\n" +
			"run\t13\t60\t2048\t4096\t3072\tu\tnpm test\t/work/b\nwait\t14\t5\t2048\t2048\t0\td\tmake\t/work/c\n";
		const { heavy, measured } = readMeasure(linux("0 0 0 1/9 5", "") + report);
		assert.deepEqual(heavy, [
			{ what: "cargo build", folder: "/work/a", usedGb: 1, pendingGb: 4 },
			{ what: "npm test", folder: "/work/b", usedGb: 3, pendingGb: 0 },
		]);
		assert.equal(measured.promisedGb, 4);
		// As the one published in rstack said it on a machine at work, one running and two waiting.
		const real =
			"@heavy\nheavy-turn\t1\t7746\t4409\t1024\nrun\t2779676\t178\t2800\t2800\t758\td\ttimeout\t/home/a/co/plugins\n" +
			"wait\t2796573\t329\t2800\t2800\t0\td\ttimeout\t/home/a/repo\nwait\t2797621\t303\t2800\t2800\t0\td\ttimeout\t/home/a/rev\n";
		assert.deepEqual(readMeasure(linux("0 0 0 1/9 5", "") + real).heavy, [
			{ what: "timeout", folder: "/home/a/co/plugins", usedGb: 0.7, pendingGb: 2 },
		]);
	});

	it("doesn't believe a machine that says what can't be", () => {
		assert.throws(() => readMeasure(linux("0 0 0 1/9 5", "", 99_999_999)), /it says what can't be: 95.4 GB/);
	});

	it("tells what takes the most memory, and of which session where it can", () => {
		const working = [
			{ session: "one" as never, folder: "/work/a" },
			{ session: "two" as never, folder: "/work/b" },
			{ session: "three" as never, folder: "/work/b" },
		];
		const heavy = [{ what: "cargo build", folder: "/work/a/sub", usedGb: 4.8, pendingGb: 0 }];
		const programs =
			"5000000\t/usr/bin/rustc\t/work/a/sub\n1048576\tnode\t/work/a\n1048576\tnode\t/work/a\n900000\tpython\t/work/b\nx\ty\n";
		assert.deepEqual(whoTakes(programs, heavy, working), [
			{ what: "cargo build", ramGb: 4.8, session: "one" },
			{ what: "node", ramGb: 2, session: "one" },
			{ what: "python", ramGb: 0.9, session: null },
		]);
	});

	it("says what is missing instead of guessing", () => {
		assert.throws(() => readMeasure(`@os\nLinux\n@cores\n4\n${disk}@memory\n@cpu\n`), /CPU use/);
		assert.throws(() => readMeasure("@os\nFreeBSD\n"), /only macOS and Linux/);
	});
});

it("runs one work of a key at a time, also after one failed", async () => {
	const line = lines<string>();
	const seen: string[] = [];
	const work = (name: string, fails = false) =>
		line("a", async () => {
			seen.push(`${name} in`);
			await new Promise((resolve) => setTimeout(resolve, 5));
			seen.push(`${name} out`);
			if (fails) throw new Error(name);
		});
	const [first] = await Promise.allSettled([work("1", true), work("2")]);
	assert.equal(first.status, "rejected");
	assert.deepEqual(seen, ["1 in", "1 out", "2 in", "2 out"]);
});

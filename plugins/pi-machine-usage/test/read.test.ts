import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import { HOUR_SLOTS, RECENT_SLOTS, SLOT_MS } from "../contract.ts";
import { History } from "../history.ts";
import { figuresOf, pathsOf } from "../line.ts";
import { CannotMeasure, type Kept, readTurn, Turns } from "../read.ts";
import { command } from "../script.ts";
import { Short } from "../short.ts";

const run = promisify(execFile);
const AT = 1_800_000_000_000;
/** Reads every turn of `text`, `every` ms apart. */
function readAll(text: string, every = 3_000) {
	let kept: Kept | undefined;
	return new Turns().feed(text).map((turn, i) => {
		const read = readTurn(turn, kept, AT + i * every);
		kept = read.kept;
		return read;
	});
}
const linux = (rest: string, slow = "") => `@turn\n${slow}${rest}\n@end\n`;
const SLOW = "os Linux\ncores 4\ninit 1 (sys (x) d) S 0 1 1 0 -1 4 1 1 1 1 1 1 1 1 20 0 1 0 500 1 1\n";
const MEMORY = "MemTotal: 8000000\nMemAvailable: 2000000\nSwapTotal: 1048576\nSwapFree: 524288";

it("Linux: the CPU between two turns, the memory a program can get, and when it started", () => {
	const text =
		linux(`up 1005.00 1\nstat cpu  100 0 100 700 100 0 0 0 0 0\nload 2.55 1 1 1/2 3\n${MEMORY}`, SLOW) +
		"disk /dev/my disk 75076664 61027484 14032796 82% /\n" +
		linux(`up 1008.00 1\nstat cpu  160 0 120 710 110 0 0 0 0 0\nload 2.55 1 1 1/2 3\n${MEMORY}`);
	const [first, second] = readAll(text);
	assert.equal(first!.now.cpu, null, "one turn says nothing of now");
	assert.equal(first!.now.disk, null);
	// 80 in use and 20 idle or waiting for a disk.
	assert.equal(second!.now.cpu, 80);
	assert.deepEqual(second!.now, {
		...{ cpu: 80, memoryTotal: 7813, memoryLeft: 1953, swapTotal: 1024, swapUsed: 512, load: 2.6, cores: 4 },
		disk: { total: 73317, left: 13704 },
		startedAt: AT - 1_000_000,
	});
});

it("a container: its own limits, not its host's", () => {
	const part = (up: number, micros: number) =>
		`up ${up} 1\nstat cpu  1 0 0 1 0 0 0 0 0 0\nload 9 9 9 1/2 3\n${MEMORY}\nquota 50000 100000\nspent usage_usec ${micros}\n` +
		"limit 536870912\nheld 402653184\nswapmax 0\nswapheld 0\ninactive_file 67108864\nactive_file 67108864\nslab_reclaimable 0";
	const [, now] = readAll(linux(part(100, 1_000_000), SLOW) + linux(part(102, 1_500_000)));
	assert.equal(now!.now.cpu, 50, "half a second of the second it may use in two");
	assert.equal(now!.now.cores, 0.5);
	assert.equal(now!.now.memoryTotal, 512);
	assert.equal(now!.now.memoryLeft, 256, "the files it read are given back when needed");
	assert.equal(now!.now.swapTotal, 0);
	assert.equal(now!.now.load, null);
	// Two of its host's four cores, and no other limit.
	const pinned = (up: number, micros: number) =>
		part(up, micros).replace("50000 100000", "max 100000").replace("536870912", "max");
	const [, cores] = readAll(linux(pinned(100, 0), `${SLOW}cpuset 0,2\n`) + linux(pinned(101, 500_000)));
	assert.deepEqual([cores!.now.cores, cores!.now.cpu, cores!.now.memoryTotal], [2, 25, 7813]);
	// cgroup v1, and a limit of memory only: the CPU is the host's.
	const old = (up: number, stat: string) =>
		`up ${up} 1\nstat cpu  ${stat} 0 0 0 0 0 0\n${MEMORY}\nquota1 -1\nperiod1 100000\nspent1 5\nlimit 1073741824\nheld 536870912\ntotal_inactive_file 104857600`;
	const [, v1] = readAll(linux(old(100, "10 0 0 10"), SLOW) + linux(old(101, "20 0 0 40")));
	assert.deepEqual([v1!.now.cpu, v1!.now.cores, v1!.now.memoryTotal, v1!.now.memoryLeft], [25, 4, 1024, 612]);
	// No limit at all: v1 writes a number no machine has.
	const [none] = readAll(linux(old(100, "1 0 0 1").replace("1073741824", "9223372036854771712"), SLOW));
	assert.equal(none!.now.memoryTotal, 7813);
});

it("what a machine shouldn't tell is refused or missing, never 0", () => {
	assert.throws(() => new Turns().feed("x".repeat(40_000)), /more than it should/);
	assert.throws(() => readAll(linux(MEMORY, "os FreeBSD\n")), CannotMeasure);
	assert.throws(() => readAll(linux("up 1 1", SLOW)), CannotMeasure);
	assert.throws(() => readAll(linux(MEMORY.replace("8000000", "0"), SLOW)), CannotMeasure);
	assert.throws(() => readAll(linux(MEMORY.replace("2000000", "-3"), SLOW)), CannotMeasure);
	const [odd] = readAll(linux(`${MEMORY}\nstat cpu a b c d\nload nope\n__proto__ 1`, "os Linux\ncores NaN\n"));
	assert.deepEqual([odd!.now.cpu, odd!.now.load, odd!.now.disk, odd!.now.startedAt], [null, null, null, null]);
	// It started again between two turns, or was silent for long.
	const stat = (used: number, idle: number) => `stat cpu  ${used} 0 0 ${idle} 0 0 0 0\n${MEMORY}`;
	assert.equal(readAll(linux(stat(500, 500), SLOW) + linux(stat(1, 1)))[1]!.now.cpu, null);
	assert.equal(readAll(linux(stat(0, 0), SLOW) + linux(stat(1, 1)), 100_000)[1]!.now.cpu, null);
	// Cut anywhere, it reads the same.
	const turns = new Turns();
	const read = [...linux(stat(1, 1), SLOW)].flatMap((letter) => turns.feed(letter));
	assert.equal(read.length, 1);
});

/** As a Mac told them (macOS 26, arm64); the pages are of the test's own. */
const MAC: Record<string, string> = {
	uname: "echo Darwin",
	df: `cat <<END
Filesystem     1024-blocks      Used Available Capacity  Mounted on
/dev/disk3s5   971298980 533342672 404469848    57%    /System/Volumes/Data
END`,
	iostat: `[ "$*" = "-n 0 -c 2 -w 1" ] || [ "$*" = "-n 0 -c 2 -w 5" ] || exit 1
cat <<END
      cpu    load average
 us sy id   1m   5m   15m
  9  9 82  4.65 4.92 5.19
 28  3 69  4.65 4.92 5.19
END`,
	vm_stat: `cat <<END
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               20480.
Pages active:                            400000.
Pages inactive:                          100000.
Pages speculative:                        10592.
Pages throttled:                              0.
"Translation faults":                1234567890.
END`,
	sysctl: `for name; do case $name in
vm.loadavg) echo "vm.loadavg: { 4.65 4.92 5.19 }" ;;
vm.swapusage) echo "vm.swapusage: total = 8192.00M  used = 7141.50M  free = 1050.50M  (encrypted)" ;;
kern.memorystatus_vm_pressure_level) echo "kern.memorystatus_vm_pressure_level: \${PRESSURE:-1}" ;;
hw.logicalcpu) echo "hw.logicalcpu: 10" ;;
hw.memsize) echo "hw.memsize: 25769803776" ;;
kern.boottime) echo "kern.boottime: { sec = 1796178783, usec = 686890 } Tue Dec  1 23:33:03 2026" ;;
*) exit 1 ;;
esac; done`,
};
/** macOS's own `sh` is bash 3.2: `test/bash32.sh` builds one. */
const BASH32 = process.env.BASH32_BIN;

/** What the script tells in `shell` where the commands are the Mac's. */
async function onMac(shell: readonly string[], PRESSURE: string) {
	const folder = await mkdtemp(join(tmpdir(), "usage-mac-"));
	try {
		for (const [name, script] of Object.entries(MAC)) {
			await writeFile(join(folder, name), `#!/bin/sh\n${script}\n`);
			await chmod(join(folder, name), 0o755);
		}
		const [, ...args] = command({ turns: 1, every: 5, slow: 1 });
		const { stdout } = await run(shell[0]!, [...shell.slice(1), ...args], {
			cwd: "/",
			timeout: 20_000,
			env: { PATH: `${folder}:${process.env.PATH}`, PRESSURE },
		});
		// The disk may be told after the turn.
		const disk = stdout.split("\n").find((line) => line.startsWith("disk "));
		return readAll(`${disk}\n${stdout}`)[0]!;
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

for (const [name, shell] of [
	["sh", ["sh"]],
	["bash", ["bash", "--posix"]],
	["bash 3.2, macOS's sh", BASH32 === undefined ? undefined : [BASH32, "--posix"]],
] as const)
	it(
		`macOS, in ${name}: the script's own commands, answered as a Mac does`,
		{
			skip: shell === undefined && "BASH32_BIN isn't set (test/bash32.sh)",
		},
		async () => {
			for (const pressure of ["1", "4"]) {
				const { now, pressed } = await onMac(shell!, pressure);
				assert.equal(pressed, pressure === "4");
				assert.deepEqual(now, {
					...{ cpu: 31, memoryTotal: 24576, memoryLeft: 2048, swapTotal: 8192, swapUsed: 7142, load: 4.7 },
					...{ disk: { total: 948534, left: 394990 }, cores: 10, startedAt: 1_796_178_783_000 },
				});
			}
		},
	);

it("no `case` inside `$( )`: bash 3.2 ends it at the pattern's `)`", () => {
	const script = command({ turns: 1, every: 1, slow: 1 })[2]!;
	/** What bash 3.2 takes for the inside of each `$( )`. */
	const inside = (text: string) =>
		[...text.matchAll(/\$\((?!\()/g)].map(({ index }) => {
			let depth = 0;
			for (let at = index + 1; at < text.length; at++) {
				if (text[at] === "(") depth++;
				if (text[at] === ")" && --depth === 0) return text.slice(index, at + 1);
			}
			return text.slice(index);
		});
	assert.ok(inside(script).length > 5);
	assert.deepEqual(
		inside(script).filter((each) => /\bcase\b/.test(each)),
		[],
	);
	assert.equal(inside('x "$(a | while read l; do case $l in b) c ;; esac; done)"')[0]!.includes("case"), true);
});

for (const shell of ["sh", ...(BASH32 === undefined ? [] : [BASH32])])
	it(`Linux: the script itself, on this machine, in ${shell}`, { skip: process.platform !== "linux" }, async () => {
		const [, ...args] = command({ turns: 2, every: 1, slow: 20 });
		const { stdout } = await run(shell, args, { cwd: "/", timeout: 20_000 });
		const read = readAll(stdout, 1_000);
		assert.equal(read.length, 2);
		const { now } = read[1]!;
		assert.ok(now.cpu !== null && now.cpu >= 0 && now.cpu <= 100, JSON.stringify(now));
		assert.ok(now.memoryLeft > 0 && now.memoryLeft < now.memoryTotal && now.cores > 0, JSON.stringify(now));
		assert.ok(now.disk !== null && now.disk.left <= now.disk.total && now.startedAt !== null, JSON.stringify(now));
		assert.ok(stdout.length / 2 < 1_500, `${stdout.length} characters`);
	});

it("the hour: averages by column, and a gap where nobody measured", () => {
	const history = new History();
	const at = (seconds: number) => AT + seconds * 1000;
	for (const [second, cpu] of [
		[0, 10],
		[3, 20],
		[6, 30],
		[12, 50],
	] as const)
		history.add(at(second), cpu, 40);
	// Once a minute, its average is of all that minute.
	history.add(at(72), 8, 60);
	history.cut();
	history.add(at(102), 90, 70);
	const recent = history.recent(at(110));
	assert.equal(recent.length, RECENT_SLOTS);
	assert.deepEqual(recent.slice(-11), [20, 50, 8, 8, 8, 8, 8, 8, null, null, 90]);
	const { cpu, memory, until } = history.hour(at(110));
	assert.deepEqual([cpu.length, memory.length, until], [HOUR_SLOTS, HOUR_SLOTS, at(110)]);
	assert.deepEqual(memory.slice(-11), [40, 40, 60, 60, 60, 60, 60, 60, null, null, 70]);
	history.add(at(102) + 400 * SLOT_MS, null, 10);
	assert.deepEqual(history.recent(at(110) + 400 * SLOT_MS).slice(-2), [null, null], "an unknown CPU isn't 0");
	assert.equal(history.hour(at(110) + 400 * SLOT_MS).memory.at(-1), 10);

	assert.deepEqual(pathsOf([null, 10, 20, null, 5]).line, "M1 90L1.5 90L2.5 80L3 80M4 95L4.5 95L5 95");
	assert.deepEqual(figuresOf([null, 10, 20]), { least: 10, most: 20, average: 15, gaps: true });
	assert.equal(figuresOf([null]), undefined);
});

it("red only when it is short, without blinking", () => {
	const now = (memoryLeft: number, left = 50_000, total = 75_000) =>
		({ memoryTotal: 8_000, memoryLeft, disk: { total, left } }) as Parameters<Short["tell"]>[0];
	const short = new Short();
	const tell = (...args: Parameters<typeof now>) => {
		short.tell(now(...args), false);
		return short.now.join();
	};
	assert.equal(tell(2_000), "");
	assert.equal(tell(700), "", "for a moment is nothing");
	assert.equal(tell(700), "memory");
	assert.deepEqual([tell(900), tell(790), tell(900)], ["memory", "memory", "memory"], "around the mark");
	assert.deepEqual([tell(1_300), tell(1_300)], ["memory", ""]);
	assert.deepEqual([tell(2_000, 7_000), tell(2_000, 8_000), tell(2_000, 9_500)], ["disk", "disk", ""]);
	// A tenth of a large disk is plenty.
	assert.equal(tell(2_000, 50_000, 2_000_000), "");
	short.tell(now(4_000), true);
	short.tell(now(4_000), true);
	assert.deepEqual(short.now, ["memory"], "macOS says it itself");
});

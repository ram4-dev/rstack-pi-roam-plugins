// What the lists, the search and the bar's number cost with three accounts of 10,000 invented mails: npm run bench.
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Index, type Row, type Seen } from "../index-db.ts";
import type { Signs } from "../signs.ts";

const MAILS = 10_000;
const DAY = 86_400_000;
const NOW = Date.now();
const WORDS = "contrato reunión presupuesto entrega factura plano turno agua reloj camino mesa puente".split(" ");
const words = (seed: number, count: number) =>
	Array.from({ length: count }, (_, at) => WORDS[(seed * 31 + at * 17 + (seed >> 3)) % 12]).join(" ");
/** The middle one of 15, once warm. */
const say = (name: string, fn: () => unknown) => {
	const times = Array.from({ length: 15 }, () => {
		const start = performance.now();
		fn();
		return performance.now() - start;
	}).sort((a, b) => a - b);
	console.log(`${name.padEnd(56)}${times[7]!.toFixed(1)} ms`);
};

for (const days of [365, 30]) {
	const folder = mkdtempSync(join(tmpdir(), "mail-bench-"));
	const index = new Index(folder);
	const accs = ["a", "b", "c"].map((each) => index.account(each));
	for (const acc of accs) {
		index.own(acc, ["yo@ejemplo.example"]);
		index.setFolders(acc, [
			{ path: "INBOX", name: "INBOX", role: "inbox" },
			{ path: "Sent", name: "Sent", role: "sent" },
		]);
		const [inbox, sent] = ["inbox", "sent"].map((role) => index.folders(acc).find((each) => each.role === role)!.id);
		const seen = (n: number, mine: boolean): Seen => ({
			...{ uid: n + 1, msgid: `<${mine ? "s" : "r"}${n}@x>`, gid: "", thread: `<r${n - (n % 3)}@x>`, labels: [] },
			at: NOW - ((MAILS - n) * days * DAY) / MAILS + (mine ? 60_000 : 0),
			flags: { seen: mine || n % 4 !== 0, flagged: false, deleted: false },
			from: mine
				? { name: "Yo", address: "yo@ejemplo.example" }
				: { name: `Pepe ${n % 700}`, address: `pepe${n % 700}@empresa${n % 90}.example` },
			...{ to: [{ name: "", address: "yo@ejemplo.example" }], cc: [], subject: words(n, 5), heard: [] },
			shape: { parts: [] } as unknown as Seen["shape"],
			// Seven in ten come from no person.
			signs: { sort: n % 10 < 7 ? "list" : "plain", reply: "", traces: n % 7 === 0 ? 1 : 0 } satisfies Signs,
		});
		for (let from = 0; from < MAILS; from += 500)
			index.add(
				acc,
				inbox!,
				Array.from({ length: 500 }, (_, at) => seen(from + at, false)),
				true,
			);
		index.add(
			acc,
			sent!,
			Array.from({ length: 1_000 }, (_, at) => seen(MAILS - 9_000 + at * 9, true)),
			true,
		);
	}
	const places = accs.map((acc) => index.folders(acc).find(({ role }) => role === "inbox")!.id);
	const waiting = () =>
		accs.map((acc, at) => index.waiting(acc, [places[at]!], accs).all.size).reduce((a, b) => a + b);
	/** As after anything changes. */
	const stale = () => index.calm(accs[0]!, `x${Math.random()}`, 1);
	const page = (rows: Row[]) => rows.slice(0, 50).map((row) => index.about(row.acc, row.thread));
	console.log(
		`\n${MAILS * 3} mails in ${days} days; ${waiting()} wait; ${(statSync(join(folder, "index.db")).size / 1e6).toFixed(0)} MB`,
	);
	say("0.4.1's number: not read", () => places.map((place) => index.unread([place])));
	say("the number: how many wait, after a change", () => {
		stale();
		waiting();
	});
	say("the same, with nothing new", waiting);
	say("the list, 50 rows", () => page(index.list(places, 51)));
	say("the list, 50 rows, with who waits, after a change", () => {
		stale();
		waiting();
		page(index.list(places, 51));
	});
	say("only what isn't read", () => page(index.unreadRows(places, 51)));
	say("a search", () => page(index.search(accs, [], "contrato", 51)));
	index.close();
	rmSync(folder, { recursive: true, force: true });
}

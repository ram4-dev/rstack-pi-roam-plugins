// What the list, the search and the bar's number cost with 50,000 invented messages in 400 chats: npm run bench.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Copy } from "../copy.ts";

const [MESSAGES, CHATS] = [50_000, 400];
const NOW = Date.now();
const folder = mkdtempSync(join(tmpdir(), "wa-bench-"));
const copy = new Copy(folder, "banco");
const WORDS = "contrato reunión presupuesto entrega factura plano turno agua reloj camino mesa puente".split(" ");
const text = (seed: number) =>
	Array.from({ length: 9 }, (_, at) => WORDS[(seed * 31 + at * 17 + (seed >> 3)) % 12]).join(" ");
const raw = new Uint8Array(400).fill(7);
const group = (of: number) => of < 40;
for (let from = 0; from < MESSAGES; from += 1_000)
	copy.together(() => {
		for (let n = from; n < from + 1_000; n += 1) {
			// One in three, of the same few busy groups.
			const of = n % 3 === 0 ? n % 9 : n % CHATS;
			const chat = group(of) ? `1203630000${of}@g.us` : `54911${String(of).padStart(8, "0")}@s.whatsapp.net`;
			const mine = n % 5 === 0;
			copy.put({
				...{ chat, id: `M${n}`, mine, sender: `54911${String(n % 90).padStart(8, "0")}@s.whatsapp.net` },
				...{ at: NOW - (MESSAGES - n) * 60_000, kind: "text", text: text(n), status: 4, raw },
				named: group(of) && !mine && n % 50 === 1,
			});
			if (n > MESSAGES - 6_000 && !mine) copy.more(chat, 1);
		}
	});
/** The middle one of 15, once warm. */
const say = (name: string, fn: () => unknown) => {
	const times = Array.from({ length: 15 }, () => {
		const start = performance.now();
		fn();
		return performance.now() - start;
	}).sort((a, b) => a - b);
	console.log(`${name.padEnd(46)}${times[7]!.toFixed(1)} ms`);
};
const ask = { view: "all", words: "", people: [], limit: 50, pins: true } as const;
say("0.1.2's list, 50 rows", () => copy.list("all", "", 50));
say("the list with who waits, 50 rows", () => copy.rows(ask));
say("the same for another list, by where they stand", () => copy.rows({ ...ask, pins: false }));
say("only who waits", () => copy.rows({ ...ask, view: "waits" }));
say("0.1.2's search", () => copy.list("all", "contrato", 50));
say("the search with who waits", () => copy.rows({ ...ask, words: "contrato" }));
say("the bar's number: how many wait", () => copy.waiting());
say("the bar's number in 0.1.2: not read", () => copy.total());
console.log(`${copy.waiting()} of ${CHATS} wait`);
copy.close();
rmSync(folder, { recursive: true, force: true });

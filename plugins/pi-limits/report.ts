import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { Report, Totals } from "./contract.ts";
import type { Hour } from "./store.ts";

const HOUR_MS = 3_600_000;
const SHOWN_SESSIONS = 8;

const nothing = (): Totals => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 });
export function add(sum: Totals, { input, output, cacheRead, cacheWrite, cost }: Totals): void {
	sum.input += input;
	sum.output += output;
	sum.cacheRead += cacheRead;
	sum.cacheWrite += cacheWrite;
	sum.cost += cost;
}
/** Every token that went by, cached or not. */
export const tokensOf = ({ input, output, cacheRead, cacheWrite }: Totals): number =>
	input + output + cacheRead + cacheWrite;

/** Sums `hours` into the spans that begin at `starts` (rising), by model and by session. */
export function reportOf(hours: readonly Hour[], starts: readonly number[], since: number): Report {
	const buckets = starts.map(nothing);
	const models = new Map<string, Report["models"][number]>();
	const sessions = new Map<SessionId, Totals>();
	for (const { hour, session, provider, model, ...totals } of hours) {
		const bucket = starts.findLastIndex((start) => start <= hour * HOUR_MS);
		// A zone at half an hour: the hour the first span begins in counts whole.
		add(buckets[Math.max(0, bucket)]!, totals);
		const key = `${provider}/${model}`;
		const row = models.get(key) ?? { type: provider, model, totals: nothing() };
		models.set(key, row);
		add(row.totals, totals);
		const sum = sessions.get(session) ?? nothing();
		sessions.set(session, sum);
		add(sum, totals);
	}
	const most = (a: { totals: Totals }, b: { totals: Totals }) => tokensOf(b.totals) - tokensOf(a.totals);
	return {
		since,
		buckets,
		models: [...models.values()].sort(most),
		sessions: [...sessions]
			.map(([session, totals]) => ({ session, totals }))
			.sort(most)
			.slice(0, SHOWN_SESSIONS),
		sessionCount: sessions.size,
	};
}

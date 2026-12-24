// Tells the server what the session has spent: Durable already sums it for each conversation, so nothing is counted
// here. At most once every `GATHER_MS`, and never holding up the session's work.
import { type Context, contribute, defineFacet, type Reference, reportError } from "@earendil-works/pi-roam/v1";
import { type Harness, UsageDoc, type UsageState, WorkerBusy, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Ledger, type Spent } from "./own.ts";
import { limitsPlugin } from "./plugin.ts";

/** An agent's run answers many times a minute: one write takes them together. */
const GATHER_MS = 20_000;

export default defineFacet((host) => {
	contribute(host, limitsPlugin.id("teller"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		const harness = self.registry(SessionHarness);
		// The worker stays up until what it gathered is told.
		const busy = self.writable(0);
		self.contribute(WorkerBusy, busy);
		self.onLive(async (ctx) => {
			const teller = new Teller(runtime.value.host.hold(Ledger, {}, ctx), (count) => busy.set(count), ctx);
			const watch = await harness.watch(ctx);
			watch.start(async () => teller.attach(harness.value));
			teller.attach(harness.value);
			ctx.abortSignal?.addEventListener("abort", () => teller.attach(undefined), { once: true });
		});
	});
});

class Teller {
	readonly #ledger: Reference<typeof Ledger>;
	readonly #busy: (count: number) => void;
	readonly #context: Context;
	#durable: Harness | undefined;
	#observation: { detach(): void } | undefined;
	#timer: NodeJS.Timeout | undefined;
	#telling = 0;

	constructor(ledger: Reference<typeof Ledger>, busy: (count: number) => void, context: Context) {
		this.#ledger = ledger;
		this.#busy = busy;
		this.#context = context;
	}

	attach(harness: OpenHarness | undefined): void {
		if (harness?.durable === this.#durable) return;
		this.#observation?.detach();
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#durable = harness?.durable;
		this.#count();
		if (this.#durable === undefined) return;
		this.#observation = this.#durable.observeCommits({
			advance: ({ changes }) => {
				if (changes.some((each) => each.type === "document" && each.record.kind === UsageDoc.definition.kind))
					this.#soon(GATHER_MS);
			},
			end: () => undefined,
		});
		// What an earlier worker had no time to tell, and a session's first word.
		this.#soon(0);
	}

	#soon(ms: number): void {
		if (this.#timer !== undefined) return;
		this.#timer = setTimeout(() => void this.#tell(), ms);
		this.#count();
	}

	#count(): void {
		this.#busy(this.#timer === undefined && this.#telling === 0 ? 0 : 1);
	}

	async #tell(): Promise<void> {
		// What is spent from here on asks for a telling of its own.
		this.#timer = undefined;
		this.#telling++;
		const durable = this.#durable;
		try {
			if (durable !== undefined)
				await this.#ledger.tell({ spent: spentOf(await durable.usage(this.#context)) }, this.#context);
		} catch (error) {
			// The totals only grow: the next time, or the next worker, tells this too.
			if (this.#context.abortSignal?.aborted !== true)
				reportError("limits: what the session spent was not told", error, this.#context);
		} finally {
			this.#telling--;
			this.#count();
		}
	}
}

/** Durable's totals, keyed `provider/model`; only a model's id may have a slash. */
export function spentOf({ models }: UsageState): Spent[] {
	return Object.entries(models).flatMap(([key, usage]) => {
		const slash = key.indexOf("/");
		if (slash < 1) return [];
		return [
			{
				provider: key.slice(0, slash),
				model: key.slice(slash + 1),
				input: usage.input,
				output: usage.output,
				cacheRead: usage.cacheRead,
				cacheWrite: usage.cacheWrite,
				cost: usage.cost.total,
			},
		];
	});
}

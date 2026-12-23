// On a session's worker: how a run it was given ended goes to the clock, and a captain gets tools for its own.

import {
	AssistantEntry,
	type Context,
	contribute,
	defineFacet,
	isChordError,
	reportError,
} from "@earendil-works/pi-roam/v1";
import { drawnInput } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineExtension,
	defineTask,
	type EntryId,
	GenerationTask,
	hook,
	hookTask,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { CaptainToolSets } from "./captains.worker.ts";
import { AutomationRun, type AutomationRunData, Captaincy } from "./contract.ts";
import { automationsPlugin } from "./plugin.ts";
import { ABOUT, captainTools, PROMPT } from "./tools.ts";

type Ended = { runs: string[]; outcome: "done" | "failed" | "stopped"; text: string };

/** The waits before each further try: a server restarting is back within them. */
const RETRY_MS = [1_000, 5_000, 20_000, 60_000];
const TEXT_SENT = 2_000;

async function tell({ runs, outcome, text }: Ended, context: Context): Promise<void> {
	for (let attempt = 0; ; attempt++) {
		try {
			await chord(async (ctx) => {
				const desk = await ctx.get(Captaincy, {});
				for (const run of runs) await desk.ended({ run, outcome, text: text.slice(0, TEXT_SENT) }, ctx);
			}, context);
			return;
		} catch (error) {
			if (context.abortSignal?.aborted === true) throw error;
			const wait = RETRY_MS[attempt];
			if (wait === undefined || isChordError(error, "forbidden")) {
				// The clock asks the session later.
				reportError("automations: how a run ended did not reach the server", error, context);
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, wait));
		}
	}
}

const EndedTask = defineTask<Ended, { phase: "tell" }, null>({
	name: automationsPlugin.id("ended"),
	version: 1,
	initial: () => ({ phase: "tell" }),
	phases: {
		tell: async (task, runtime, context) => {
			await tell(task.input, context);
			await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);
		},
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

type Reads = Pick<Parameters<NonNullable<Parameters<typeof hook<typeof GenerationTask>>[1]["afterRun"]>>[1], "entries">;

/** The automations' runs among the entries of a session's run. */
async function runsIn(api: Reads, first: EntryId, last: EntryId, context: Context): Promise<string[]> {
	const found: string[] = [];
	const range = { minEntryId: first, maxEntryId: last, order: "ascending" } as const;
	let page = await api.entries(range, 100, undefined, context);
	for (;;) {
		for (const entry of page.items) {
			// The harness keeps the plugin's data beside its author.
			if (entry.kind !== AutomationRun.kind) continue;
			const drawn = drawnInput(entry)?.data as AutomationRunData | undefined;
			if (typeof drawn?.run === "string") found.push(drawn.run);
		}
		if (page.next === undefined) return found;
		page = await api.entries(range, 100, page.next, context);
	}
}

const ENDS = hook(GenerationTask, {
	// A task the run waits for: a restart in between loses nothing.
	afterRun: async (run, api, context) => {
		const runs = await runsIn(api, run.first, run.last, context);
		if (runs.length === 0) return undefined;
		const message = (await api.entry(AssistantEntry, run.answer, context))?.model?.[0];
		const text =
			message?.role === "assistant"
				? message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("")
				: "";
		return { tasks: [hookTask(EndedTask, { runs, outcome: "done" as const, text: text.slice(0, TEXT_SENT) })] };
	},
	onRunEnd: async (end, api, context) => {
		if (end.kind !== "unanswered" || end.first === undefined || end.last === undefined) return;
		const runs = await runsIn(api, end.first, end.last, context);
		if (runs.length === 0) return;
		const stopped = end.reason === "aborted";
		const text = stopped ? "" : (end.detail ?? end.reason);
		await tell({ runs, outcome: stopped ? "stopped" : "failed", text }, context);
	},
});

export default defineFacet((host) => {
	contribute(host, automationsPlugin.id("ends"), (self) => {
		self.contribute(HarnessPlugins, [
			defineExtension({ name: automationsPlugin.id("ends"), hooks: [ENDS], tasks: [EndedTask] }),
		]);
		self.contribute(CaptainToolSets, { about: ABOUT, prompt: PROMPT, tools: captainTools });
	});
});

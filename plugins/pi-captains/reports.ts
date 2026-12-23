// A crew session's run ends: its final answer goes to the captain. An answered run hands it to a task the run waits
// for, so a restart in between doesn't lose it; a run that failed or was stopped is told once as it ends.

import { AssistantEntry, type Context, isChordError, reportError } from "@earendil-works/pi-roam/v1";
import { chord, defineTask, GenerationTask, hook, hookTask } from "@earendil-works/pi-roam/v1/worker";
import { getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import { type LogbookId, LogbookKind, type Outcome } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";

type ToTell = { thing: LogbookId; run: string; outcome: Outcome; text: string };

/** The waits before each further try: a server restarting is back within them. */
const RETRY_MS = [1_000, 5_000, 20_000, 60_000];

async function tell({ thing, ...report }: ToTell, context: Context): Promise<void> {
	for (let attempt = 0; ; attempt++) {
		try {
			await chord(async (ctx) => (await getThingWith(LogbookKind, thing, "work", ctx)).report(report, ctx), context);
			return;
		} catch (error) {
			if (context.abortSignal?.aborted === true) throw error;
			const wait = RETRY_MS[attempt];
			// Refused (moved out of the crew, the captain archived): no try will do better.
			if (wait === undefined || isChordError(error, "forbidden")) {
				reportError("captains: a crew session's report did not reach its captain", error, context);
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, wait));
		}
	}
}

export const ReportTask = defineTask<ToTell, { phase: "tell" }, null>({
	name: captainsPlugin.id("report"),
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

/** The hooks of a crew session under logbook `thing`; `main`: whether a conversation is the session's own, no subagent's. */
export function reportHooks(session: string, thing: LogbookId, main: (conversation: string) => boolean) {
	return [
		hook(GenerationTask, {
			afterRun: async (run, api, context) => {
				if (!main(String(api.conversationId))) return undefined;
				const message = (await api.entry(AssistantEntry, run.answer, context))?.model?.[0];
				const text =
					message?.role === "assistant"
						? message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("")
						: "";
				if (text.trim() === "") return undefined;
				return {
					tasks: [
						hookTask(ReportTask, { thing, run: `${session}:${run.answer}`, outcome: "answered" as const, text }),
					],
				};
			},
			onRunEnd: async (end, api, context) => {
				if (end.kind !== "unanswered" || !main(String(api.conversationId))) return;
				const stopped = end.reason === "aborted";
				await tell(
					{
						thing,
						run: `${session}:end:${end.taskId}`,
						outcome: stopped ? "stopped" : "failed",
						text: stopped ? "" : (end.detail ?? end.reason),
					},
					context,
				);
			},
		}),
	];
}

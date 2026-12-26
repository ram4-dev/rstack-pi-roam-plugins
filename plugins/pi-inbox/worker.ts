// Asks a model, on the worker of the Inbox's own session (engine.ts). No conversation is used: a task of Pi's harness asks
// with the models the session has, so that nothing is written in a transcript. What is asked is only in memory: the task
// that is kept knows the number of the question and nothing else.

import {
	allow,
	type Context,
	constant,
	defineFacet,
	deny,
	invalid,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { defineExtension, defineTask } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Answer, Asking, type Question } from "./engine.ts";
import { onlyTo, quiet } from "./model-request.ts";
import { inboxPlugin } from "./plugin.ts";

type Models = Parameters<Parameters<typeof defineTask>[0]["phases"][string]>[1]["models"];
type Job = { readonly run: (models: Models, signal: AbortSignal) => Promise<void> };
const READY_MS = 30_000;
const NONE: Answer = {
	...{ said: "", stop: "error", status: 0, elsewhere: false, missing: false, failed: "" },
	...{ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};

/** By the number their task has: one that isn't here is of before this started, and there is nothing left to do of it. */
const jobs = new Map<string, Job>();
const Ask = defineTask<{ id: string }, { phase: "ask" }, null>({
	name: inboxPlugin.id("ask"),
	version: 1,
	initial: () => ({ phase: "ask" }),
	phases: {
		ask: async (task, runtime, context) => {
			const job = jobs.get(task.input.id);
			jobs.delete(task.input.id);
			await job?.run(runtime.models, runtime.signal);
			await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);
		},
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

async function askOf(models: Models, question: Question, signal: AbortSignal): Promise<Answer> {
	const model = models.getModel(question.provider, question.model);
	if (model === undefined) return { ...NONE, missing: true };
	let status = 0;
	let elsewhere = false;
	const guard = onlyTo(question.host, {
		heard: (response) => {
			status = response.status;
		},
		refused: () => {
			elsewhere = true;
		},
	});
	const asked = models.completeSimple(
		model,
		{
			systemPrompt: question.rules,
			messages: [{ role: "user", content: question.text, timestamp: Date.now() }],
			tools: [],
		},
		{
			signal: AbortSignal.any([signal, AbortSignal.timeout(question.waitMs)]),
			maxTokens: question.most,
			maxRetries: 0,
			cacheRetention: "short",
			fetch: guard,
			onPayload: quiet,
		},
	);
	// It says its failures in what it answers; one it throws is said the same way.
	const message = await asked.catch((error: unknown) => (signal.aborted ? Promise.reject(error) : String(error)));
	if (typeof message === "string") return { ...NONE, status, elsewhere, failed: message };
	const { input, output, cacheRead, cacheWrite } = message.usage;
	return {
		...{ status, elsewhere, missing: false, stop: message.stopReason, failed: message.errorMessage ?? "" },
		said: message.content.map((part) => (part.type === "text" ? part.text : "")).join(""),
		...{ input, output, cacheRead, cacheWrite },
	};
}

export default defineFacet((host, self) => {
	self.contribute(HarnessPlugins, [defineExtension({ name: inboxPlugin.id("ask"), tasks: [Ask] })]);
	host.serve(
		Asking,
		(_params, _principal, _admitted, object) => {
			const harness = object.registry(SessionHarness);
			const open = async (ctx: Context): Promise<OpenHarness> => {
				const within = withAbortSignal(AbortSignal.timeout(READY_MS), ctx);
				const opened = await until(harness, (value) => value !== undefined, within);
				await opened!.ready(within);
				return opened!;
			};
			const run = async <T>(ctx: Context, fn: (models: Models, signal: AbortSignal) => Promise<T>): Promise<T> => {
				const { durable } = await open(ctx);
				const id = crypto.randomUUID();
				const done = Promise.withResolvers<T>();
				const stopped = ctx.abortSignal;
				jobs.set(id, {
					run: async (models, signal) => {
						const all = stopped === undefined ? signal : AbortSignal.any([signal, stopped]);
						await fn(models, all).then(done.resolve, done.reject);
					},
				});
				try {
					const root = await durable.root(ctx);
					await root.commit(
						(tx) =>
							tx.createTask(
								Ask,
								{ id },
								{ ownership: { kind: "conversation" }, background: true, abandonOnRestart: true },
							),
						ctx,
					);
					durable.resume();
					stopped?.addEventListener("abort", () => done.reject(stopped.reason), { once: true });
					return await done.promise;
				} finally {
					jobs.delete(id);
				}
			};
			return {
				ready: async ({ provider, model }, ctx) =>
					run(ctx, async (models) => models.getModel(provider, model) !== undefined),
				ask: async (question, ctx) => {
					if (question.text === "") throw invalid("args", "inbox: nothing to ask");
					return run(ctx, (models, signal) => askOf(models, question, signal));
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("inbox: the server's own")),
			untraced: true,
		},
	);
});

// Asks a model, on the worker of the Inbox's own session (engine.ts). No conversation is used: a task of Pi's harness asks
// with the models the session has, so that nothing is written in a transcript. What is asked is only in memory: the task
// that is kept knows the number of the question and nothing else.

import {
	AssistantEntry,
	allow,
	type Context,
	constant,
	defineFacet,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { conversationId, drawnInput } from "@earendil-works/pi-roam/v1/harness";
import { SAID_MAX } from "@earendil-works/pi-roam/v1/sessions";
import { defineExtension, defineTask, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import {
	HarnessPlugins,
	type OpenHarness,
	SessionHarness,
	SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type Answer, Asking, type Question } from "./engine.ts";
import { type ErrandData, ErrandEntry, Heard } from "./errand-contract.ts";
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
	serveHeard(host);
});

/** As many entries back as it is looked for: an errand of long ago is told by how it ended then. */
const PAGE = 100;
const PAGES = 30;
/** How an errand goes in this session: by what the person gave (`ErrandEntry`), and the first answer after it. */
function serveHeard(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Heard,
		(_params, _principal, _admitted, object) => {
			const harness = object.registry(SessionHarness);
			const settings = object.registry(SessionSettings);
			return {
				of: async ({ id }, ctx) => {
					const within = withAbortSignal(AbortSignal.timeout(READY_MS), ctx);
					const { durable } = (await until(harness, (value) => value !== undefined, within))!;
					const known = await until(settings, (value) => value !== undefined, within);
					if (known == null || !known.known) return { state: "unknown", text: "" };
					const found = await durable.conversation(conversationId(known.main), within);
					if (found === undefined) return { state: "unknown", text: "" };
					return found.commit(async (tx) => {
						const { run } = await tx.doc(LiveDoc, found.id);
						const query = { conversationId: found.id, order: "descending" } as const;
						/** The first one after it, as they come newest first. */
						let answer = "";
						let cursor: Parameters<typeof tx.scanEntries>[2];
						for (let pages = 0; pages < PAGES; pages += 1) {
							const page = await tx.scanEntries(query, PAGE, cursor);
							for (const entry of page.items) {
								// The harness keeps this plugin's data beside its author.
								const given = entry.kind === ErrandEntry.kind ? drawnInput(entry)?.data : undefined;
								if (given !== undefined) {
									if ((given as ErrandData).id === id)
										return answer !== ""
											? { state: "answered" as const, text: answer }
											: { state: run === undefined ? ("ended" as const) : ("working" as const), text: "" };
									// What was said after another one isn't this one's.
									answer = "";
									continue;
								}
								answer = finalAnswer(entry) ?? answer;
							}
							cursor = page.next;
							if (cursor === undefined) break;
						}
						// It isn't in its transcript: it waits for what runs now to end.
						return { state: "waiting" as const, text: "" };
					}, within);
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("inbox: the server's own")),
			untraced: true,
		},
	);
}
/** What an agent said to end its run, in words. */
function finalAnswer(entry: Parameters<typeof AssistantEntry.is>[0]): string | undefined {
	if (!AssistantEntry.is(entry)) return undefined;
	const message = entry.model?.[0];
	if (message?.role !== "assistant" || message.stopReason !== "stop") return undefined;
	const text = message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");
	return text.trim() === "" ? undefined : text.slice(0, SAID_MAX);
}

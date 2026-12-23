// The harnesses on a session's worker: a pi-ai provider each, whose request is one whole turn of its CLI on the
// machine the session works on.
import { BACKGROUND_CONTEXT, type Context, contribute, defineFacet, type Provider, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import {
	type AssistantMessage,
	createAssistantMessageEventStream,
	getCurrentTools,
	type Message,
	WorkerRuntime,
	withChordHost,
} from "@earendil-works/pi-roam/v1/worker";
import { type MachineProcessStarter, MachineProcesses } from "@earendil-works/pi-roam/v1/worker/environments";
import { type OpenHarness, SessionHarness, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { CLIS } from "./cli/all.ts";
import type { Cli } from "./cli/harness.ts";
import { apiOf, AntigravityProvider, ClaudeCodeProvider, CodexProvider, OpenCodeProvider } from "./contract.ts";
import { handoffPrompt } from "./handoff.ts";
import { locationFor } from "./place.ts";
import { antigravityPlugin } from "./plugin.ts";
import { type Place, runTurn } from "./turn.ts";

/** What a turn reads of its session, at each turn. */
type Session = {
	readonly harness: () => OpenHarness | undefined;
	readonly starter: () => MachineProcessStarter;
	readonly nameOf: (machine: string) => string | undefined;
	/** The worker's context: one without its host reaches no machine but This device. */
	readonly context: () => Context;
};

export default defineFacet((host, self) => {
	// Read from an object of the plugin's own: a facet reads no registry.
	let harness: { readonly value: OpenHarness | undefined } | undefined;
	let starter: { readonly value: MachineProcessStarter } | undefined;
	let runtime: { readonly value: WorkerRuntime } | undefined;
	let names: ReadonlyMap<string, { readonly value: string }> = new Map();
	contribute(host, antigravityPlugin.id("harness"), (object) => {
		harness = object.registry(SessionHarness);
		starter = object.registry(MachineProcesses);
		runtime = object.registry(WorkerRuntime);
		// The machines the agents hold, for their names alone: the environments plugin gives what is done on them.
		thingHarness(object, Machine, (things) => {
			names = new Map(things.map(({ thing, ref }) => [thing, ref.name]));
			return {};
		});
	});
	const session: Session = {
		harness: () => harness?.value,
		starter: () => {
			if (starter === undefined) throw new Error("This session is still starting: ask again.");
			return starter.value;
		},
		nameOf: (machine) => names.get(machine)?.value,
		context: () => {
			if (runtime === undefined) throw new Error("This session is still starting: ask again.");
			return withChordHost(runtime.value.host, BACKGROUND_CONTEXT);
		},
	};
	thingHarness(self, ClaudeCodeProvider);
	thingHarness(self, CodexProvider);
	thingHarness(self, OpenCodeProvider);
	thingHarness(self, AntigravityProvider);
	self.contribute(ModelProviderCode, [
		{ kind: ClaudeCodeProvider.name, load: async () => providerOf(CLIS["claude-code"], session) },
		{ kind: CodexProvider.name, load: async () => providerOf(CLIS.codex, session) },
		{ kind: OpenCodeProvider.name, load: async () => providerOf(CLIS.opencode, session) },
		{ kind: AntigravityProvider.name, load: async () => providerOf(CLIS.antigravity, session) },
	]);
});

/** The machine and folder the request's agents work in now. */
async function placeOf(
	cli: Cli,
	{ harness, nameOf, context: own }: Session,
	messages: readonly Message[],
	needsFolder: boolean,
	signal: AbortSignal | undefined,
): Promise<Place> {
	const open = harness();
	if (open === undefined) throw new Error("This session is still starting: ask again.");
	const location = locationFor(messages, open.locations.value, nameOf, needsFolder);
	const name = nameOf(location.machine) ?? "this session's machine";
	const unreachable = `${name} can't be reached now, so ${cli.facts.name} can't work there.`;
	const base = own();
	const env = await open.env(location, signal === undefined ? base : withAbortSignal(signal, base)).catch((error: unknown) => {
		signal?.throwIfAborted();
		throw new Error(unreachable, { cause: error });
	});
	if (env === undefined) throw new Error(`${name} doesn't let this session's agents work there now.`);
	return { machine: location.machine, name, folder: location.folder, env, context: base };
}

export function providerOf(cli: Cli, session: Session): Provider {
	const { facts } = cli;
	const streamSimple: Provider["streamSimple"] = (model, context, options) => {
		const stream = createAssistantMessageEventStream();
		const message: AssistantMessage = {
			role: "assistant",
			content: [],
			api: model.api,
			provider: model.provider,
			model: model.id,
			usage: {
				input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "stop",
			timestamp: Date.now(),
		};
		const text = { type: "text" as const, text: "" };
		let after: "text" | "tool" | undefined;
		const say = (delta: string) => {
			if (message.content.length === 0) {
				message.content.push(text);
				stream.push({ type: "text_start", contentIndex: 0, partial: message });
			}
			text.text += delta;
			stream.push({ type: "text_delta", contentIndex: 0, delta, partial: message });
		};
		const run = async () => {
			stream.push({ type: "start", partial: message });
			const tools = new Set(getCurrentTools(context.messages).map(({ name }) => name));
			const allowed =
				tools.size === 0
					? undefined
					: {
							read: tools.has("read"),
							write: tools.has("edit") || tools.has("write"),
							run: tools.has("bash"),
						};
			const place = await placeOf(cli, session, context.messages, allowed !== undefined, options?.signal);
			const prompt = handoffPrompt(context.messages, allowed && place.folder, model.contextWindow);
			const { output } = await runTurn(
				cli,
				place,
				(env, start, ctx) => session.starter().start(env, start, ctx),
				{ model: model.id, prompt, allowed },
				(event) => {
					const gap = after === undefined || (after === "text" && event.kind === "text") ? "" : "\n\n";
					say(gap + (event.kind === "text" ? event.text : event.line));
					after = event.kind;
				},
				options?.signal,
			);
			// What the chat takes, estimated: the CLI counts its own prompt and every step, which Pi must not compact for.
			message.usage.input = Math.ceil(prompt.length / 4);
			message.usage.output = output;
			message.usage.totalTokens = message.usage.input + output;
			if (message.content.length > 0)
				stream.push({ type: "text_end", contentIndex: 0, content: text.text, partial: message });
			stream.push({ type: "done", reason: "stop", message });
		};
		run().catch((error: unknown) => {
			const reason = options?.signal?.aborted ? "aborted" : "error";
			message.stopReason = reason;
			message.errorMessage = error instanceof Error ? error.message : String(error);
			stream.push({ type: "error", reason, error: message });
		});
		return stream;
	};
	return {
		id: facts.id,
		name: facts.name,
		// The CLI holds its own sign-in: nothing secret passes through Pi.
		auth: { apiKey: { name: facts.name, resolve: async () => ({ auth: { apiKey: apiOf(facts) } }) } },
		getModels: () => [],
		chatApis: [apiOf(facts)],
		stream: (model, context, options) => streamSimple(model, context, { signal: options?.signal }),
		streamSimple,
	};
}

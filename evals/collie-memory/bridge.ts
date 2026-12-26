// Has a real model answer the collies' requests. Pi Roam makes each request whole (prompt, tools, messages) and runs the
// tools; the model behind is Claude Code's command line, with the sign-in this machine has: its system prompt is the
// request's, and its only tools the request's, which go back to Pi Roam to be run. So one run of the command line is one
// run of the collie, and nothing of Claude Code's own (tools, memory files, settings) takes part.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { contentText, getSystemMessageText, renderSystemMessageUpdate } from "@earendil-works/pi-ai/utils/text";
import { emptyConfig, strange } from "./aislar.ts";
import type { Reply } from "./provider/contract.ts";

type Tool = { readonly name: string; readonly description: string; readonly parameters: object };
type Said = {
	readonly role: "system" | "user" | "assistant" | "toolResult";
	readonly content: string | { type: string; text?: string }[];
	readonly sections?: Record<string, string | null>;
	readonly toolsAdded?: readonly Tool[];
	readonly isError?: boolean;
};

export type Model = { readonly model: string; readonly effort: string };
/** What the subscription has used, from 0 to 1, as the command line said last. */
export type Quota = { fiveHour: number; week: number; overage: boolean };

export type Spent = {
	requests: number;
	/** All that went in, over all requests, and how much of it was read from the cache. */
	input: number;
	cached: number;
	output: number;
	/** What the first request held. */
	context: number;
	/** At the list price; a subscription pays nothing for it. */
	usd: number;
	ms: number;
};

type Usage = Readonly<Record<string, number>>;
type Limits = {
	readonly unifiedWindows?: Readonly<Record<string, { readonly utilization: number }>>;
	readonly isUsingOverage?: boolean;
};
/** The lines of the command line's output that are read. */
type Event =
	| { readonly type: "assistant"; readonly message: { readonly id: string; readonly usage: Usage } }
	| { readonly type: "rate_limit_event"; readonly rate_limit_info?: Limits }
	| {
			readonly type: "result";
			readonly usage: Usage;
			readonly total_cost_usd: number;
			readonly is_error: boolean;
			readonly result: string;
	  };

const IDS = /[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;
/** Calls of one answer arrive one after another: this long after the first, all are taken to be there. */
const TOGETHER_MS = 150;

type Call = {
	readonly tool: string;
	readonly args: Record<string, unknown>;
	readonly done: (text: string, isError: boolean) => void;
};

export async function openBridge(quota: Quota) {
	const talks = new Map<string, Talk>();
	const server = createServer((request, response) => {
		void (async () => {
			const [, what, id] = (request.url ?? "").split("/");
			const talk = talks.get(id ?? "");
			if (talk === undefined) return void response.writeHead(404).end();
			if (what === "mcp") return talk.mcp(request, response);
			const { messages } = JSON.parse(await bodyOf(request)) as { messages: Said[] };
			const reply = await talk.answer(messages);
			response.end(JSON.stringify(reply));
		})().catch((error) => response.headersSent || response.writeHead(500).end(String(error)));
	});
	server.requestTimeout = 0;
	await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return {
		/** `summary`: what a compaction gets; `script`: the collie's first answers, before the model takes over. */
		talk(id: string, model: Model, script: readonly string[], summary: string) {
			const talk = new Talk(`${base}/mcp/${id}`, model, [...script], summary, quota);
			talks.set(id, talk);
			return {
				url: `${base}/pi/${id}`,
				talk,
				close: () => {
					talk.end();
					talks.delete(id);
				},
			};
		},
		close: () => {
			for (const talk of talks.values()) talk.end();
			server.closeAllConnections();
			server.close();
		},
	};
}

/** The command line asks for the person's profile meanwhile: when it comes before the request, the run begins again. */
const TRIES = 8;

export class Talk {
	readonly spent: Spent = { requests: 0, input: 0, cached: 0, output: 0, context: 0, usd: 0, ms: 0 };
	/** The whole prompt of the model's first request, for looking at it. */
	prompt = "";
	/** The scripts it wrote, whole. */
	readonly codes: string[] = [];
	/** Rejects when a run can't count: at once, for Pi Roam would try again and again. */
	readonly broken: Promise<never>;
	#break: (error: Error) => void = () => {};
	#cli: ChildProcess | undefined;
	#tools: readonly Tool[] = [];
	/** Pi Roam's request waiting for what the model says. */
	#waiting: ((reply: Reply) => void) | undefined;
	#fail: ((error: Error) => void) | undefined;
	#asked: Call[] = [];
	#running: Call[] = [];
	#config: string | undefined;
	#given: readonly string[] = [];
	#tries = 0;
	#timer: NodeJS.Timeout | undefined;
	/** The ids of this run in the prompt and what stands for them, so that equal prompts are equal. */
	readonly #ids = new Map<string, string>();
	#ended = false;
	readonly url: string;
	readonly model: Model;
	readonly script: string[];
	readonly summary: string;
	readonly quota: Quota;

	constructor(url: string, model: Model, script: string[], summary: string, quota: Quota) {
		this.url = url;
		this.model = model;
		this.script = script;
		this.summary = summary;
		this.quota = quota;
		this.broken = new Promise((_, reject) => {
			this.#break = reject;
		});
		this.broken.catch(() => {});
	}

	answer(messages: readonly Said[]): Promise<Reply> {
		const [first] = messages;
		if (first?.sections === undefined) return Promise.resolve({ text: this.summary, calls: [] });
		// A session the collie started: the case ends without it, so it never answers.
		if (first.sections.captain === undefined) return new Promise(() => {});
		const scripted = this.script.shift();
		if (scripted !== undefined) return Promise.resolve({ text: scripted, calls: [] });
		return new Promise((resolve, reject) => {
			this.#waiting = resolve;
			this.#fail = reject;
			if (this.#cli === undefined) this.#start(messages);
			else this.#results(messages);
		});
	}

	/** What the tools gave goes back to the model, with what changed of the prompt meanwhile. */
	#results(messages: readonly Said[]): void {
		const at = messages.findLastIndex(({ role }) => role === "assistant");
		const after = messages.slice(at + 1);
		const results = after.filter(({ role }) => role === "toolResult");
		const news = after.filter(({ role }) => role !== "toolResult").map(updateText);
		const calls = this.#running;
		this.#running = [];
		calls.forEach((call, n) => {
			const result = results[n];
			const text = result === undefined ? "No result." : contentText(result.content as never);
			const more = n === calls.length - 1 ? news.map((each) => `\n\n${each}`).join("") : "";
			call.done(this.#plain(text + more), result?.isError === true);
		});
		if (this.#asked.length > 0) this.#hand();
	}

	#start(messages: readonly Said[]): void {
		const [system, ...rest] = messages as [Said, ...Said[]];
		this.#tools = system.toolsAdded ?? [];
		this.prompt = this.#plain(getSystemMessageText(system as never));
		// The command line takes one message: what came before it in this context goes on top of it.
		const said = this.#plain(
			rest
				.map((each) =>
					each.role === "assistant"
						? `[Your last answer in this conversation: ${contentText(each.content as never)}]`
						: each.role === "system"
							? updateText(each)
							: contentText(each.content as never),
				)
				.join("\n\n"),
		);
		const folder = mkdtempSync(join(tmpdir(), "ce-"));
		this.#config = join(folder, "config");
		this.#given = [this.prompt, said];
		const file = join(folder, "system.txt");
		writeFileSync(file, this.prompt);
		const { model, effort } = this.model;
		const began = Date.now();
		const cli = spawn(
			"claude",
			[
				...["-p", "--model", model, "--effort", effort, "--system-prompt-file", file, "--tools", ""],
				...["--setting-sources", "", "--strict-mcp-config", "--disable-slash-commands"],
				...["--mcp-config", JSON.stringify({ mcpServers: { pi: { type: "http", url: this.url } } })],
				...["--allowedTools", "mcp__pi", "--output-format", "stream-json", "--verbose"],
			],
			{
				cwd: folder,
				// The real home, where its sign-in is: the server under test runs with one of its own.
				env: {
					...process.env,
					HOME: process.env.REAL_HOME ?? process.env.HOME,
					...emptyConfig(this.#config),
					MCP_TOOL_TIMEOUT: "600000",
				},
				stdio: ["pipe", "pipe", "pipe"],
			},
		);
		this.#cli = cli;
		cli.stdin.end(said);
		let errors = "";
		cli.stderr.on("data", (part) => {
			errors += part;
		});
		cli.on("error", (error) => this.#fail?.(error));
		const again = () => this.#start(messages);
		const seen = new Set<string>();
		let end: Extract<Event, { type: "result" }> | undefined;
		createInterface({ input: cli.stdout }).on("line", (line) => {
			let event: Event;
			try {
				event = JSON.parse(line) as Event;
			} catch {
				return;
			}
			if (this.#cli !== cli) return;
			if (event.type === "assistant" && this.#isMixed(again)) return;
			if (event.type === "assistant" && !seen.has(event.message.id)) {
				seen.add(event.message.id);
				this.spent.requests++;
				if (seen.size === 1) this.spent.context = inputOf(event.message.usage);
			}
			if (event.type === "rate_limit_event") this.#limits(event.rate_limit_info);
			if (event.type !== "result") return;
			this.spent.input = inputOf(event.usage);
			this.spent.cached = event.usage.cache_read_input_tokens ?? 0;
			this.spent.output = event.usage.output_tokens ?? 0;
			this.spent.usd = event.total_cost_usd;
			this.spent.ms = Date.now() - began;
			end = event;
		});
		// Once it ended its record is whole: only then is its answer taken.
		cli.on("close", (code) => {
			const isDone = this.#cli === cli && !this.#ended && !this.#isMixed(again, true);
			rmSync(folder, { recursive: true, force: true });
			if (!isDone) return;
			if (end === undefined) this.#fail?.(new Error(`the command line ended with ${code}: ${errors.slice(-300)}`));
			else if (end.is_error) this.#fail?.(new Error(`the model failed: ${String(end.result).slice(0, 300)}`));
			else this.#waiting?.({ text: end.result === "" ? "(no text)" : end.result, calls: [] });
			this.#waiting = undefined;
		});
	}

	/**
	 * Whether something that is not the collie's got into its requests. Then the run begins again, or fails where its
	 * tools already ran: it never counts. `whole`: its record has to be there.
	 */
	#isMixed(again: () => void, whole = false): boolean {
		const found = strange(this.#config ?? "", this.#given) ?? (whole ? ["no record of its requests"] : []);
		if (found.length === 0) return false;
		this.#cli?.kill("SIGKILL");
		this.#asked = [];
		clearTimeout(this.#timer);
		if (this.codes.length === 0 && ++this.#tries < TRIES) {
			this.spent.requests = 0;
			again();
		} else {
			const error = new Error(`something of outside in the request: ${found.map((text) => text.slice(0, 60))}`);
			this.#break(error);
			this.#fail?.(error);
		}
		return true;
	}

	#limits(info: Limits | undefined): void {
		const { five_hour, seven_day } = info?.unifiedWindows ?? {};
		if (five_hour !== undefined) this.quota.fiveHour = five_hour.utilization;
		if (seven_day !== undefined) this.quota.week = seven_day.utilization;
		if (info?.isUsingOverage === true) this.quota.overage = true;
	}

	/** The model's calls become Pi Roam's answer; it runs them and asks again with what they gave. */
	#hand(): void {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			if (this.#waiting === undefined || this.#asked.length === 0) return;
			this.#running = this.#asked;
			this.#asked = [];
			this.#waiting({ text: "", calls: this.#running.map(({ tool, args }) => ({ tool, args })) });
			this.#waiting = undefined;
		}, TOGETHER_MS);
	}

	/** The part of MCP the command line needs to list and call the request's tools. */
	async mcp(request: IncomingMessage, response: ServerResponse): Promise<void> {
		if (request.method !== "POST") return void response.writeHead(405).end();
		const { id, method, params } = JSON.parse(await bodyOf(request));
		if (id === undefined) return void response.writeHead(202).end();
		const give = (result: unknown) => {
			if (!response.writableEnded)
				response
					.writeHead(200, { "content-type": "application/json" })
					.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
		};
		if (method === "initialize")
			return give({
				protocolVersion: params.protocolVersion,
				capabilities: { tools: {} },
				serverInfo: { name: "pi", version: "1" },
			});
		if (method === "tools/list")
			return give({
				tools: this.#tools.map(({ name, description, parameters }) => ({
					name,
					description,
					inputSchema: parameters,
				})),
			});
		if (method !== "tools/call") return give({});
		if (typeof params.arguments?.code === "string") this.codes.push(params.arguments.code);
		this.#asked.push({
			tool: params.name,
			args: this.#real(params.arguments ?? {}),
			done: (text, isError) => give({ content: [{ type: "text", text }], isError }),
		});
		this.#hand();
	}

	#plain(text: string): string {
		return text.replace(IDS, (id) => {
			let name = this.#ids.get(id);
			if (name === undefined) {
				name = `01a00000-0000-7000-8000-${String(this.#ids.size + 1).padStart(12, "0")}`;
				this.#ids.set(id, name);
			}
			return name;
		});
	}
	#real(args: Record<string, unknown>): Record<string, unknown> {
		let text = JSON.stringify(args);
		for (const [id, name] of this.#ids) text = text.replaceAll(name, id);
		return JSON.parse(text);
	}

	end(): void {
		this.#ended = true;
		clearTimeout(this.#timer);
		this.#cli?.kill("SIGKILL");
	}
}

const updateText = (said: Said): string =>
	said.role === "system" ? `[System] ${renderSystemMessageUpdate(said as never)}` : contentText(said.content as never);

const inputOf = (usage: Usage): number =>
	(usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);

async function bodyOf(request: IncomingMessage): Promise<string> {
	let body = "";
	for await (const part of request) body += part;
	return body;
}

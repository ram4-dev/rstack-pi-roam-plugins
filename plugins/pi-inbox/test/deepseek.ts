// In the place of a provider, a machine here that speaks as its API does and writes down, byte by byte, all it is sent:
// what goes out is read as it would go, through Pi's own code for a compatible endpoint, from a session's own worker.

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { CompatibleKind } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { setWorld } from "../world.ts";

export const KEY = "sk-CLAVE-DE-PRUEBA-7f3a";
export const MODEL = "deepseek-v4-flash";
type Person = Extract<PiRoamPrincipal, { kind: "person" }>;
/** A compatible endpoint at `host`, made and signed in as a person does. */
export async function endpoint(server: TestServer, place: WorkspaceId, by: Person, host: string): Promise<string> {
	// Where keys are kept is still being made as the server starts.
	for (const end = Date.now() + 20_000; ; await new Promise((resolve) => setTimeout(resolve, 200)))
		try {
			return await made(server, place, by, host);
		} catch (error) {
			if (Date.now() > end || !String(error).includes("vault")) throw error;
		}
}
async function made(server: TestServer, place: WorkspaceId, by: Person, host: string): Promise<string> {
	const attempt = await (await server.client(by, context)).root(async (ctx) => {
		const auth = await ctx.get(CredentialSignIn, {});
		const id = await auth.start({ flow: flowOf(CompatibleKind), method: "api_key" }, ctx);
		const asked = await until(
			auth.attempt,
			(now) => now?.status === "working" && now.prompt !== null,
			within("the key's question", ctx),
		);
		await auth.answer({ prompt: (asked as unknown as { prompt: { prompt: never } }).prompt.prompt, value: KEY }, ctx);
		await until(auth.attempt, (now) => now?.status === "done", within("signed in", ctx));
		return id;
	}, context);
	return server.host.root(async (ctx) => {
		const connection = { api: "openai-completions" as const, baseUrl: `http://${host}/v1` };
		const { thing } = await makeThing(
			await ctx.get(Things, {}),
			CompatibleKind,
			{ workspace: place, name: "nan", input: { connection, attempt }, by: { kind: "person", person: by.person } },
			ctx,
		);
		const held = withTicks(await ctx.get(CompatibleKind.contract, { workspace: place, thing }), "configure")!;
		const definition = { id: MODEL, name: "DeepSeek V4 Flash", reasoning: true, contextWindow: 1_048_576 };
		await held.setModel({ model: MODEL as never, definition }, ctx);
		return thing;
	}, context);
}

export type Request = { readonly path: string; readonly headers: Record<string, unknown>; readonly raw: string };

/** `read`: what it is asked, for `answer`: the JSON that sorting sends. */
export async function deepseek<T = { from: string; subject?: string; text: string }>(
	answer: (message: T) => string,
	read: (text: string) => T = JSON.parse,
) {
	const got: Request[] = [];
	/** `to`: it sends whoever asks to another machine. `usage`: it says what it took. `late`: how long it takes. `finish`: why it ended. */
	const state = { status: 200, to: "", usage: true, late: 0, finish: "stop", error: "Insufficient Balance" };
	const server = createServer(async (request, response) => {
		let raw = "";
		for await (const part of request) raw += part;
		got.push({ path: `${request.method} ${request.url}`, headers: request.headers, raw });
		if (state.late > 0) await new Promise((resolve) => setTimeout(resolve, state.late));
		if (state.to !== "") {
			response.writeHead(307, { location: `http://${state.to}${request.url}` });
			return response.end();
		}
		if (state.status !== 200) {
			response.writeHead(state.status, { "content-type": "application/json" });
			return response.end(JSON.stringify({ error: { message: state.error } }));
		}
		const { messages } = JSON.parse(raw) as { messages: { role: string; content: unknown }[] };
		const said = messages.at(-1)!.content;
		const text = typeof said === "string" ? said : (said as { text: string }[]).map((part) => part.text).join("");
		const chunk = (more: object) =>
			response.write(
				`data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "x", ...more })}\n\n`,
			);
		response.writeHead(200, { "content-type": "text/event-stream" });
		chunk({ choices: [{ index: 0, delta: { role: "assistant", content: answer(read(text)) } }] });
		chunk({ choices: [{ index: 0, delta: {}, finish_reason: state.finish }] });
		if (state.usage)
			chunk({
				choices: [],
				usage: {
					...{ prompt_tokens: 700, completion_tokens: 2, total_tokens: 702 },
					...{ prompt_cache_hit_tokens: 600, prompt_cache_miss_tokens: 100 },
					prompt_tokens_details: { cached_tokens: 600 },
				},
			});
		response.end("data: [DONE]\n\n");
	});
	await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
	const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
	const heard: unknown[] = [];
	setWorld({ every: 250, settle: 0, heard: (error) => heard.push(error) });
	return {
		...{ got, state, host, heard },
		close: () => {
			setWorld(undefined);
			server.closeAllConnections();
			server.close();
		},
	};
}

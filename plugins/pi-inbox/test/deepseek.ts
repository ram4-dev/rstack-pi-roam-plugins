// In DeepSeek's place, a machine here that speaks as its API does and writes down, byte by byte, all it is sent: what
// goes out is read as it would go, through Pi's own code for that provider.

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { loadProvider } from "@earendil-works/pi-roam/v1/server";
import { setWorld } from "../world.ts";

export type Request = { readonly path: string; readonly headers: Record<string, unknown>; readonly raw: string };

export async function deepseek(answer: (message: { from: string; subject?: string; text: string }) => string) {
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
		chunk({ choices: [{ index: 0, delta: { role: "assistant", content: answer(JSON.parse(text)) } }] });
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
	const real = (await loadProvider("deepseek"))!;
	const flash = real.getModels().find(({ id }) => /flash/.test(id))!;
	const heard: unknown[] = [];
	setWorld({
		...{ provider: real, every: 250, settle: 0, heard: (error) => heard.push(error) },
		model: () => ({ ...flash, baseUrl: `http://${host}` }) as never,
	});
	return {
		...{ got, state, host, heard },
		close: () => {
			setWorld(undefined);
			server.closeAllConnections();
			server.close();
		},
	};
}

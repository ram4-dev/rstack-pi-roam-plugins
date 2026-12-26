// A guard of the test's own over the same Pi, through which what it asks of Pi may be slow, or never answer. The plugin's
// goes on beside it, and knows of nothing it did until Pi starts again.
import { type Context, BACKGROUND_CONTEXT as context, Workspace, withCancel } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Guard } from "../guard.ts";
import type { World } from "./world.ts";

type Any = (...all: unknown[]) => unknown;
/** What happens to a call of `member` on a place or on an MCP server: `call` lets it through. */
type Way = (member: string, call: () => unknown, args: unknown[]) => unknown;

const through = (held: object, way: Way): object =>
	new Proxy(held, {
		get: (of, name) => {
			const member = Reflect.get(of, name);
			if (typeof member !== "function") return member;
			return name === "setRole" || name === "setTransport"
				? (...args: unknown[]) => way(name, () => (member as Any).apply(of, args), args)
				: member.bind(of);
		},
	});

export async function guardOn(w: World, way: Way) {
	const runtime = (await w.server().host.registry(ServerRuntime, context)).value;
	const slow = (ctx: object) =>
		new Proxy(ctx, {
			get: (of, key) => {
				const value = Reflect.get(of, key);
				if (key !== "get") return typeof value === "function" ? value.bind(of) : value;
				return async (contract: unknown, params: unknown) => {
					const held = (await (value as Any).call(of, contract, params)) as object;
					return contract === Workspace || contract === McpServerKind.contract ? through(held, way) : held;
				};
			},
		});
	const host = {
		root: (fn: (ctx: object) => Promise<unknown>, at: Context, options: object) =>
			runtime.host.root((ctx) => fn(slow(ctx)), at, options),
	};
	const guard = new Guard(
		() => new Proxy(runtime, { get: (of, key) => (key === "host" ? host : Reflect.get(of, key)) }),
	);
	const { context: own, cancel } = withCancel(context);
	void runtime.host.root((root) => guard.run(root), own).catch(() => undefined);
	return { guard, cancel };
}

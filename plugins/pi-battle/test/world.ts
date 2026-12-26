// A real server of Pi with the game, people, and tokens told to the real Limits.
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { TestServer } from "@earendil-works/pi-roam/v1/testing";
import { ArenaKind } from "../contract.ts";

const at = (name: string) => fileURLToPath(new URL(`../../${name}/`, import.meta.url));
export const [BATTLE, LIMITS, LOOK] = [at("pi-battle"), at("pi-limits"), at("pi-ram4-look")] as const;

export const asServer = <T>(t: TestServer, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
export const piOf = (t: TestServer) => asServer(t, async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
export const arenaOf = (t: TestServer) =>
	asServer(t, async (ctx) => (await ctx.get(OneThing, { kind: ArenaKind.name })).thing.value);

type By =
	| { readonly kind: "person"; readonly person: PersonId }
	| { readonly kind: "agent"; readonly session: SessionId };
export const session = (t: TestServer, workspace: WorkspaceId, by: By, name: string) =>
	asServer(t, async (ctx) => {
		const made = { workspace, name, input: { shared: true }, by } as never;
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace as SessionId;
	});
/** Tells Limits that `session` used `tokens` just now, as its worker would. */
export const used = (t: TestServer, id: SessionId, tokens: number) =>
	asServer(t, async (ctx) => {
		const { Store } = (await import(`${LIMITS}store.ts`)) as typeof import("../../pi-limits/store.ts");
		const spent = [{ provider: "faux", model: "m", input: tokens, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 }];
		const store = await ctx.get(Store, {});
		await store.begin({ now: 0 }, ctx);
		await store.tell({ session: id, madeAt: Date.now(), now: Date.now(), spent }, ctx);
	});

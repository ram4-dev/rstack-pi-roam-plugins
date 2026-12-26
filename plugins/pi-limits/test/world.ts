// A real server with real model providers of Pi, signed in through its own flows against addresses answered here.
import "./apart.ts";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Limits } from "../contract.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const TOKEN = "sk-ant-oat01-test-only-not-a-real-token";

type Answer = { readonly status?: number; readonly body: unknown; readonly headers?: Record<string, string> };
/** Answers `fetch` for the hosts of `answers`; the rest goes where it went. What was asked is in `asked`. */
export function answering(some: Record<string, () => Answer>) {
	const answers: Record<string, () => Answer> = { [CLAUDE_PROFILE]: profile, ...some };
	const real = globalThis.fetch;
	const asked: { url: string; headers: Headers }[] = [];
	globalThis.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		const answer = answers[url.host + url.pathname];
		if (answer === undefined) {
			if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return real(input, init);
			throw new Error(`no answer here for ${url.host}`);
		}
		asked.push({ url: String(url), headers: new Headers(init?.headers) });
		const { status = 200, body, headers = {} } = answer();
		return new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json", ...headers },
		});
	};
	return {
		asked,
		stop: () => {
			globalThis.fetch = real;
		},
	};
}
export const CLAUDE_TOKEN = "platform.claude.com/v1/oauth/token";
export const CLAUDE_USAGE = "api.anthropic.com/api/oauth/usage";
export const CLAUDE_PROFILE = "api.anthropic.com/api/oauth/profile";
export const ORGANIZATION = "org-of-the-tests";
export const MAIL = "persona@example.com";
const profile = () => ({
	body: { account: { uuid: "acct_private", email: MAIL }, organization: { uuid: ORGANIZATION } },
});
export const signedIn = () => ({ body: { access_token: TOKEN, refresh_token: "refresh-test", expires_in: 36_000 } });

export const asServer = <T>(t: TestServer, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
export const piOf = (t: TestServer) => asServer(t, async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));

/** Signs `person` in to Pi's provider `type` as its form does, and makes the provider at `workspace`. */
export async function signIn(...args: Parameters<typeof signInOnce>) {
	// A Pi just started may still be making its vault.
	for (let tries = 0; ; tries++) {
		try {
			return await signInOnce(...args);
		} catch (error) {
			if (tries === 20 || (error as { code?: string }).code !== "pi.secrets.vault-failed") throw error;
			await new Promise((done) => setTimeout(done, 500));
		}
	}
}
async function signInOnce(
	t: TestServer,
	person: PagePerson,
	workspace: WorkspaceId,
	type: string,
	{ method, answers, name }: { method: string; answers: readonly string[]; name: string },
) {
	const kind = builtInKindOf(type)!;
	const attempt = await t.host.root(
		async (ctx) => {
			const flow = await ctx.get(CredentialSignIn, {});
			const id = await flow.start({ flow: flowOf(kind), method }, ctx);
			let last = "";
			for (const value of answers) {
				const now = await until(
					flow.attempt,
					(each) => each?.status !== "working" || (each.prompt !== null && each.prompt.prompt !== last),
					within("the sign-in's question", ctx),
				);
				if (now?.status !== "working" || now.prompt === null) throw new Error(JSON.stringify(now));
				last = now.prompt.prompt;
				await flow.answer({ prompt: now.prompt.prompt, value }, ctx);
			}
			const end = await until(flow.attempt, (each) => each?.status !== "working", within("the sign-in", ctx));
			if (end?.status !== "done") throw new Error(JSON.stringify(end));
			return id;
		},
		context,
		{ principal: person },
	);
	return asServer(t, async (ctx) => {
		const by = { kind: "person", person: person.person } as const;
		return (await makeThing(await ctx.get(Things, {}), kind, { workspace, name, input: { attempt }, by }, ctx)).thing;
	});
}

export function makeSession(
	t: TestServer,
	person: PagePerson,
	workspace: WorkspaceId,
	name: string,
	provider?: string,
	shared = true,
): Promise<SessionId> {
	return asServer(t, async (ctx) => {
		const model = provider === undefined ? undefined : { provider, model: ids.model("faux-1"), thinking: "off" };
		const input = { shared, ...(model === undefined ? {} : { model }) };
		const by = { kind: "person", person: person.person } as const;
		const made = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{ workspace, name, input, by } as never,
			ctx,
		);
		return made.workspace as SessionId;
	});
}

export const tell = (t: TestServer, session: SessionId, text: string) =>
	asServer(t, async (ctx) =>
		(await ctx.get(SessionControl, { session })).send(
			{
				text,
				author: { kind: "plugin", plugin: ids.plugin("test.maker"), name: "Test" },
				requestId: `tell:${Math.random()}`,
			},
			ctx,
		),
	);

export const asPerson = <T>(
	t: TestServer,
	person: PagePerson,
	workspace: WorkspaceId,
	fn: (ref: import("@earendil-works/pi-roam/v1").Reference<typeof Limits>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => t.host.root(async (ctx) => fn(await ctx.get(Limits, { workspace }), ctx), context, { principal: person });

import {
	arr,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	epochNow,
	forbidden,
	type IdOf,
	int,
	invalid,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	reportError,
	str,
	type ThingId,
	union,
	until,
} from "@earendil-works/pi-roam/v1";
import { OneThing, ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { CrewListeners } from "./captains.ts";
import { Said, VerdictsKind } from "./contract.ts";
import { type GithubApp, GithubRefused, githubApp, isKey } from "./github-app.ts";
import { messages } from "./messages.ts";
import { verdictsPlugin } from "./plugin.ts";
import { followQueue, publish } from "./publish.ts";
import { pullOf, verdictOf } from "./verdict.ts";

type Root = Ctx<PiRoamPrincipal>;

const Kept = verdictsPlugin.thingValue(VerdictsKind, "kept", {
	version: 1,
	schema: obj({
		/** `token`: what the vault knows the key by. */
		app: union([obj({ id: int(), slug: str(), token: str() }), nul()]),
		recent: arr(Said),
	}),
	empty: { app: null, recent: [] },
});
const RECENT = 30;
/** How often merge queues are looked at, and for how long after the last word on a repository. */
const QUEUE_MS = 45_000;
const QUEUE_FOR_MS = 3 * 86_400_000;

/** What Pi's server does with the thing, for no page: a crew session's end, and a look at the merge queues. */
const Desk = verdictsPlugin.local("desk", {
	version: 1,
	params: { thing: str<ThingId>() },
	members: {
		ended: method(
			obj({ run: str(), role: union([str(), nul()]), text: str(), repos: arr(str()) }),
			union([str(), nul()]),
		),
		queues: method(obj({})),
	},
});

export default defineFacet((host) => {
	/** The App as last used, by its vault token: another key is another App. */
	let app: { readonly token: string; readonly github: GithubApp } | undefined;
	const appOf = async (thing: ThingId, id: number, token: string, root: Root): Promise<GithubApp> => {
		if (app?.token === token) return app.github;
		const key = await withSecret(
			await root.get(Secrets, {}),
			{ thing, token },
			(bytes) => new TextDecoder().decode(bytes),
			root,
		);
		app = { token, github: githubApp({ app: id, key }) };
		return app.github;
	};
	const words = (error: unknown) => (error instanceof Error ? error.message : String(error));

	thingServer(host, VerdictsKind, {
		values: [Kept],
		implement: ({ thing, caller, self }) => {
			const kept = Kept.at(self, thing);
			const runtime = self.registry(ServerRuntime);
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			const drop = (token: string, ctx: Root) =>
				asServer(async (root) => (await root.get(Secrets, {})).remove({ thing, token }, root), ctx).catch((error) =>
					reportError("verdicts: an old key stayed in the vault", error, ctx),
				);
			return {
				status: () =>
					self.derive([kept.value], ([{ app: set, recent }]) => ({
						app: set === null ? null : { id: set.id, slug: set.slug },
						recent: [...recent],
					})),
				connect: async ({ app: id, key }, ctx) => {
					const pem = `${key.trim()}\n`;
					if (!isKey(pem))
						throw invalid("args", "verdicts: no private key", { message: messages.message("badKey") });
					let slug: string;
					try {
						slug = await githubApp({ app: id, key: pem }).whoami();
					} catch (error) {
						const offline = error instanceof GithubRefused && (error.status === 0 || error.status >= 500);
						throw invalid("args", `verdicts: ${words(error)}`, {
							message: messages.message(offline ? "offline" : "refused"),
						});
					}
					const token = await asServer(
						async (root) =>
							(await root.get(Secrets, {})).put({ thing, value: new TextEncoder().encode(pem) }, root),
						ctx,
					);
					const before = kept.value.value.app;
					await kept.update((now) => ({ ...now, app: { id, slug, token } }), ctx);
					if (before !== null) await drop(before.token, ctx);
					return null;
				},
				disconnect: async (_args, ctx) => {
					const before = kept.value.value.app;
					await kept.update((now) => ({ ...now, app: null }), ctx);
					app = undefined;
					if (before !== null) await drop(before.token, ctx);
					return null;
				},
				waive: async ({ pull }, ctx) => {
					if (caller.kind !== "person") throw forbidden("verdicts: only a person lets a pull request in");
					const at = pullOf(pull);
					if (at === undefined)
						throw invalid("args", "verdicts: no pull request", { message: messages.message("badPull") });
					const set = kept.value.value.app;
					if (set === null) throw invalid("args", "verdicts: no App", { message: messages.message("noApp") });
					let sha: string | undefined;
					try {
						const github = await asServer((root) => appOf(thing, set.id, set.token, root), ctx);
						sha = await github.headOf(at.repo, at.number);
						if (sha !== undefined)
							await github.say(at.repo, sha, "neutral", {
								run: "waived",
								title: "Not verified: let in by its owner",
								summary: "No verifier looked at this commit. A person let it in from Pi.",
							});
					} catch (error) {
						if (!(error instanceof GithubRefused && error.status === 404))
							throw invalid("args", `verdicts: ${words(error)}`, { message: messages.message("offline") });
					}
					if (sha === undefined)
						throw invalid("args", "verdicts: not there", { message: messages.message("notInstalled") });
					const said: Said = { at: epochNow(), repo: at.repo, sha, result: "waived", note: "", by: caller.person };
					await kept.update((now) => ({ ...now, recent: [said, ...now.recent].slice(0, RECENT) }), ctx);
					return said;
				},
			};
		},
	});

	host.serve(Desk, ({ thing }, self) => {
		const kept = Kept.at(self, thing as IdOf<typeof VerdictsKind>);
		const note = (said: Said, root: Root) =>
			kept.update((now) => ({ ...now, recent: [said, ...now.recent].slice(0, RECENT) }), root);
		return {
			ended: async ({ run, role, text, repos }, root) => {
				const set = kept.value.value.app;
				if (role !== "verifier" || set === null) return null;
				const verdict = verdictOf(text);
				if (verdict === undefined)
					return "Nothing was put on GitHub: the report does not end with the line `VEREDICTO: PASS` or `VEREDICTO: FAIL` and then `HEAD:` with the whole commit. Ask the verifier for them.";
				const { sha, passed } = verdict;
				const said = (repo: string, result: Said["result"], more = ""): Said => ({
					...{ at: epochNow(), repo, sha, result, note: more, by: null },
				});
				try {
					const done = await publish(await appOf(thing, set.id, set.token, root), repos, verdict, run, text);
					if (done.kind === "said") {
						await note(said(done.repo, done.result), root);
						return `The check rstack/verifier says ${passed ? "PASS" : "FAIL"} on ${done.repo} at ${sha}.`;
					}
					if (done.kind === "failedBefore") {
						await note(said(done.repo, "failedBefore"), root);
						return `NOT published: ${sha} had failed before, and a commit that failed never passes. It needs a new commit.`;
					}
					await note(said("", "nowhere"), root);
					return `NOT published: no repository linked to you, with the GitHub App installed, has the commit ${sha}. Was it pushed?`;
				} catch (error) {
					await note(said("", "error", words(error)), root);
					return `NOT published: ${words(error)}. Ask the verifier for its verdict again later.`;
				}
			},
			queues: async (_args, root) => {
				const { app: set, recent } = kept.value.value;
				const since = epochNow() - QUEUE_FOR_MS;
				const repos = new Set(recent.flatMap(({ repo, at }) => (repo !== "" && at > since ? [repo] : [])));
				if (set === null || repos.size === 0) return null;
				const github = await appOf(thing, set.id, set.token, root);
				// One that can't be read now is looked at again in the next round.
				for (const repo of repos) await followQueue(github, repo).catch(() => 0);
				return null;
			},
		};
	});

	contribute(host, verdictsPlugin.id("verdicts"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const desk = async (root: Root) => {
			const { thing } = await root.get(OneThing, { kind: VerdictsKind.name });
			return root.get(Desk, { thing: (await until(thing, (id) => id !== "", root)) as ThingId });
		};
		self.contribute(CrewListeners, {
			ended: async ({ run, role, text, repos }, root) =>
				(await (await desk(root)).ended({ run, role, text, repos: [...repos] }, root)) ?? undefined,
		});
		self.onLive(async (ctx: Context) => {
			const every = Number(process.env.RAM4_VERDICTS_QUEUE_MS ?? QUEUE_MS);
			const over = () => ctx.abortSignal?.aborted === true;
			while (!over()) {
				await new Promise<void>((resolve) => {
					const timer = setTimeout(resolve, every);
					ctx.abortSignal?.addEventListener(
						"abort",
						() => {
							clearTimeout(timer);
							resolve();
						},
						{ once: true },
					);
				});
				if (over()) return;
				await runtime.value.host
					.root(async (root) => (await desk(root)).queues({}, root), ctx)
					.catch((error) => reportError("verdicts: the merge queues could not be followed", error, ctx));
			}
		});
	});
});

// GitHub as the App: its key signs a short pass, that gets a token for one repository, and with it checks are read and
// written. Neither leaves this file. Server only.

import { createPrivateKey, createSign } from "node:crypto";

export const CHECK = "rstack/verifier";
/** Tests put a server of their own here. */
const api = () => process.env.RAM4_VERDICTS_API ?? "https://api.github.com";
const TIMEOUT_MS = 15_000;

export type AppKey = { readonly app: number; readonly key: string };
export type Conclusion = "success" | "failure" | "neutral";

/** What GitHub did not do; `status` 0: it did not answer. */
export class GithubRefused extends Error {
	readonly status: number;
	constructor(status: number, said: string) {
		super(
			status === 0 ? "GitHub could not be reached" : `GitHub answered ${status}${said === "" ? "" : `: ${said}`}`,
		);
		this.status = status;
	}
}

// biome-ignore lint/suspicious/noExplicitAny: GitHub's answers; what is taken of them is checked where it is.
type Json = any;

async function ask(token: string, method: string, path: string, body?: object): Promise<Json> {
	let response: Response;
	try {
		response = await fetch(`${api()}${path}`, {
			method,
			headers: {
				authorization: `Bearer ${token}`,
				accept: "application/vnd.github+json",
				"x-github-api-version": "2022-11-28",
				"user-agent": "ram4-verdicts",
			},
			signal: AbortSignal.timeout(TIMEOUT_MS),
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		});
	} catch {
		throw new GithubRefused(0, "");
	}
	const answer: Json = await response.json().catch(() => null);
	if (response.ok) return answer;
	throw new GithubRefused(response.status, typeof answer?.message === "string" ? answer.message.slice(0, 200) : "");
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The App's own pass, good for nine minutes. */
function pass({ app, key }: AppKey): string {
	// A clock a little ahead of GitHub's would be refused.
	const now = Math.floor(Date.now() / 1000) - 30;
	const said = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: now, exp: now + 540, iss: String(app) })}`;
	return `${said}.${createSign("RSA-SHA256").update(said).sign(key, "base64url")}`;
}

/** Whether `key` is a private key of the kind GitHub gives. */
export function isKey(key: string): boolean {
	try {
		return createPrivateKey(key).asymmetricKeyType === "rsa";
	} catch {
		return false;
	}
}

export function githubApp(login: AppKey) {
	const tokens = new Map<string, { readonly token: string; readonly until: number }>();
	/** A token for `repo` alone; `undefined`: the App isn't installed there. */
	const tokenFor = async (repo: string): Promise<string | undefined> => {
		const known = tokens.get(repo.toLowerCase());
		if (known !== undefined && known.until > Date.now()) return known.token;
		let installation: Json;
		try {
			installation = await ask(pass(login), "GET", `/repos/${repo}/installation`);
		} catch (error) {
			if (error instanceof GithubRefused && error.status === 404) return undefined;
			throw error;
		}
		const made = await ask(pass(login), "POST", `/app/installations/${Number(installation?.id)}/access_tokens`, {
			repositories: [repo.split("/")[1]],
		});
		if (typeof made?.token !== "string") throw new GithubRefused(200, "no token");
		tokens.set(repo.toLowerCase(), { token: made.token, until: Date.now() + 50 * 60_000 });
		return made.token;
	};
	return {
		/** The App as GitHub knows it: whether the key is its own. */
		whoami: async (): Promise<string> => String((await ask(pass(login), "GET", "/app"))?.slug ?? ""),
		installed: async (repo: string) => (await tokenFor(repo)) !== undefined,
		/** What this App said of `sha`, newest first; `undefined`: `repo` has no such commit, or isn't the App's. */
		said: async (repo: string, sha: string): Promise<readonly Conclusion[] | undefined> => {
			const token = await tokenFor(repo);
			if (token === undefined) return undefined;
			try {
				const name = encodeURIComponent(CHECK);
				const found = await ask(
					token,
					"GET",
					`/repos/${repo}/commits/${sha}/check-runs?check_name=${name}&app_id=${login.app}&filter=all&per_page=100`,
				);
				const runs: Json[] = Array.isArray(found?.check_runs) ? found.check_runs : [];
				return runs.map((run) => run.conclusion as Conclusion);
			} catch (error) {
				if (error instanceof GithubRefused && (error.status === 404 || error.status === 422)) return undefined;
				throw error;
			}
		},
		say: async (
			repo: string,
			sha: string,
			conclusion: Conclusion,
			{ title, summary, run }: { readonly title: string; readonly summary: string; readonly run: string },
		): Promise<void> => {
			const token = await tokenFor(repo);
			if (token === undefined) throw new GithubRefused(404, "the App is not installed there");
			await ask(token, "POST", `/repos/${repo}/check-runs`, {
				...{ name: CHECK, head_sha: sha, status: "completed", conclusion, external_id: run },
				completed_at: new Date().toISOString(),
				output: { title, summary },
			});
		},
		headOf: async (repo: string, number: number): Promise<string | undefined> => {
			const token = await tokenFor(repo);
			if (token === undefined) return undefined;
			const sha = (await ask(token, "GET", `/repos/${repo}/pulls/${number}`))?.head?.sha;
			return typeof sha === "string" ? sha : undefined;
		},
		/** The merge queue of `repo`'s default branch: the commit GitHub made of each, and the pull request's own. */
		queue: async (repo: string): Promise<readonly { readonly commit: string; readonly head: string }[]> => {
			const token = await tokenFor(repo);
			if (token === undefined) return [];
			const [owner, name] = repo.split("/");
			const found = await ask(token, "POST", "/graphql", {
				query:
					"query($owner:String!,$name:String!){repository(owner:$owner,name:$name){mergeQueue{entries(first:50){" +
					"nodes{headCommit{oid} pullRequest{headRefOid}}}}}}",
				variables: { owner, name },
			});
			const nodes: Json[] = found?.data?.repository?.mergeQueue?.entries?.nodes ?? [];
			return nodes.flatMap((node) =>
				typeof node?.headCommit?.oid === "string" && typeof node?.pullRequest?.headRefOid === "string"
					? [{ commit: node.headCommit.oid, head: node.pullRequest.headRefOid }]
					: [],
			);
		},
	};
}
export type GithubApp = ReturnType<typeof githubApp>;

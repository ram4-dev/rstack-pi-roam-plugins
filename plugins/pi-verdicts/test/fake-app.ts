// GitHub as an App sees it, on this machine: installations, checks, pull requests and a merge queue. It checks the
// App's signature as the real one does.
import { createVerify, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const PAIR = generateKeyPairSync("rsa", {
	modulusLength: 2048,
	publicKeyEncoding: { type: "spki", format: "pem" },
	privateKeyEncoding: { type: "pkcs1", format: "pem" },
});
export const APP = 77;
type Run = { sha: string; conclusion: string; title: string; external_id: string; app: number };

export async function fakeApp(
	repos: Record<string, { commits: string[]; pulls?: Record<number, string>; installed?: boolean }>,
) {
	const runs: Run[] = [];
	const state = { down: false, queue: [] as { commit: string; head: string }[], tokens: 0 };
	const server = createServer(async (request, response) => {
		let body = "";
		for await (const piece of request) body += piece;
		const given = body === "" ? {} : JSON.parse(body);
		const answer = (status: number, value: object) => {
			response.writeHead(status, { "content-type": "application/json" });
			response.end(JSON.stringify(value));
		};
		if (state.down) return answer(503, { message: "Down" });
		const url = new URL(request.url!, "http://github");
		const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
		const signed = () => {
			const [head = "", said = "", mark = ""] = token.split(".");
			const { iss, exp, iat } = JSON.parse(Buffer.from(said, "base64url").toString() || "{}");
			const good = createVerify("RSA-SHA256").update(`${head}.${said}`).verify(PAIR.publicKey, mark, "base64url");
			return good && iss === String(APP) && exp - iat <= 600;
		};
		const path = url.pathname;
		if (path === "/app") return signed() ? answer(200, { slug: "my-verifier" }) : answer(401, { message: "Bad" });
		if (path.startsWith("/app/installations/")) {
			if (!signed()) return answer(401, { message: "Bad" });
			state.tokens++;
			return answer(201, { token: `for:${given.repositories[0]}` });
		}
		if (path === "/graphql")
			return answer(200, {
				data: {
					repository: {
						mergeQueue: {
							entries: {
								nodes: state.queue.map(({ commit, head }) => ({
									headCommit: { oid: commit },
									pullRequest: { headRefOid: head },
								})),
							},
						},
					},
				},
			});
		const [, , owner, name, what, id] = path.split("/");
		const repo = repos[`${owner}/${name}`];
		if (what === "installation")
			return repo === undefined || repo.installed === false || !signed()
				? answer(404, { message: "Not Found" })
				: answer(200, { id: 5 });
		if (token !== `for:${name}` || repo === undefined) return answer(401, { message: "Bad credentials" });
		if (what === "pulls") {
			const sha = repo.pulls?.[Number(id)];
			return sha === undefined ? answer(404, { message: "Not Found" }) : answer(200, { head: { sha } });
		}
		if (what === "commits") {
			if (!repo.commits.includes(id!)) return answer(422, { message: `No commit found for SHA: ${id}` });
			return answer(200, { check_runs: runs.filter((run) => run.sha === id).reverse() });
		}
		if (what === "check-runs") {
			const { head_sha: sha, conclusion, output, external_id } = given;
			runs.push({ sha, conclusion, title: output.title, external_id, app: APP });
			return answer(201, {});
		}
		answer(404, { message: "Not Found" });
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	process.env.RAM4_VERDICTS_API = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return {
		runs,
		state,
		said: () => runs.map(({ sha, conclusion }) => `${sha[0]}:${conclusion}`),
		close: () => {
			delete process.env.RAM4_VERDICTS_API;
			server.closeAllConnections();
			return new Promise((resolve) => server.close(resolve));
		},
	};
}

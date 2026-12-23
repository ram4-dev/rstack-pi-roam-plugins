// Google's sign-in for one person's own app («Personal mode», type «Desktop app»). Google sends the browser back to a
// loopback address, which is the person's own computer and not Pi: they paste that address here.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ask } from "./network.ts";
import { MailError, troubleOf } from "./trouble.ts";

const PAGE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = new URL("https://oauth2.googleapis.com/token");
const REVOKE = new URL("https://oauth2.googleapis.com/revoke");
/** What IMAP asks for; there is no narrower one. */
export const SCOPE = "https://mail.google.com/";
/** Nobody listens there: the browser shows an error, and its address bar what we need. */
export const BACK = "http://127.0.0.1:47125";

export type Client = { readonly id: string; readonly secret: string };
export type Started = { readonly url: string; readonly state: string; readonly verifier: string };

export function start(client: Client, address: string): Started {
	const state = randomBytes(24).toString("base64url");
	const verifier = randomBytes(48).toString("base64url");
	const url = new URL(PAGE);
	url.search = new URLSearchParams({
		...{ client_id: client.id, redirect_uri: BACK, response_type: "code", scope: SCOPE, state },
		...{ code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" },
		// Always a refresh token, also when it was allowed before.
		...{ access_type: "offline", prompt: "consent", login_hint: address },
	}).toString();
	return { url: url.href, state, verifier };
}

/** The code in the pasted address: of this sign-in, and no other. */
export function codeIn(pasted: string, state: string): string {
	let query: URLSearchParams;
	try {
		query = new URL(pasted.trim()).searchParams;
	} catch {
		throw new MailError("state");
	}
	const given = Buffer.from(query.get("state") ?? "");
	const wanted = Buffer.from(state);
	if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new MailError("state");
	if (query.has("error")) throw new MailError("denied");
	const code = query.get("code");
	if (code === null || code === "") throw new MailError("state");
	return code;
}

type Token = { readonly access: string; readonly refresh: string | undefined; readonly expires: number };
async function token(form: Readonly<Record<string, string>>): Promise<Token> {
	const answer = await ask({
		...{ url: TOKEN, method: "POST", max: 64 * 1024, timeout: 20_000 },
		body: new URLSearchParams(form).toString(),
		headers: { "content-type": "application/x-www-form-urlencoded" },
	}).catch((error: unknown) => {
		throw new MailError(troubleOf(error));
	});
	let said: Record<string, unknown> = {};
	try {
		said = JSON.parse(answer.body.toString("utf8")) as Record<string, unknown>;
	} catch {
		// Not Google's words: judged by its status.
	}
	if (answer.status >= 500 || answer.status === 429) throw new MailError("network");
	if (said.error === "invalid_grant") throw new MailError("expired");
	if (said.error === "invalid_client" || said.error === "unauthorized_client") throw new MailError("client");
	if (answer.status !== 200 || typeof said.access_token !== "string") throw new MailError("server");
	// A person may untick the box on Google's page: a token comes all the same, good for nothing.
	if (typeof said.scope === "string" && !said.scope.split(" ").includes(SCOPE)) throw new MailError("denied");
	return {
		access: said.access_token,
		refresh: typeof said.refresh_token === "string" ? said.refresh_token : undefined,
		expires: Date.now() + (typeof said.expires_in === "number" ? said.expires_in : 3_600) * 1_000,
	};
}

export async function finish(client: Client, code: string, verifier: string): Promise<string> {
	const { refresh } = await token({
		...{ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: BACK },
		...{ client_id: client.id, client_secret: client.secret },
	});
	if (refresh === undefined) throw new MailError("server");
	return refresh;
}
export const renew = (client: Client, refresh: string): Promise<Token> =>
	token({
		...{ grant_type: "refresh_token", refresh_token: refresh },
		...{ client_id: client.id, client_secret: client.secret },
	});
/** Best effort: the account goes from here whatever Google says. */
export async function revoke(refresh: string): Promise<void> {
	await ask({
		...{ url: REVOKE, method: "POST", max: 64 * 1024, timeout: 10_000 },
		body: new URLSearchParams({ token: refresh }).toString(),
		headers: { "content-type": "application/x-www-form-urlencoded" },
	}).catch(() => undefined);
}

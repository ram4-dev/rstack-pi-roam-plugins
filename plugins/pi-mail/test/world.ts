// A real Pi with this plugin, and the world it would reach, on this machine: Gmail, iCloud, Google's sign-in and a
// site with pictures, all invented.
import { createHash } from "node:crypto";
import { createServer } from "node:https";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { owner as machineOwner, type PagePerson, type TestServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Account, DeskKind, type LetterLine } from "../contract.ts";
import { BACK, SCOPE } from "../google.ts";
import { setWorld } from "../network.ts";
import { certificates, imapServer } from "./imap-server.ts";
import { smtpServer } from "./smtp-server.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export type Root = Ctx<PiRoamPrincipal>;
export const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
export const CLIENT = { id: "cliente-de-prueba.apps.googleusercontent.com", secret: "GOCSPX-secreto-de-cliente" };
export const APP_PASSWORD = "abcd-efgh-ijkl-mnop";
/** As Google shows it. */
export const GOOGLE_PASSWORD = "qrst uvwx yzab cdef";

export async function outside() {
	const names = [
		"imap.gmail.com",
		"imap.mail.me.com",
		"oauth2.googleapis.com",
		"accounts.google.com",
		"tienda.example",
		"smtp.gmail.com",
		"smtp.mail.me.com",
	];
	const certs = certificates(...names);
	const gmail = await imapServer({
		...{
			gmail: true,
			certs,
			like: "google",
			user: "nadie.de.prueba@gmail.com",
			pass: GOOGLE_PASSWORD.replaceAll(" ", ""),
		},
	});
	const icloud = await imapServer({
		// What iCloud announces before a sign-in, and no more: what it adds after isn't known without an account.
		...{
			certs,
			like: "apple",
			user: "nadie.de.prueba",
			pass: APP_PASSWORD,
			capabilities: ["UIDPLUS", "SPECIAL-USE"],
		},
	});
	for (const name of ["Archive", "Clientes"]) icloud.add(name, name === "Archive" ? "\\Archive" : "");
	const smtp = {
		gmail: await smtpServer({
			...{ certs, later: false, user: "nadie.de.prueba@gmail.com", tokens: gmail.state.tokens },
			pass: () => gmail.state.pass,
			may: () => true,
			// Kept among the sent by itself.
			took: ({ raw }) => void gmail.arrive(raw, "[Gmail]/Sent Mail", ["\\Seen"]),
		}),
		icloud: await smtpServer({
			...{ certs, later: true, user: "nadie.de.prueba@icloud.com" },
			pass: () => icloud.state.pass,
			may: (address) => /@(icloud\.com|estudio\.example)$/.test(address),
			took: () => undefined,
		}),
	};
	const google = {
		refresh: "1//refresco-de-prueba",
		revoked: [] as string[],
		/** The next answer about a token, instead of a good one. */
		says: undefined as { status: number; body: object } | undefined,
		challenge: "",
		code: "4/codigo",
		asked: [] as string[],
	};
	const seen: string[] = [];
	/** How long the site takes to give one. */
	const pictures = { late: 0 };
	let made = 0;
	const web = createServer(certs, (request, answer) => {
		seen.push(`${request.headers.host}${request.url}`);
		const parts: Buffer[] = [];
		request.on("data", (part: Buffer) => parts.push(part));
		request.on("end", () => {
			const form = new URLSearchParams(Buffer.concat(parts).toString());
			const json = (status: number, body: object) => {
				answer.writeHead(status, { "content-type": "application/json" });
				answer.end(JSON.stringify(body));
			};
			if (request.headers.host === "tienda.example") {
				if (request.url === "/lejos.png") {
					answer.writeHead(302, { location: "https://192.168.1.1/admin.png" });
					return answer.end();
				}
				answer.writeHead(200, { "content-type": request.url === "/a.svg" ? "image/svg+xml" : "image/png" });
				const picture = request.url === "/a.svg" ? "<svg xmlns='http://www.w3.org/2000/svg'/>" : PNG;
				if (pictures.late === 0) return answer.end(picture);
				return setTimeout(() => answer.end(picture), pictures.late);
			}
			if (request.url === "/revoke") {
				google.revoked.push(form.get("token") ?? "");
				return json(200, {});
			}
			google.asked.push(form.get("grant_type") ?? "");
			if (google.says !== undefined) {
				const { status, body } = google.says;
				google.says = undefined;
				return json(status, body);
			}
			if (form.get("client_id") !== CLIENT.id || form.get("client_secret") !== CLIENT.secret)
				return json(401, { error: "invalid_client", error_description: "The OAuth client was not found." });
			const access = `ya29.acceso-${++made}`;
			if (form.get("grant_type") === "authorization_code") {
				const proof = createHash("sha256")
					.update(form.get("code_verifier") ?? "")
					.digest("base64url");
				if (form.get("code") !== google.code || form.get("redirect_uri") !== BACK || proof !== google.challenge)
					return json(400, { error: "invalid_grant" });
				gmail.state.tokens.add(access);
				return json(200, { access_token: access, refresh_token: google.refresh, expires_in: 3_599, scope: SCOPE });
			}
			if (form.get("refresh_token") !== google.refresh) return json(400, { error: "invalid_grant" });
			gmail.state.tokens.add(access);
			return json(200, { access_token: access, expires_in: 3_599, scope: SCOPE });
		});
	});
	await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
	const local = (port: number) => ({ address: "127.0.0.1", port });
	const web_ = local((web.address() as { port: number }).port);
	const heard: string[] = [];
	const world = {
		pace: { undo: 300, copy: [200, 400], kept: [100, 300], look: [300, 600], grace: 500 },
		...{ ca: certs.ca, heard: (error: unknown) => heard.push(String((error as Error)?.stack ?? error)) },
		route: {
			...{ "imap.gmail.com:993": local(gmail.port), "imap.mail.me.com:993": local(icloud.port) },
			...{ "oauth2.googleapis.com:443": web_, "tienda.example:443": web_ },
			...{ "smtp.gmail.com:465": local(smtp.gmail.port), "smtp.mail.me.com:587": local(smtp.icloud.port) },
		},
	};
	setWorld(world);
	return {
		...{ gmail, icloud, smtp, google, seen, heard, pictures },
		/** What Google's page sends the browser back to, once the person says yes. */
		allow: (address: string, change: Readonly<Record<string, string>> = {}) => {
			const { searchParams } = new URL(address);
			google.challenge = searchParams.get("code_challenge") ?? "";
			return `${BACK}/?${new URLSearchParams({ state: searchParams.get("state") ?? "", code: google.code, scope: SCOPE, ...change })}`;
		},
		offline: (off: boolean) =>
			setWorld(
				off
					? {
							...world,
							route: Object.fromEntries(Object.keys(world.route).map((name) => [name, local(1)])),
						}
					: world,
			),
		close: async () => {
			setWorld(undefined);
			web.closeAllConnections();
			web.close();
			await gmail.close();
			await icloud.close();
			await smtp.gmail.close();
			await smtp.icloud.close();
		},
	};
}
export type Outside = Awaited<ReturnType<typeof outside>>;

/** `Kind`: the desk as another version of this plugin has it. */
export async function inside(server: TestServer, Kind: typeof DeskKind = DeskKind) {
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const desk = await asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: DeskKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the desk", ctx));
		return idOf(DeskKind, rows[0]!)! as IdOf<typeof DeskKind>;
	});
	const owner = await machineOwner(server, context);
	const holding = async <T>(
		who: PagePerson,
		workspace: WorkspaceId,
		fn: (held: ReturnType<typeof tick>, ctx: Root) => Promise<T>,
	): Promise<T> =>
		(await server.client(who, context)).root(async (ctx) => {
			const held = await ctx.get(Kind.contract, { workspace, thing: desk });
			try {
				return await fn(tick(held), ctx);
			} finally {
				held.release();
			}
		}, context);
	const tick = (held: unknown) => ({
		read: withTicks(held as never, "read" as never) as never as Reader,
		connect: withTicks(held as never, "connect" as never) as never as Connecter | undefined,
		write: withTicks(held as never, "write" as never) as never as Writer | undefined,
	});
	return {
		...{ pi, desk, owner, asServer, holding },
		read: <T>(fn: (read: Reader, ctx: Root) => Promise<T>, who = owner, workspace = pi) =>
			holding(who, workspace, ({ read }, ctx) => fn(read, ctx)),
		write: <T>(fn: (write: Writer, ctx: Root) => Promise<T>, who = owner, workspace = pi) =>
			holding(who, workspace, ({ write }, ctx) => fn(write!, ctx)),
		/** What the person writes, once `ready` says so. */
		letters: (ready: (lines: readonly LetterLine[]) => boolean, what: string) =>
			holding(owner, pi, async ({ write }, ctx) =>
				until(write!.letters as unknown as Watchable<readonly LetterLine[]>, ready, within(what, ctx)),
			),
		connect: <T>(fn: (connect: Connecter, ctx: Root) => Promise<T>) =>
			holding(owner, pi, ({ connect }, ctx) => fn(connect!, ctx)),
		/** The person's accounts, once `ready` says so. */
		mine: (ready: (accounts: readonly Account[]) => boolean, what: string, who = owner, workspace = pi) =>
			holding(who, workspace, async ({ read }, ctx) =>
				until(
					read.mine as unknown as Watchable<Mine>,
					(now) => now.ready && ready(now.accounts),
					within(what, ctx),
				),
			),
	};
}
type Mine = {
	readonly ready: boolean;
	readonly accounts: readonly Account[];
	readonly elsewhere: readonly { readonly id: string; readonly name: string }[];
};
type Granted = NonNullable<ReturnType<typeof readerOf>>;
type Reader = Granted;
type Writer = NonNullable<ReturnType<typeof writerOf>>;
type Connecter = NonNullable<ReturnType<typeof connecterOf>>;
/** Only for their types. */
const heldOf = (ctx: Root) => ctx.get(DeskKind.contract, {} as never);
const readerOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "read");
const connecterOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "connect");
const writerOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "write");

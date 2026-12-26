// The desk on the server: it hears who calls and hands on to the hub, and serves a mail's body and files.

import { createWriteStream } from "node:fs";
import { type FileHandle, open as openFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import {
	BACKGROUND_CONTEXT,
	type Caller,
	type Context,
	type Ctx,
	checkValue,
	contribute,
	defineFacet,
	type FacetHost,
	forbidden,
	type IdOf,
	int,
	invalid,
	isChordError,
	method,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	until,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	Http,
	type HttpRequest,
	type HttpResponse,
	OneThing,
	PageHeadScripts,
	ServerRuntime,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { serveForAgents, serveForInbox, serveGiven } from "./agents.ts";
import { cleanAddress, cleanPassword } from "./app-password.ts";
import { DeskKind, MOST_BYTES } from "./contract.ts";
import { Hub, type Keep, type Secret, why } from "./hub.ts";
import { LettersStore, serveLetters } from "./letters-store.ts";
import { messages } from "./messages.ts";
import { mailPlugin } from "./plugin.ts";
import { APPLE } from "./provider-kinds.ts";
import { bodyHeaders } from "./safe-html.ts";
import { SEND_TROUBLES, type SendTrouble } from "./send-troubles.ts";
import { SendError } from "./smtp.ts";
import { FORGET_SCRIPT } from "./stash.ts";
import { type Kept, Store, serveStore } from "./store.ts";
import { MailError, troubleOf } from "./trouble.ts";

type Root = Ctx<PiRoamPrincipal>;
const BODY = "/x/ram4.mail/body";
const FILE = "/x/ram4.mail/file";
const ATTACH = "/x/ram4.mail/attach";
/** The page is told at most this often. */
const BEAT_MS = 300;

/** Goes up when there is something to read again; it says nothing of what. */
const Pulse = mailPlugin.local("pulse", { version: 1, params: {}, members: { beat: int(), up: method(obj({})) } });

export default defineFacet((host) => {
	serveStore(host);
	serveLetters(host);
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		return {
			beat: self.derive([beat], ([value]) => value),
			up: async () => {
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	let hub: Hub | undefined;
	const running = (): Hub => {
		if (hub === undefined) throw new MailError("network");
		return hub;
	};
	contribute(host, mailPlugin.id("hub"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			const asServer = <T>(fn: (root: Root) => Promise<T>, within: Context = ctx) =>
				runtime.value.host.root(fn, within);
			let timer: NodeJS.Timeout | undefined;
			const changed = () => {
				timer ??= setTimeout(() => {
					timer = undefined;
					asServer(async (root) => (await root.get(Pulse, {})).up({}, root)).catch(() => undefined);
				}, BEAT_MS);
			};
			const { root, desk } = await asServer(async (at) => ({
				root: await (await at.get(Things, {})).pi({}, at),
				desk: await until((await at.get(OneThing, { kind: DeskKind.name })).thing, (id) => id !== "", at),
			}));
			const ours = new Hub({
				...{ cacheDir: runtime.value.cacheDir, dataDir: runtime.value.dataDir, root, changed },
				keep: keepOf(desk as ThingId, (fn) => asServer(fn, BACKGROUND_CONTEXT)),
			});
			hub = ours;
			try {
				await ours.start();
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				if (hub === ours) hub = undefined;
				clearTimeout(timer);
				await ours.stop();
			}
		});
	});

	thingServer(host, DeskKind, {
		// A page of before, not loaded again: nothing it knows changed.
		accepts: { 1: {}, 2: {}, 3: {}, 4: {} },
		implement: ({ thing, workspace, caller, self }) => {
			const pulse = self.get(Pulse, {});
			const me = (): PersonId => personOf(caller);
			/** What is wrong with the call itself is thrown on; the rest, told as a word. */
			const tried = <T>(fn: () => Promise<T>) =>
				fn().catch((error: unknown) => {
					if (isChordError(error) && error.code === "invalid") throw error;
					return why(error);
				});
			/** As `tried`, for what is written and sent. */
			const wrote = <T>(fn: () => Promise<T>) =>
				fn().catch((error: unknown) => {
					if (isChordError(error)) throw error;
					return { kind: "trouble" as const, trouble: sendTroubleOf(error) };
				});
			const others = (all: readonly string[], address: string) => [
				...new Set(all.map((each) => each.trim()).filter((each) => each.toLowerCase() !== address.toLowerCase())),
			];
			return {
				mine: () =>
					self.derive([pulse.beat], ([beat]) => ({
						...{ ready: hub !== undefined, beat },
						accounts: caller.kind === "person" ? (hub?.accounts(caller.person, workspace) ?? []) : [],
						elsewhere: caller.kind === "person" ? (hub?.elsewhere(caller.person, workspace) ?? []) : [],
					})),
				list: async (args) => running().list(me(), workspace, args),
				waiting: () =>
					self.derive([pulse.beat], () =>
						caller.kind === "person" ? (hub?.waiting(caller.person, workspace).waits ?? 0) : 0,
					),
				firsts: () =>
					self.derive([pulse.beat], () =>
						caller.kind === "person" ? (hub?.waiting(caller.person, workspace).firsts ?? 0) : 0,
					),
				firstRows: async ({ account, limit }) => running().firstRows(me(), workspace, account, limit),
				standing: async ({ account, thread }) => running().standing(me(), account, thread),
				quiet: async ({ account, from, on }) => {
					running().quiet(me(), account, from, on);
					return null;
				},
				reasons: async () => running().reasons(me(), workspace),
				sender: async ({ account, thread }) => running().sender(me(), account, thread),
				tell: async ({ account, from, said }) => {
					running().tell(me(), account, from, said);
					return null;
				},
				rows: async (args) => running().rows(me(), workspace, args),
				isWaiting: async ({ account, thread }) => running().isWaiting(me(), account, thread),
				settle: async ({ account, thread, done }) => {
					running().settle(me(), account, thread, done);
					return null;
				},
				older: async (args) => {
					running().older(me(), workspace, args);
					return null;
				},
				find: async (args) => running().find(me(), workspace, args),
				refresh: async () => {
					running().refresh(me(), workspace);
					return null;
				},
				thread: async ({ account, thread }) => {
					try {
						return running().thread(me(), account, thread) ?? { kind: "gone" as const };
					} catch {
						return { kind: "gone" as const };
					}
				},
				body: ({ message, images }, ctx) =>
					tried(async () => {
						const body = await running().body(me(), message, images);
						if (body.kind === "text") return body;
						const path = `${BODY}/${workspace}/${thing}/${message}/${images ? "all" : "none"}`;
						return { ...body, url: await signed(path, ctx) };
					}),
				file: ({ message, part }, ctx) =>
					tried(async () => {
						await running().file(me(), message, part);
						const path = `${FILE}/${workspace}/${thing}/${message}/${encodeURIComponent(part)}`;
						return { kind: "url" as const, url: await signed(path, ctx, "hour") };
					}),
				act: ({ arg, ...args }) =>
					tried(async () => ({
						kind: "done" as const,
						undo: await running().act(me(), { ...args, ...(arg === undefined ? {} : { arg }) }),
					})),
				undo: async ({ account, thread, batch }) => running().undo(me(), account, thread, batch),
				change: async ({ account, name, others: also, here }) => {
					await running().change(me(), account, {
						...{ name, others: others(also, "") },
						place: here === undefined ? undefined : here ? workspace : running().root,
					});
					return null;
				},
				show: async ({ account }) => {
					await running().show(me(), account, workspace);
					return null;
				},
				remove: async ({ account }) => {
					await running().remove(me(), account);
					return null;
				},
				noted: async ({ account }) => {
					running().noted(me(), account);
					return null;
				},
				password: ({ kind, password, others: also, from, ...args }) =>
					tried(async () => {
						const address = cleanAddress(args.address);
						if (kind === "icloud" && !APPLE.test(address))
							throw invalid("args", "mail: not an address of Apple's");
						return {
							kind: "done" as const,
							account: await running().connect(
								{ ...args, kind, address, owner: me(), place: from, others: others(also, address) },
								{ kind: "password", password: cleanPassword(kind, password) },
							),
						};
					}),
				google: ({ clientId, clientSecret, others: also, from, ...args }) =>
					tried(async () => ({
						kind: "go" as const,
						...(await running().google(
							{ ...args, owner: me(), place: from, others: others(also, args.address) },
							{ id: clientId.trim(), secret: clientSecret.trim() },
						)),
					})),
				letters: () =>
					self.derive([pulse.beat], () =>
						caller.kind === "person" ? (hub?.letters.lines(caller.person) ?? []) : [],
					),
				senders: async () => running().letters.senders(me()),
				known: async ({ words }) => running().known(me(), words),
				begin: (args) => wrote(() => running().letters.begin(me(), args)),
				letter: async ({ id }) => running().letters.letter(me(), id) ?? { kind: "gone" as const },
				keep: (args) => running().letters.keep(me(), args),
				discard: async ({ id }) => {
					await running().letters.discard(me(), id);
					return null;
				},
				attach: ({ id, name, size }, ctx) =>
					wrote(async () => {
						running().letters.fits(me(), id, size);
						const path = `${ATTACH}/${workspace}/${thing}/${encodeURIComponent(id)}/${encodeURIComponent(name)}`;
						return { kind: "url" as const, url: await signed(path, ctx) };
					}),
				bring: ({ id, message, part }) =>
					wrote(async () => {
						await running().letters.bring(me(), id, message, part);
						return { kind: "done" as const };
					}),
				detach: async ({ id, file }) => {
					await running().letters.detach(me(), id, file);
					return null;
				},
				send: async (args, ctx) => {
					const by = byHand(ctx);
					if (by !== me()) throw forbidden("mail: only its person sends it");
					return wrote(() => running().letters.send(by, args));
				},
				unsend: async ({ id }) => running().letters.unsend(me(), id),
				noticed: async ({ id }) => {
					await running().letters.noticed(me(), id);
					return null;
				},
				googleBack: ({ attempt, address }) =>
					tried(async () => ({
						kind: "done" as const,
						account: await running().googleBack(me(), attempt, address),
					})),
			};
		},
	});
	serveRoutes(host, running);
	serveForAgents(host, running);
	serveForInbox(host, running);
	serveGiven(host, running);
});

function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person") throw forbidden("mail: a person's only", { message: messages.message("noSignIn") });
	return caller.person;
}
/**
 * Who sends, if it is a person at a page of theirs. What a plugin, an agent or a job does in somebody's name brings that
 * name and no sign-in: it sends nothing.
 */
function byHand({ principal }: Root): PersonId {
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("mail: only a person sends", { message: messages.message("noSignInSend") });
	return principal.person;
}
function sendTroubleOf(error: unknown): SendTrouble {
	if (error instanceof SendError) return error.trouble;
	const trouble = troubleOf(error);
	return SEND_TROUBLES.find((each) => each === trouble) ?? "server";
}
/** `path`, signed in as whoever asks, once; `hour`: a phone's browser asks for a file more than once. */
async function signed(path: string, ctx: Root, lasts: "once" | "hour" = "once"): Promise<string> {
	const { principal } = ctx;
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("mail: a person's to read", { message: messages.message("noSignIn") });
	return (await (await ctx.get(SignIns, {})).urlToken({ signIn: principal.signIn, path, lasts }, ctx)).url;
}

/** Pi's store and vault. A secret is the desk's, and goes with it. */
function keepOf(desk: ThingId, asServer: <T>(fn: (root: Root) => Promise<T>) => Promise<T>): Keep {
	return {
		accounts: () =>
			asServer(async (root) => {
				const rows = await (await root.get(Store, {})).all({}, root);
				// A cut between keeping a secret and its account leaves one nobody asks for.
				await (await root.get(Secrets, {})).keepOnly({ thing: desk, tokens: rows.map(({ token }) => token) }, root);
				return rows;
			}),
		put: (row) => asServer(async (root) => void (await (await root.get(Store, {})).put(row, root))),
		change: (id, part: Partial<Kept>) =>
			asServer(async (root) => {
				const { name, others, place, user, token } = part;
				await (await root.get(Store, {})).change(
					{
						id,
						...(name === undefined ? {} : { name }),
						...(others === undefined ? {} : { others }),
						...(place === undefined ? {} : { place }),
						...(user === undefined ? {} : { user }),
						...(token === undefined ? {} : { token }),
					},
					root,
				);
			}),
		drop: (id) => asServer(async (root) => void (await (await root.get(Store, {})).drop({ id }, root))),
		secret: (token) =>
			asServer(async (root) => {
				try {
					return await withSecret(
						await root.get(Secrets, {}),
						{ thing: desk, token },
						(value) => JSON.parse(new TextDecoder().decode(value)) as Secret,
						root,
					);
				} catch {
					// Not what the vault said: only that it couldn't.
					throw new MailError("vault");
				}
			}),
		hide: (secret) =>
			asServer(async (root) => {
				const value = new TextEncoder().encode(JSON.stringify(secret));
				try {
					return await (await root.get(Secrets, {})).put({ thing: desk, value }, root);
				} catch {
					throw new MailError("vault");
				} finally {
					value.fill(0);
				}
			}),
		forget: (token) =>
			asServer(async (root) => void (await (await root.get(Secrets, {})).remove({ thing: desk, token }, root))),
		letters: {
			froms: () => asServer(async (root) => (await root.get(LettersStore, {})).froms({}, root)),
			mark: (row) => asServer(async (root) => void (await (await root.get(LettersStore, {})).mark(row, root))),
			all: () => asServer(async (root) => (await root.get(LettersStore, {})).all({}, root)),
			one: (id) =>
				asServer(async (root) => (await (await root.get(LettersStore, {})).one({ id }, root)) ?? undefined),
			swap: (was, row) => asServer(async (root) => (await root.get(LettersStore, {})).swap({ was, row }, root)),
			drop: (id, was) => asServer(async (root) => (await root.get(LettersStore, {})).drop({ id, was }, root)),
		},
	};
}

function serveRoutes(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	/** The person the address signs in, if the desk is theirs to read. */
	const reader = async ({ params }: HttpRequest, ctx: Root): Promise<PersonId | undefined> => {
		const { workspace, desk } = params;
		if (checkValue(WorkspaceId, workspace) !== undefined || desk === undefined || ctx.principal?.kind !== "person")
			return undefined;
		try {
			const held = await ctx.get(DeskKind.contract, {
				workspace: workspace as WorkspaceId,
				thing: desk as IdOf<typeof DeskKind>,
			});
			const readable = held.body !== undefined;
			held.release();
			return readable ? ctx.principal.person : undefined;
		} catch (error) {
			if (isChordError(error) && error.code === "forbidden") return undefined;
			throw error;
		}
	};
	const body = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const person = await reader(request, ctx as Root);
		if (person === undefined) return { kind: "error", status: 403 };
		const page = running().page(person, Number(request.params.message), request.params.images === "all");
		return page === undefined
			? { kind: "error", status: 404 }
			: { kind: "html", body: page, headers: bodyHeaders(request.framer) };
	};
	const file = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const person = await reader(request, ctx as Root);
		if (person === undefined) return { kind: "error", status: 403 };
		let handle: FileHandle | undefined;
		try {
			const kept = running().keptFile(person, Number(request.params.message), request.params.part ?? "");
			if (kept === undefined) return { kind: "error", status: 404 };
			const opened = await openFile(kept.path, "r");
			handle = opened;
			const { size, name } = kept;
			let left = size;
			const close = () => void opened.close().catch(() => undefined);
			ctx.abortSignal?.addEventListener("abort", close, { once: true });
			return {
				// Never by its own type, so no browser shows it in Pi's place: it is saved.
				...{ kind: "bytes", mime: "application/octet-stream", size, download: name },
				headers: { "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; sandbox" },
				read: async (offset, length) => {
					const { bytesRead, buffer } = await opened.read(
						Buffer.alloc(Math.min(length, size - offset)),
						0,
						undefined,
						offset,
					);
					left -= bytesRead;
					if (left <= 0) close();
					return new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead);
				},
			};
		} catch (error) {
			await handle?.close();
			if (error instanceof MailError) return { kind: "error", status: 404 };
			throw error;
		}
	};
	const attach = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const person = await reader(request, ctx as Root);
		if (person === undefined) return { kind: "error", status: 403 };
		const { letter = "", name = "" } = request.params;
		try {
			await running().letters.attach(person, letter, name, (path) =>
				pipeline(request.body(MOST_BYTES), createWriteStream(path, { mode: 0o600 })),
			);
			return { kind: "json", value: {} };
		} catch (error) {
			if (error instanceof SendError) return { kind: "error", status: error.trouble === "big" ? 413 : 404 };
			// A body too long or cut short is the request's own answer.
			throw error;
		}
	};
	contribute(host, mailPlugin.id("routes"), (self) => {
		self.contribute(PageHeadScripts, { source: FORGET_SCRIPT, when: "signedOut" });
		self.contribute(Http, {
			csp: { "frame-src": ["'self'"] },
			routes: {
				[`GET ${BODY}/:workspace/:desk/:message/:images`]: { handler: body },
				[`GET ${FILE}/:workspace/:desk/:message/:part`]: { handler: file },
				[`PUT ${ATTACH}/:workspace/:desk/:letter/:name`]: { handler: attach },
			},
		});
	});
}

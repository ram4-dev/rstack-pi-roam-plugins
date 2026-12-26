// The desk on the server: it hears who calls and hands on to the hub, and serves the chats' files.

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
	isChordError,
	method,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	until,
	WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	fileResponse,
	Http,
	type HttpRequest,
	type HttpResponse,
	OneThing,
	ServerRuntime,
	thingAs,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ASK_MS, answer, asking } from "./ai.ts";
import { ChatId, DeskKind } from "./contract.ts";
import { isGroup, phoneOf } from "./copy.ts";
import { Hub, type Keep } from "./hub.ts";
import { IncomingSources } from "./inbox.contract.ts";
import { world } from "./line.ts";
import { messages } from "./messages.ts";
import { whatsappPlugin } from "./plugin.ts";
import { Store, serveStore } from "./store.ts";
import { WhatsappError } from "./trouble.ts";
import { shows } from "./words.ts";

type Root = Ctx<PiRoamPrincipal>;
const FILE = "/x/ram4.whatsapp/file";
/** The page is told at most this often. */
const BEAT_MS = 300;
const VAULT_TRIES = 7;

/** Goes up when there is something to read again; it says nothing of what. */
const Pulse = whatsappPlugin.local("pulse", { version: 1, params: {}, members: { beat: int(), up: method(obj({})) } });

export default defineFacet((host) => {
	serveStore(host);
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
		if (hub === undefined) throw new WhatsappError("network");
		return hub;
	};
	contribute(host, whatsappPlugin.id("hub"), (self) => {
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
			const desk = await asServer(async (at) =>
				until((await at.get(OneThing, { kind: DeskKind.name })).thing, (id) => id !== "", at),
			);
			const ours = new Hub({
				...{ cacheDir: runtime.value.cacheDir, changed },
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
		// A page of before, not loaded again: nothing it knows changed, and without this line it would wait for ever.
		accepts: { 1: {} },
		implement: ({ thing, workspace, caller, self }) => {
			const pulse = self.get(Pulse, {});
			const runtime = self.registry(ServerRuntime);
			const asProvider = thingAs(self, ModelProvider);
			const me = (): PersonId => personOf(caller);
			/** What goes wrong, told as a word. */
			const tried = <T>(fn: () => Promise<T>) =>
				fn().catch((error: unknown) => {
					if (!(error instanceof WhatsappError)) world().heard?.(error);
					return {
						kind: "trouble" as const,
						trouble: error instanceof WhatsappError ? error.trouble : ("network" as const),
					};
				});
			const DONE = { kind: "done" as const };
			return {
				mine: () =>
					self.derive([pulse.beat], ([beat]) => {
						const none = {
							...{
								line: { state: "off" as const, name: "", phone: "", unread: 0, filling: false },
								model: null,
							},
						};
						return {
							...{ ready: hub !== undefined, beat },
							...(caller.kind === "person" ? (hub?.status(caller.person) ?? none) : none),
						};
					}),
				waiting: () =>
					self.derive([pulse.beat], () => (caller.kind === "person" ? (hub?.waiting(caller.person) ?? 0) : 0)),
				rows: async (asked) => running().line(me()).copy.rows(asked),
				about: async ({ chat }) => {
					const row = running().line(me()).copy.row(chat);
					return row === undefined ? { kind: "gone" as const } : { kind: "chat" as const, row };
				},
				archive: ({ chat, on }) =>
					tried(async () => {
						await running().line(me()).archive(chat, on);
						return DONE;
					}),
				mute: ({ chat, until }) =>
					tried(async () => {
						await running().line(me()).mute(chat, until);
						return DONE;
					}),
				settle: ({ chat, done }) =>
					tried(async () => {
						running().line(me()).settle(chat, done);
						return DONE;
					}),
				list: async ({ view, words, limit }) => running().line(me()).copy.list(view, words, limit),
				chat: async ({ chat, limit, reach }) => {
					const { copy } = running().line(me());
					const about = copy.about(chat);
					if (about === undefined) return { kind: "gone" as const };
					const { name, archived, closed } = about;
					return {
						...{ kind: "chat" as const, name, group: isGroup(copy.is(chat)), phone: phoneOf(copy.is(chat)) },
						...{ archived, writes: !closed, ...copy.items(chat, limit, reach) },
					};
				},
				older: ({ chat }) =>
					tried(async () => {
						await running().line(me()).older(chat);
						return DONE;
					}),
				send: ({ chat, text, quote }) =>
					tried(async () => {
						const id = await running().line(me()).send(chat, text, quote);
						return { kind: "done" as const, id };
					}),
				seen: async ({ chat }) => {
					await running().line(me()).read(chat);
					return null;
				},
				file: ({ chat, message }, ctx) =>
					tried(async () => {
						await running().line(me()).file(chat, message);
						const path = `${FILE}/${workspace}/${thing}/${packed(chat)}/${packed(message)}`;
						return { kind: "url" as const, url: await signed(path, ctx) };
					}),
				ask: ({ chat, what, words, model }) =>
					tried(async () => {
						const ours = running();
						const asked = asking(ours.line(me()).copy, chat, what, words);
						const text = await ours.asked(me(), () =>
							runtime.value.host.root(
								(root) => answer(asked, model, workspace, asProvider, root),
								withAbortSignal(AbortSignal.timeout(ASK_MS), BACKGROUND_CONTEXT),
							),
						);
						return { kind: "answer" as const, text };
					}),
				choose: async ({ model }) => {
					await running().choose(me(), model);
					return null;
				},
				again: async () => {
					await running().retry(me());
					return null;
				},
				unlink: async () => {
					await running().unlink(me());
					return null;
				},
				link: () =>
					tried(async () => {
						await running().link(me());
						return DONE;
					}),
				code: ({ phone }) =>
					tried(async () => {
						await running().code(me(), phone);
						return DONE;
					}),
			};
		},
	});
	serveRoutes(host, running);
	// Only while the person has the Inbox sort.
	contribute(host, whatsappPlugin.id("incoming"), (self) => {
		self.contribute(IncomingSources, {
			id: "whatsapp",
			unread: async (person, since) => running().unreadSince(person, since),
			one: async (person, { conversation, message }) => running().unreadOne(person, conversation, message),
			// A number nobody saved says nothing of who it is.
			known: async () => false,
		});
	});
});

/** A name with any letter, as a piece of an address. */
const packed = (text: string) => Buffer.from(text).toString("base64url");
const unpacked = (text = "") => Buffer.from(text, "base64url").toString();
function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person")
		throw forbidden("whatsapp: a person's only", { message: messages.message("noSignIn") });
	return caller.person;
}
/** `path`, signed in as whoever asks, for an hour: a player asks for a file by parts. */
async function signed(path: string, ctx: Root): Promise<string> {
	const { principal } = ctx;
	if (principal?.kind !== "person" || principal.signIn === undefined)
		throw forbidden("whatsapp: a person's to read", { message: messages.message("noSignIn") });
	return (await (await ctx.get(SignIns, {})).urlToken({ signIn: principal.signIn, path, lasts: "hour" }, ctx)).url;
}

/** Pi's store and vault. A secret is the desk's, and goes with it. */
function keepOf(desk: ThingId, asServer: <T>(fn: (root: Root) => Promise<T>) => Promise<T>): Keep {
	/** Pi's vault may still be opening when this starts: asked again for a while. */
	const opened = async <T>(fn: (root: Root) => Promise<T>): Promise<T> => {
		for (let tries = 1; ; tries += 1) {
			try {
				return await asServer(fn);
			} catch (error) {
				// Not what the vault said: only that it couldn't.
				world().heard?.(error);
				if (tries === VAULT_TRIES) throw new WhatsappError("vault");
				await new Promise((resolve) => setTimeout(resolve, tries * 200));
			}
		}
	};
	return {
		lines: () => asServer(async (root) => (await root.get(Store, {})).all({}, root)),
		put: (row) => asServer(async (root) => void (await (await root.get(Store, {})).put(row, root))),
		choose: (owner, model) =>
			asServer(async (root) => void (await (await root.get(Store, {})).choose({ owner, model }, root))),
		drop: (owner) => asServer(async (root) => void (await (await root.get(Store, {})).drop({ owner }, root))),
		secret: (token) =>
			opened(async (root) =>
				withSecret(
					await root.get(Secrets, {}),
					{ thing: desk, token },
					(value) => Buffer.from(new TextDecoder().decode(value), "base64"),
					root,
				),
			),
		hide: (value) =>
			opened(async (root) =>
				(await root.get(Secrets, {})).put(
					{ thing: desk, value: new TextEncoder().encode(value.toString("base64")) },
					root,
				),
			),
		forget: (token) =>
			asServer(async (root) => void (await (await root.get(Secrets, {})).remove({ thing: desk, token }, root))),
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
			const readable = held.file !== undefined;
			held.release();
			return readable ? ctx.principal.person : undefined;
		} catch (error) {
			if (isChordError(error) && error.code === "forbidden") return undefined;
			throw error;
		}
	};
	const file = async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const person = await reader(request, ctx as Root);
		if (person === undefined) return { kind: "error", status: 403 };
		const [chat, message] = [unpacked(request.params.chat), unpacked(request.params.message)];
		if (checkValue(ChatId, chat) !== undefined) return { kind: "error", status: 404 };
		try {
			const kept = running().line(person).copy.file(chat, message);
			if (kept === undefined) return { kind: "error", status: 404 };
			// Only pictures, videos and sounds go by their own type: anything else is saved, never shown in Pi's place.
			return await fileResponse(
				kept.path,
				shows(kept.type)
					? { inline: true, ranges: true, mime: kept.type }
					: { download: kept.name, mime: "application/octet-stream" },
			);
		} catch (error) {
			if (error instanceof WhatsappError) return { kind: "error", status: 404 };
			throw error;
		}
	};
	contribute(host, whatsappPlugin.id("routes"), (self) => {
		self.contribute(Http, { routes: { [`GET ${FILE}/:workspace/:desk/:chat/:message`]: { handler: file } } });
	});
}

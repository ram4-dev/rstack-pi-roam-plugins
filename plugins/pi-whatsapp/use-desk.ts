import {
	BACKGROUND_CONTEXT,
	type Context,
	PI_WORKSPACE,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	type ThingViewProps,
	useHost,
	useMessages,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { DeskKind, type Kind } from "./contract.ts";
import { messages } from "./messages.ts";
import type { Trouble } from "./trouble.ts";

export type Held = ThingViewProps<typeof DeskKind, readonly ["mine"]>["held"];
export type Act = "done" | "undone" | "archive" | "unarchive" | "mute" | "unmute";
type Desk = Parameters<typeof useThing<typeof DeskKind, readonly []>>[2];

/** The desk as `workspace` sees it: what every link to the section names. */
export function useDesk(workspace: WorkspaceId): ThingId | undefined {
	const desks = useThings(workspace, { kind: DeskKind });
	return desks.kind === "ready" ? desks.rows.at(-1)?.thing : undefined;
}
const INFO = ["info"] as const;
const NOTHING = [] as const;
/** What links a phone, for who may: asked where the desk lives, as a workspace below gives nobody that much. */
export function useConnect(workspace: WorkspaceId) {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const id = useDesk(workspace);
	const desk = useThing(DeskKind, root ?? workspace, (root === undefined ? undefined : id) as Desk, NOTHING);
	return desk.kind === "ready" ? desk.held.can.connect : undefined;
}

/** What `read` answers for `key`, asked again when `beat` moves; meanwhile, what it was. */
export function useAnswer<T>(
	key: string,
	beat: number,
	read: ((ctx: Context) => Promise<T>) | undefined,
): { readonly value: T | undefined; readonly error: string | undefined } {
	const host = useHost();
	const latest = useRef(read);
	latest.current = read;
	const able = read !== undefined;
	const [answer, setAnswer] = useState<{ key: string; value?: T; error?: string }>({ key });
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new `key` or `beat` asks again.
	useEffect(() => {
		if (!able) return;
		let old = false;
		host
			.root((ctx) => latest.current!(ctx), BACKGROUND_CONTEXT)
			.then(
				(value) => {
					if (!old) setAnswer({ key, value: value as T });
				},
				(error: unknown) => {
					if (!old)
						setAnswer((before) => ({
							...before,
							key,
							error: error instanceof Error ? error.message : String(error),
						}));
				},
			);
		return () => {
			old = true;
		};
	}, [host, able, key, beat]);
	return answer.key === key ? { value: answer.value, error: answer.error } : { value: undefined, error: undefined };
}

/** What is done with a chat, wherever it is shown. It fails with words for the person. */
export function useActs(held: Held | undefined) {
	const host = useHost();
	const say = useTrouble();
	const read = held?.can.read;
	const act = async (chat: string, what: Act): Promise<void> => {
		if (read === undefined) return;
		const answer = await host.root(
			(ctx): Promise<{ kind: "done" } | { kind: "trouble"; trouble: Trouble }> =>
				what === "done" || what === "undone"
					? read.settle({ chat, done: what === "done" }, ctx)
					: what === "archive" || what === "unarchive"
						? read.archive({ chat, on: what === "archive" }, ctx)
						: read.mute({ chat, until: what === "mute" ? -1 : 0 }, ctx),
			BACKGROUND_CONTEXT,
		);
		if (answer.kind === "trouble") throw new Error(say(answer.trouble));
	};
	return { act };
}

/** Those that may be over by trying again, without linking the phone anew. */
export const RETRIED: ReadonlySet<Trouble> = new Set(["replaced", "outdated", "vault"]);
const WORDS = {
	network: "tNetwork",
	qrOver: "tQrOver",
	loggedOut: "tLoggedOut",
	replaced: "tReplaced",
	refused: "tRefused",
	outdated: "tOutdated",
	vault: "tVault",
	gone: "tGone",
	phone: "tPhone",
	codeRefused: "tCodeRefused",
	codeLate: "tCodeLate",
	cutOff: "tCutOff",
	codeOver: "tCodeOver",
	tooMany: "tTooMany",
	passkey: "tPasskey",
	pairing: "tPairing",
	unsure: "tUnsure",
	media: "tMedia",
	tooBig: "tTooBig",
	noModel: "tNoModel",
	provider: "tProvider",
	model: "tModel",
	busy: "tBusy",
	nothing: "tNothing",
} as const;
export function useTrouble(): (trouble: Trouble) => string {
	const { t } = useMessages(messages);
	return (trouble) => t(WORDS[trouble]);
}
const KIND_WORDS = {
	image: "kImage",
	video: "kVideo",
	audio: "kAudio",
	voice: "kVoice",
	sticker: "kSticker",
	document: "kDocument",
	location: "kLocation",
	contact: "kContact",
	poll: "kPoll",
	call: "kCall",
	waiting: "kWaiting",
	deleted: "kDeleted",
	other: "kOther",
} as const;
/** What a message that isn't only words is. */
export function useKind(): (kind: Exclude<Kind, "text">) => string {
	const { t } = useMessages(messages);
	return (kind) => t(KIND_WORDS[kind]);
}

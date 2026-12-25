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
import { type Account, DeskKind, type LetterLine } from "./contract.ts";
import { messages } from "./messages.ts";

export type Held = ThingViewProps<typeof DeskKind, readonly ["mine", "letters"]>["held"];
type Desk = Parameters<typeof useThing<typeof DeskKind, readonly []>>[2];

/** The desk as `workspace` sees it: what every link to the section names. */
export function useDesk(workspace: WorkspaceId): ThingId | undefined {
	const desks = useThings(workspace, { kind: DeskKind });
	return desks.kind === "ready" ? desks.rows.at(-1)?.thing : undefined;
}
const INFO = ["info"] as const;
const NOTHING = [] as const;
/** What adds accounts, for who may: asked where the desk lives, as a workspace below gives nobody that much. */
export function useConnect(workspace: WorkspaceId) {
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const id = useDesk(workspace);
	const desk = useThing(DeskKind, root ?? workspace, (root === undefined ? undefined : id) as Desk, NOTHING);
	return {
		connect: desk.kind === "ready" ? desk.held.can.connect : undefined,
		/** Pi's own workspace shows every account. */
		isRoot: root === workspace,
	};
}

/** Opened, or back on the network: looked at again now, however long the next try was away. */
export function useLookAgain(
	refresh: ((args: Record<string, never>, ctx: Context) => Promise<unknown>) | undefined,
): void {
	const host = useHost();
	useEffect(() => {
		if (refresh === undefined) return;
		const look = () => {
			if (document.visibilityState === "visible")
				host.root((ctx) => refresh({}, ctx), BACKGROUND_CONTEXT).catch(() => undefined);
		};
		look();
		window.addEventListener("online", look);
		document.addEventListener("visibilitychange", look);
		return () => {
			window.removeEventListener("online", look);
			document.removeEventListener("visibilitychange", look);
		};
	}, [host, refresh]);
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

/** It didn't go, or nobody knows: only the person can say what then. */
export const needsPerson = ({ state }: LetterLine): boolean => state === "failed" || state === "unknown";
/** The same, or it went out as somebody the person didn't mean to be. */
export const asksPerson = (line: LetterLine): boolean => needsPerson(line) || line.note === "swapped";
export const addressesOf = (account: Account): string[] => [account.address, ...account.others];

/** How the head of a quote is to say when: in the person's language, by their clock. */
export function useTongue(): { readonly lang: "es" | "en"; readonly zone: string } {
	const { t } = useMessages(messages);
	return { lang: t("lang") === "es" ? "es" : "en", zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

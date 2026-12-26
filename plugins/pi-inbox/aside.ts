// What agents ask and the person put aside («Listo»): it needs no attention, and stays in the list with nobody having
// answered it. Kept as their preference, so that it is so on all of their pages, and in the bar's number.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHost } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useRef } from "react";
import { Aside, MOST_ASIDE } from "./kept.ts";

/** The last ones written by this page, and the write that goes: each is of all of them, so one after another. */
let written: { readonly on: readonly string[]; readonly requests: readonly string[] } | undefined;
let turn: Promise<unknown> = Promise.resolve();

export function useAside(): {
	readonly aside: readonly string[];
	/** `open`: those there still are, if that is known: the others are let go. */
	readonly put: (request: string, on: boolean, open?: readonly string[]) => Promise<void>;
} {
	const host = useHost();
	const [{ requests }, set] = usePreference(Aside);
	const latest = useRef({ requests, set });
	latest.current = { requests, set };
	const put = (request: string, on: boolean, open?: readonly string[]): Promise<void> => {
		const mine = turn.then(async () => {
			const now = latest.current.requests;
			// What this page wrote last, until it is heard back.
			const before = written !== undefined && written.on === now ? written.requests : now;
			const next = [
				...before.filter((each) => each !== request && (open === undefined || open.includes(each))),
				...(on ? [request] : []),
			].slice(-MOST_ASIDE);
			await host.root((ctx) => latest.current.set({ requests: next }, ctx), BACKGROUND_CONTEXT);
			written = { on: now, requests: next };
		});
		turn = mine.catch(() => undefined);
		return mine;
	};
	return { aside: requests, put };
}

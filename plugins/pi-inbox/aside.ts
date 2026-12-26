// What the person put aside («Listo») of services that don't keep it themselves. Kept as their preference, so that it is
// so on all of their pages, and in the bar's number.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHost } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useCallback, useRef } from "react";
import { Aside, MOST_ASIDE, type Put } from "./kept.ts";

/** The last ones written by this page, and the write that goes: each is of all of them, so one after another. */
let written: { readonly on: readonly Put[]; readonly rows: readonly Put[] } | undefined;
let turn: Promise<unknown> = Promise.resolve();

export function useAside(): {
	readonly aside: readonly Put[];
	readonly put: (some: readonly Put[], on: boolean) => Promise<void>;
} {
	const host = useHost();
	const [{ rows }, set] = usePreference(Aside);
	const latest = useRef({ rows, set, host });
	latest.current = { rows, set, host };
	const put = useCallback((some: readonly Put[], on: boolean): Promise<void> => {
		const keys = new Set(some.map(({ key }) => key));
		const mine = turn.then(async () => {
			const { rows: now, set, host } = latest.current;
			// What this page wrote last, until it is heard back.
			const before = written !== undefined && written.on === now ? written.rows : now;
			const next = [...before.filter(({ key }) => !keys.has(key)), ...(on ? some : [])].slice(-MOST_ASIDE);
			await host.root((ctx) => set({ rows: next }, ctx), BACKGROUND_CONTEXT);
			written = { on: now, rows: next };
		});
		turn = mine.catch(() => undefined);
		return mine;
	}, []);
	return { aside: rows, put };
}

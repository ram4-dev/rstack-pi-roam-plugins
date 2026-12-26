// Sorting as the page has it: how it stands, what it says of each conversation, and what the person says of it.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { Sorting, type SortingState } from "./contract.ts";
import { type Verdicts, verdictsOf } from "./sorted.ts";

const STATE = ["sorting"] as const;
const LOOK_MS = 20_000;
const NONE: Verdicts = new Map();

export type Sorts = {
	/** `undefined`: not known yet, or not theirs to have. */
	readonly state: SortingState | undefined;
	/** `undefined`: it is off, and nothing changes. */
	readonly verdicts: Verdicts | undefined;
	readonly remote: ReturnType<typeof useRemote>;
	/** Something was read or put aside here: what was said may no longer hold. */
	readonly again: () => void;
	readonly correct: (of: { source: string; conversation: string; important: boolean }) => Promise<void>;
};
function useRemote() {
	const hold = useHeld(Sorting, {}, STATE);
	return hold.kind === "ready" ? hold.held : undefined;
}
export function useSorting(): Sorts {
	const host = useHost();
	const held = useRemote();
	const state = held?.data.sorting;
	const on = state?.on === true;
	const beat = state?.beat;
	const [verdicts, setVerdicts] = useState(NONE);
	const [round, setRound] = useState(0);
	useEffect(() => {
		if (!on) return;
		// Read in the phone, say: nobody tells it here.
		const timer = setInterval(() => setRound((before) => before + 1), LOOK_MS);
		return () => clearInterval(timer);
	}, [on]);
	const plain = held?.plain;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `beat`, `round`: there is something to ask again.
	useEffect(() => {
		if (!on || plain === undefined) return setVerdicts(NONE);
		let old = false;
		host
			.root((ctx) => plain.verdicts({}, ctx), BACKGROUND_CONTEXT)
			.then(
				(all) => {
					if (!old) setVerdicts(verdictsOf(all));
				},
				// What was known stays: the next change asks again.
				() => undefined,
			);
		return () => {
			old = true;
		};
	}, [host, plain, on, beat, round]);
	return useMemo(
		() => ({
			again: () => setRound((before) => before + 1),
			...{ state, remote: held, verdicts: on ? verdicts : undefined },
			correct: async (of) => {
				if (plain !== undefined) await host.root((ctx) => plain.correct(of, ctx), BACKGROUND_CONTEXT);
			},
		}),
		[state, held, on, verdicts, plain, host],
	);
}

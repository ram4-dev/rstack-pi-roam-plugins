// Sorting as the page has it: how it stands, what it says of each conversation, and what the person says of it.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { Sorting, type SortingState } from "./contract.ts";
import { type Verdicts, verdictsOf } from "./sorted.ts";

const STATE = ["sorting"] as const;
const NONE: Verdicts = new Map();

export type Sorts = {
	/** `undefined`: not known yet, or not theirs to have. */
	readonly state: SortingState | undefined;
	/** `undefined`: it is off, and nothing changes. */
	readonly verdicts: Verdicts | undefined;
	readonly remote: ReturnType<typeof useRemote>;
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
	const plain = held?.plain;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `beat`: there is something to ask again.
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
	}, [host, plain, on, beat]);
	return useMemo(
		() => ({
			...{ state, remote: held, verdicts: on ? verdicts : undefined },
			correct: async (of) => {
				if (plain !== undefined) await host.root((ctx) => plain.correct(of, ctx), BACKGROUND_CONTEXT);
			},
		}),
		[state, held, on, verdicts, plain, host],
	);
}

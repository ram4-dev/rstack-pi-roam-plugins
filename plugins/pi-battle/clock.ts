import { type Access, useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { ArenaKind } from "./contract.ts";

export type Play = Access<typeof ArenaKind.contract, "play">;

/** How far the server's clock is from this one's: a countdown is the server's. */
export function useAhead(play: Play): number {
	const action = useAction(play);
	const [ahead, setAhead] = useState(0);
	const ask = useEffectEvent(async () => {
		const from = Date.now();
		const result = await action.run((ctx) => play.clock({}, ctx));
		if (result.kind === "done") setAhead(result.value - (from + Date.now()) / 2);
	});
	useEffect(() => void ask(), []);
	return ahead;
}
/** The server's time, four times a second while `on`. */
export function useNow(ahead: number, on: boolean): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!on) return;
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), 250);
		return () => clearInterval(timer);
	}, [on]);
	return now + ahead;
}
export const secondsTo = (at: number, now: number): number => Math.max(0, Math.round((at - now) / 1000));

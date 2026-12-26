// Whether another list shows the chats in place of the bar's entry (`instead`, source.web.ts): counted by who is drawn.
import { useLayoutEffect, useSyncExternalStore } from "react";

let shown = 0;
const heard = new Set<() => void>();
const change = (by: number) => {
	shown += by;
	for (const each of heard) each();
};
export function useInstead(instead: boolean): void {
	// Before anything is painted: the entry must not show for a moment.
	useLayoutEffect(() => {
		if (!instead) return;
		change(1);
		return () => change(-1);
	}, [instead]);
}
const follow = (tell: () => void) => {
	heard.add(tell);
	return () => void heard.delete(tell);
};
export const useElsewhere = (): boolean => useSyncExternalStore(follow, () => shown > 0);

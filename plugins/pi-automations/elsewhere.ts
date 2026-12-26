// Whether the Inbox says what asks for a look, in place of the sign in the bar (`instead`, source.web.ts).
import { useEffect, useSyncExternalStore } from "react";

let shown = 0;
const heard = new Set<() => void>();
const change = (by: number) => {
	shown += by;
	for (const each of heard) each();
};
export function useInstead(instead: boolean): void {
	useEffect(() => {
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

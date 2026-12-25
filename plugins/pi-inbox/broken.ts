// Whether what agents ask failed to be drawn here, on this page: then Pi's own button for them is back in the bar.
import { useSyncExternalStore } from "react";

let broken = false;
const heard = new Set<() => void>();
export function requestsBroke(): void {
	broken = true;
	for (const each of heard) each();
}
const follow = (tell: () => void) => {
	heard.add(tell);
	return () => void heard.delete(tell);
};
export const useRequestsBroke = (): boolean => useSyncExternalStore(follow, () => broken);

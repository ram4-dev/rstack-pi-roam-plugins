// Whether someone can see the section: only then are the machines measured. A page behind another tab, a phone's closed
// drawer, a collapsed sidebar and a section scrolled away don't count.
import { type RefObject, useEffect, useState, useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
};
export const usePageVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState === "visible");

export function useOnScreen(ref: RefObject<Element | null>): boolean {
	const [shown, setShown] = useState(false);
	useEffect(() => {
		if (ref.current === null) return;
		const observer = new IntersectionObserver((entries) => setShown(entries.at(-1)?.isIntersecting === true));
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [ref]);
	return shown;
}

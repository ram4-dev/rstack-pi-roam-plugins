import { useEffect } from "react";

const MARK = "data-ram4-near-composer";

/**
 * Marks the session whose composer the pointer is on, for what waits for it elsewhere in that session (Share). Said
 * here and not by the sheet: a `:has()` that asks a whole session about `:hover` makes the browser work out the style
 * of everything in it again at every row and every key.
 */
export function NearComposer() {
	useEffect(() => {
		let marked: Element | null = null;
		const mark = (session: Element | null) => {
			if (session === marked) return;
			marked?.removeAttribute(MARK);
			session?.setAttribute(MARK, "");
			marked = session;
		};
		const over = ({ target }: PointerEvent) =>
			mark(
				(target instanceof Element && target.closest("[data-composer]")?.closest("[data-coding-session]")) || null,
			);
		const left = () => mark(null);
		document.addEventListener("pointerover", over, { passive: true });
		document.documentElement.addEventListener("pointerleave", left);
		return () => {
			document.removeEventListener("pointerover", over);
			document.documentElement.removeEventListener("pointerleave", left);
			mark(null);
		};
	}, []);
	return null;
}

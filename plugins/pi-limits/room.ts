// How wide the limits may be in the title bar. In Coding a session's tabs share that row and go down to one of their own
// when they have less than Pi's least for them, so the bar leaves them that and more; elsewhere it takes a share.
import { useLayoutEffect, useState } from "react";

const MOST_PX = 620;
const SHARE = 0.4;
/** On a phone, one provider: what is left beside ☰, the title and the account. */
const PHONE_PX = 125;
/** Pi keeps a session's tabs in the row while they have 200 px: this leaves them their gaps too. */
const TABS_PX = 232;
/** The page's title, while the bar has one. */
const TITLE_PX = 160;
/** One provider with its fuller window, and the count of the rest. */
const LEAST_PX = 150;

/** The tabs that share the title bar's row, the last ones: those the bar is over. */
function lastTabs(): HTMLElement | undefined {
	const bands = document.querySelectorAll<HTMLElement>("[data-title-row] [data-pane-tabs][data-top-band]");
	const right = (each: HTMLElement) => each.parentElement?.getBoundingClientRect().right ?? 0;
	return [...bands].sort((a, b) => right(b) - right(a))[0];
}

function measured(tabs: HTMLElement | undefined): number {
	const share = Math.min(MOST_PX, window.innerWidth * SHARE);
	const group = tabs?.parentElement;
	const end = document.querySelector("[data-title-bar] [data-title-bar-slot='end']");
	if (group == null || end === null) return share;
	const title = (document.querySelector<HTMLElement>("[data-title-bar-title]")?.offsetWidth ?? 0) > 1 ? TITLE_PX : 0;
	const free = end.getBoundingClientRect().left - group.getBoundingClientRect().left - TABS_PX - title;
	return Math.max(LEAST_PX, Math.min(share, free));
}

export function useRoom(narrow: boolean): number {
	const [room, setRoom] = useState(() => Math.min(MOST_PX, window.innerWidth * SHARE));
	useLayoutEffect(() => {
		if (narrow) return;
		let frame = 0;
		let tabs: HTMLElement | undefined;
		// A split, a pane closed or another session: the tabs seen last change size or go, and are looked for again.
		const sizes = new ResizeObserver(() => soon());
		const page = new MutationObserver(() => soon());
		const measure = () => {
			frame = 0;
			const found = lastTabs();
			if (found !== tabs || found === undefined) {
				tabs = found;
				sizes.disconnect();
				page.disconnect();
				if (found?.parentElement) sizes.observe(found.parentElement);
				// Without tabs there is nothing to watch but the page itself, until some come.
				else page.observe(document.body, { childList: true, subtree: true });
				const end = document.querySelector("[data-title-bar] [data-title-bar-slot='end']");
				if (end !== null) sizes.observe(end);
			}
			setRoom(Math.round(measured(found)));
		};
		const soon = () => {
			if (frame === 0) frame = requestAnimationFrame(measure);
		};
		measure();
		window.addEventListener("resize", soon);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("resize", soon);
			sizes.disconnect();
			page.disconnect();
		};
	}, [narrow]);
	return narrow ? PHONE_PX : room;
}

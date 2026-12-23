import { useEffect } from "react";

/** How old a message may be to still count as arriving: its way here, and clocks a little apart. */
const FRESH_MS = 10_000;

const ROW = "[data-transcript-scroller] [data-row-key]";

/**
 * Marks each message that comes into a transcript just sent (`data-ram4-arrived`), by its own time: a row a scroll draws
 * again is older. The reader's own shows first in a row of its way there, without a time, which lands in place of the
 * sent one that follows.
 */
export function Arrivals() {
	useEffect(() => {
		// One landing each: a row may be drawn again while its message is still fresh.
		const seen = new Set<string>();
		let onTheirWay = 0;
		const arrive = (row: HTMLElement) => {
			const key = row.dataset.rowKey;
			const bubble = row.querySelector('[class*="message-module_bubble__"]');
			if (key === undefined || bubble === null || seen.has(key)) return;
			if (row.querySelector("[data-transcript-handed-row]") !== null) onTheirWay++;
			else {
				const sent = bubble.querySelector("time")?.dateTime;
				if (sent === undefined || Math.abs(Date.now() - Date.parse(sent)) > FRESH_MS) return;
				if (onTheirWay > 0 && row.querySelector("[data-transcript-user=own]") !== null) {
					onTheirWay--;
					seen.add(key);
					return;
				}
			}
			seen.add(key);
			row.dataset.ram4Arrived = "";
		};
		const changes = new MutationObserver((records) => {
			for (const { addedNodes } of records)
				for (const node of addedNodes) {
					if (!(node instanceof HTMLElement)) continue;
					if (node.matches(ROW)) arrive(node);
					// A whole transcript: an answer being written adds only small pieces, without rows.
					else if (node.childElementCount > 0) node.querySelectorAll<HTMLElement>(ROW).forEach(arrive);
				}
		});
		changes.observe(document.body, { childList: true, subtree: true });
		return () => changes.disconnect();
	}, []);
	return null;
}

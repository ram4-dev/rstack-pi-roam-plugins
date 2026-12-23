import { useTitleRow, widestFree } from "@earendil-works/pi-roam/v1/web/chrome";
import { useLayoutEffect, useState } from "react";

const NO_ROOM = { start: 0, end: 0 };

/**
 * The room to leave at the header's ends, in pixels: it stands in the window's title row, where the page has items of
 * its own (the account, a collapsed sidebar's button). None where the page draws no such row.
 */
export function useRowRoom(): readonly [(element: HTMLElement | null) => void, typeof NO_ROOM] {
	const row = useTitleRow();
	const [bar, setBar] = useState<HTMLElement | null>(null);
	const [room, setRoom] = useState(NO_ROOM);
	useLayoutEffect(() => {
		if (row === null || bar === null) return setRoom(NO_ROOM);
		const measure = () => {
			const box = bar.getBoundingClientRect();
			const free = widestFree(row.free(), box.left, box.right);
			const next = free === undefined ? NO_ROOM : { start: free.left - box.left, end: box.right - free.right };
			setRoom((before) => (before.start === next.start && before.end === next.end ? before : next));
		};
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(bar);
		const stop = row.watch(measure);
		return () => {
			sized.disconnect();
			stop();
		};
	}, [row, bar]);
	return [setBar, room];
}

import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { hills } from "./ascii.ts";
import styles from "./start-scene.module.css";

/** A character of the scene, as `start-scene.module.css` sets them. */
const CHARACTER = { width: 7.2, height: 14 };
/** Its lines: as many as fit under the field, up to these; with fewer than the least the mini has no ground to walk. */
const ROWS = { least: 6, most: 13 };
/** What stays clear between the field's block and the hills. */
const CLEAR = 24;
const FRAME_MS = 125;
const LOOK_MS = 250;

const START = "[data-coding-start]";
const BLOCK = "[data-coding-start-composer]";

/**
 * The start's foot, until the first message is sent and the start gives way to the session: hills of characters, and
 * the mini on its walk. It goes on while the person writes, behind and under everything else.
 */
export function StartScene() {
	const [start, setStart] = useState<HTMLElement | null>(null);
	useEffect(() => {
		// The start has no place for a plugin's part, nor says when it shows.
		const look = () => setStart(document.querySelector<HTMLElement>(START));
		look();
		const timer = setInterval(look, LOOK_MS);
		return () => clearInterval(timer);
	}, []);
	return start === null ? null : createPortal(<Scene start={start} />, start);
}

/** The characters that fit across the start, and the lines under its block. */
function room(start: HTMLElement) {
	const foot = start.getBoundingClientRect();
	const block = start.querySelector(BLOCK)?.getBoundingClientRect();
	const free = foot.bottom - (block?.bottom ?? foot.top) - CLEAR;
	return {
		columns: Math.ceil(foot.width / CHARACTER.width),
		rows: Math.min(ROWS.most, Math.floor(free / CHARACTER.height)),
	};
}

function Scene({ start }: { readonly start: HTMLElement }) {
	const ground = useRef<HTMLPreElement>(null);
	const [{ columns, rows }, setRoom] = useState(() => room(start));
	const shown = rows >= ROWS.least;

	useEffect(() => {
		const sized = new ResizeObserver(() => setRoom(room(start)));
		sized.observe(start);
		const block = start.querySelector(BLOCK);
		if (block !== null) sized.observe(block);
		return () => sized.disconnect();
	}, [start]);

	useEffect(() => {
		if (!shown) return;
		const draw = () => {
			if (ground.current !== null && document.visibilityState === "visible")
				ground.current.textContent = hills(columns, rows, performance.now() / 1_000);
		};
		draw();
		// Who asked for less motion has the same hills, still.
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const timer = setInterval(draw, FRAME_MS);
		return () => clearInterval(timer);
	}, [columns, rows, shown]);

	if (!shown) return null;
	return (
		<div aria-hidden className={styles.scene} data-ram4-scene="">
			<pre className={styles.ground} ref={ground} />
			<span className={styles.mini} />
		</div>
	);
}

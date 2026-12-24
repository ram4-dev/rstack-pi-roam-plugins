import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { hills } from "./ascii.ts";
import styles from "./idle.module.css";

/** How long the start is left alone before its scene comes out. */
const ALONE_MS = 20_000;
/** A character of the scene, as `idle.module.css` sets them, and how many lines it has. */
const CHARACTER = { width: 7.2, rows: 13 };
const FRAME_MS = 125;
/** The least of the start's height for the scene to stay clear of the field and what is under it. */
const ROOM = 700;

const START = "[data-coding-start]";
/** The start with nothing written and room under it; none for who asked for less motion. */
const startAlone = () => {
	const start = document.querySelector<HTMLElement>(START);
	if (start === null || start.clientHeight < ROOM || document.visibilityState !== "visible") return null;
	if (start.querySelector("[data-composer-field][data-empty]") === null) return null;
	return matchMedia("(prefers-reduced-motion: reduce)").matches ? null : start;
};

/**
 * The start is quiet: a logo, a question and a field. Left alone a while, hills of characters come up at its foot and
 * the mini goes for its walk; whatever the person does next, they are gone at once.
 */
export function Idle() {
	const [start, setStart] = useState<HTMLElement | null>(null);
	useEffect(() => {
		let touched = performance.now();
		const wake = () => {
			touched = performance.now();
			setStart(null);
		};
		const look = setInterval(() => {
			if (performance.now() - touched > ALONE_MS) setStart(startAlone());
		}, 1_000);
		const acts = ["pointermove", "pointerdown", "keydown", "wheel", "visibilitychange"] as const;
		for (const act of acts) document.addEventListener(act, wake, { passive: true });
		return () => {
			clearInterval(look);
			for (const act of acts) document.removeEventListener(act, wake);
		};
	}, []);
	return start === null ? null : createPortal(<Scene width={start.clientWidth} />, start);
}

function Scene({ width }: { readonly width: number }) {
	const ground = useRef<HTMLPreElement>(null);
	useEffect(() => {
		const columns = Math.ceil(width / CHARACTER.width);
		const began = performance.now();
		const draw = () => {
			if (ground.current !== null)
				ground.current.textContent = hills(columns, CHARACTER.rows, (performance.now() - began) / 1_000);
		};
		draw();
		const timer = setInterval(draw, FRAME_MS);
		return () => clearInterval(timer);
	}, [width]);
	return (
		<div aria-hidden className={styles.scene} data-ram4-scene="">
			<pre className={styles.ground} ref={ground} />
			<span className={styles.mini} />
		</div>
	);
}

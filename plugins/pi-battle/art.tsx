import { type CSSProperties, useContext, useEffect, useRef, useState } from "react";
import styles from "./battle.module.css";
import { Pictures } from "./pictures.ts";
import { DRAWINGS } from "./pixels.ts";

/** A creature: ours, drawn here; or one of PokéAPI's, from Pi's own server. Decorative: its name is always beside it. */
export function Art({ art, back = false, still = false }: { art: string; back?: boolean; still?: boolean }) {
	if (art.startsWith("own:")) return <Drawn name={art.slice(4)} turned={back} />;
	return <Picture art={art} back={back} key={`${art}${back}`} still={still} />;
}

function Picture({ art, back, still }: { art: string; back: boolean; still: boolean }) {
	const get = useContext(Pictures);
	const [url, setUrl] = useState<string | undefined>("");
	const side = back ? "back" : "front";
	useEffect(() => {
		let gone = false;
		// The moving ones only where movement is welcome.
		const calm = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
		void get(Number(art), calm ? `${side}-still` : side).then((found) => {
			if (!gone) setUrl(found);
		});
		return () => {
			gone = true;
		};
	}, [get, art, side, still]);
	if (url === undefined) return <span className={styles.noArt} />;
	if (url === "") return null;
	return (
		<img
			alt=""
			className={styles.art}
			data-battle-art={art}
			draggable={false}
			onError={() => setUrl(undefined)}
			// Each comes in its own size, and so they stand next to each other as they are.
			onLoad={({ currentTarget: image }) => image.style.setProperty("--w", `${image.naturalWidth}`)}
			src={url}
		/>
	);
}

function Drawn({ name, turned }: { name: string; turned: boolean }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const { rows, colors } = DRAWINGS[name] ?? DRAWINGS.sheep!;
	const [width, height] = [rows[0]!.length, rows.length];
	useEffect(() => {
		const paint = canvas.current?.getContext("2d");
		if (paint == null) return;
		paint.clearRect(0, 0, width, height);
		for (const [y, row] of rows.entries())
			for (const [x, letter] of [...row].entries()) {
				const color = colors[letter];
				if (color === undefined) continue;
				paint.fillStyle = color;
				paint.fillRect(x, y, 1, 1);
			}
	}, [rows, colors, width, height]);
	return (
		<canvas
			className={styles.art}
			data-battle-art={name}
			data-turned={turned ? "" : undefined}
			height={height}
			ref={canvas}
			style={{ "--w": width * 3, "--h": height * 3 } as CSSProperties}
			width={width}
		/>
	);
}

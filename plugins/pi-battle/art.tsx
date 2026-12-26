import { type CSSProperties, useEffect, useRef, useState } from "react";
import styles from "./battle.module.css";
import { DRAWINGS } from "./pixels.ts";
import { battlePlugin } from "./plugin.ts";

const PICTURES = battlePlugin.route("picture");

/** A creature: ours, drawn here; or one of PokéAPI's, from Pi's own server. Decorative: its name is always beside it. */
export function Art({ art, back = false, still = false }: { art: string; back?: boolean; still?: boolean }) {
	if (art.startsWith("own:")) return <Drawn name={art.slice(4)} turned={back} />;
	return <Picture art={art} back={back} key={`${art}${back}`} still={still} />;
}

function Picture({ art, back, still }: { art: string; back: boolean; still: boolean }) {
	const [failed, setFailed] = useState(false);
	const side = back ? "back" : "front";
	const url = (kind: string) => `${PICTURES}/${art}/${kind}`;
	if (failed) return <span className={styles.noArt} />;
	return (
		<picture>
			{/* The moving ones only where movement is welcome. */}
			{still ? null : <source media="(prefers-reduced-motion: no-preference)" srcSet={url(side)} />}
			<img
				alt=""
				className={styles.art}
				data-battle-art={art}
				draggable={false}
				onError={() => setFailed(true)}
				// Each comes in its own size, and so they stand next to each other as they are.
				onLoad={({ currentTarget: image }) => {
					image.style.setProperty("--w", `${image.naturalWidth}`);
					image.style.setProperty("--h", `${image.naturalHeight}`);
				}}
				src={url(`${side}-still`)}
			/>
		</picture>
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

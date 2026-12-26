import { useContext, useEffect, useState } from "react";
import styles from "./battle.module.css";
import { Pictures } from "./pictures.ts";

type Props = { readonly art: string; readonly back?: boolean };
/** One of PokéAPI's, from Pi's own server. Decorative: its name is always beside it. */
export const Art = ({ art, back = false }: Props) => <Picture art={art} back={back} key={`${art}${back}`} />;

function Picture({ art, back }: Required<Props>) {
	const get = useContext(Pictures);
	const [url, setUrl] = useState<string | undefined>("");
	const side = back ? "back" : "front";
	useEffect(() => {
		let gone = false;
		// The moving ones only where movement is welcome.
		const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		void get(Number(art), calm ? `${side}-still` : side).then((found) => {
			if (!gone) setUrl(found);
		});
		return () => {
			gone = true;
		};
	}, [get, art, side]);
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

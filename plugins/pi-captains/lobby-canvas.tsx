// The Lobby's field: a drawing, and the names over the collies. It is for the eyes alone: all it says, the list of
// collies and the card say in words, with links and buttons.

import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import collies from "./lobby/collies.webp?url";
import things from "./lobby/cosas.webp?url";
import sheep from "./lobby/ovejas.webp?url";
import styles from "./lobby.module.css";
import type { Sheets } from "./lobby-draw.ts";
import type { LobbyFlock } from "./lobby-feeds.tsx";
import { Stage } from "./lobby-stage.ts";
import type { FieldFlock } from "./lobby-world.ts";
import { messages } from "./messages.ts";

type Props = {
	readonly flocks: readonly LobbyFlock[];
	/** The same, as the field takes them. */
	readonly told: readonly FieldFlock[];
	readonly paused: boolean;
	readonly still: boolean;
	readonly chosen: string | undefined;
	/** How much of the field's foot the page covers, and with a card. */
	readonly foot: number;
	readonly covered: number;
	readonly onChoose: (id: string | undefined) => void;
	/** Which side of the field the chosen one is on. */
	readonly onSide: (side: "left" | "right") => void;
};

export function LobbyField({ flocks, told, paused, still, chosen, foot, covered, onChoose, onSide }: Props) {
	const { t } = useMessages(messages);
	const sheets = useSheets();
	const night = useNight();
	const field = useRef<HTMLDivElement>(null);
	const ground = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const names = useRef<HTMLDivElement>(null);
	const [stage, setStage] = useState<Stage>();
	/** How many fields there were: in each, where they stand is another place. */
	const [fields, setFields] = useState(0);
	useEffect(() => {
		if (typeof sheets === "string") return;
		const made = new Stage(
			{ field: field.current!, ground: ground.current!, canvas: canvas.current!, names: names.current! },
			sheets,
			() => setFields((before) => before + 1),
		);
		setStage(made);
		return () => made.stop();
	}, [sheets]);
	useEffect(() => stage?.show({ still, paused, night, chosen, foot }), [stage, still, paused, night, chosen, foot]);
	useEffect(() => stage?.tell(told), [stage, told]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `fields`: in a new one the chosen is brought in view again.
	useEffect(() => {
		const side = chosen === undefined ? undefined : stage?.reveal(chosen, covered);
		if (side !== undefined) onSide(side);
	}, [stage, fields, chosen, covered, onSide]);
	const count = told.reduce((sum, { sheep }) => sum + sheep.length, 0);
	return (
		// Under a card the field goes on, so who stands at its foot can be brought out from there.
		<div className={styles.field} data-lobby-field="" ref={field} style={{ paddingBlockEnd: covered - foot }}>
			<div className={styles.ground} ref={ground}>
				<canvas
					aria-label={t("lobbyField", told.length, count)}
					className={styles.canvas}
					onClick={(event) => onChoose(stage?.at(event.clientX, event.clientY)?.id)}
					onPointerMove={(event) => {
						const id = stage?.at(event.clientX, event.clientY)?.id;
						const all = flocks.flatMap((flock) => [flock, ...flock.sheep]);
						const element = event.currentTarget;
						element.style.cursor = id === undefined ? "" : "pointer";
						element.title = all.find((each) => each.id === id)?.name ?? "";
					}}
					ref={canvas}
					role="img"
				/>
				<div aria-hidden="true" className={styles.names} ref={names}>
					{flocks.map((flock) => (
						<span
							className={styles.name}
							data-chosen={flock.id === chosen ? "" : undefined}
							data-lobby-name={flock.id}
							data-waits={flock.asks ? "" : undefined}
							key={flock.id}
						>
							{flock.status === "failed" ? <b data-lobby-failed="">✕</b> : null}
							<span>{flock.name}</span>
							{flock.status === "unread" ? <i className={styles.dot} data-lobby-unread="" /> : null}
						</span>
					))}
				</div>
			</div>
			{sheets === "broke" ? (
				<div className={styles.notice}>
					<ErrorLine text={t("lobbyBroke")} />
				</div>
			) : null}
		</div>
	);
}

const picture = async (address: string): Promise<HTMLImageElement> => {
	const image = new Image();
	image.src = address;
	await image.decode();
	return image;
};

/** The three sheets, asked for as the page opens and not before. */
function useSheets(): Sheets | "loading" | "broke" {
	const [sheets, setSheets] = useState<Sheets | "loading" | "broke">("loading");
	useEffect(() => {
		let over = false;
		Promise.all([picture(collies), picture(sheep), picture(things)]).then(
			([collies, sheep, things]) => {
				if (!over) setSheets({ collies, sheep, things });
			},
			() => {
				if (!over) setSheets("broke");
			},
		);
		return () => {
			over = true;
		};
	}, []);
	return sheets;
}

const DARK = "(prefers-color-scheme: dark)";
/** Whether Pi is in its dark theme: the one chosen, or the device's. */
const isNight = () => {
	const chosen = document.documentElement.dataset.colorScheme;
	return chosen === "dark" || (chosen !== "light" && matchMedia(DARK).matches);
};
function watchNight(changed: () => void): () => void {
	const device = matchMedia(DARK);
	const theme = new MutationObserver(changed);
	theme.observe(document.documentElement, { attributeFilter: ["data-color-scheme"] });
	device.addEventListener("change", changed);
	return () => {
		theme.disconnect();
		device.removeEventListener("change", changed);
	};
}
const useNight = (): boolean => useSyncExternalStore(watchNight, isNight);

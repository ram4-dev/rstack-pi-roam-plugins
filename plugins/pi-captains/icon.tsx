import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type CSSProperties, createElement } from "react";
import styles from "./avatar.module.css";
import { CLASSIC, type Collie, collieIn, collieOf, EMOJI } from "./avatar.ts";
import type { Icon } from "./contract.ts";
import { useLogbook } from "./use-logbook.ts";

/** A collie over its colour. */
export function CollieFace({ collie, ground }: Collie) {
	return (
		<span
			aria-hidden="true"
			className={`${styles.face} ${styles.collie}`}
			data-captain-icon=""
			data-collie={collie}
			style={{ "--ground": `#${ground}` } as CSSProperties}
		/>
	);
}

/** The kind's own sign. */
export function CaptainIcon() {
	return <CollieFace {...CLASSIC} />;
}

/** An icon of the library, from its drawing. */
function Drawn({ nodes }: { readonly nodes: Icon["nodes"] }) {
	return (
		<svg
			aria-hidden="true"
			data-captain-icon=""
			fill="none"
			focusable="false"
			height="20"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.8"
			viewBox="0 0 24 24"
			width="20"
		>
			{/* A drawing never changes: its places are its keys. */}
			{nodes.map(({ tag, attrs }, at) => createElement(tag, { ...attrs, key: at }))}
		</svg>
	);
}

/** Any icon a collie may have: a face, an emoji or a drawing of the library. */
export function Face({ icon }: { readonly icon: Icon }) {
	const collie = collieIn(icon.name);
	if (collie !== undefined) return <CollieFace {...collie} />;
	if (!icon.name.startsWith(EMOJI)) return <Drawn nodes={icon.nodes} />;
	return (
		<span aria-hidden="true" className={`${styles.face} ${styles.emoji}`} data-captain-icon="">
			<span>{icon.name.slice(EMOJI.length)}</span>
		</span>
	);
}

const ICON = ["icon"] as const;

/** The icon of the collie at `workspace`, the one its place gives it while it has none of its own. */
export function CaptainOwnIcon({ workspace }: { readonly workspace: WorkspaceId }) {
	const logbook = useLogbook(workspace, ICON);
	// Its room, until it is known: no other face shows for a moment.
	if (logbook.kind === "loading") return <span className={styles.face} data-captain-icon="" />;
	const icon = logbook.kind === "ready" ? logbook.held.data.icon : null;
	return icon === null ? <CollieFace {...collieOf(workspace)} /> : <Face icon={icon} />;
}

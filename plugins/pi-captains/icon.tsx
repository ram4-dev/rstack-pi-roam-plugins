import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { createElement } from "react";
import type { Icon } from "./contract.ts";
import { useLogbook } from "./use-logbook.ts";

/** A ship's wheel, drawn as the page's icons are. */
export function CaptainIcon() {
	return (
		<svg
			aria-hidden="true"
			data-captain-icon=""
			fill="none"
			focusable="false"
			height="20"
			stroke="currentColor"
			strokeLinecap="round"
			strokeWidth="1.6"
			viewBox="0 0 24 24"
			width="20"
		>
			<circle cx="12" cy="12" r="6.5" />
			<circle cx="12" cy="12" r="1.8" />
			<path d="M12 2.5v7.7M12 13.8v7.7M2.5 12h7.7M13.8 12h7.7M5.3 5.3l5.4 5.4M13.3 13.3l5.4 5.4M18.7 5.3l-5.4 5.4M10.7 13.3l-5.4 5.4" />
		</svg>
	);
}

/** An icon of the library, from its drawing. */
export function Drawn({ nodes }: { readonly nodes: Icon["nodes"] }) {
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

const ICON = ["icon"] as const;

/** Captain `workspace`'s own icon, the ship's wheel while it has none. */
export function CaptainOwnIcon({ workspace }: { readonly workspace: WorkspaceId }) {
	const logbook = useLogbook(workspace, ICON);
	const icon = logbook.kind === "ready" ? logbook.held.data.icon : null;
	return icon === null ? <CaptainIcon /> : <Drawn nodes={icon.nodes} />;
}

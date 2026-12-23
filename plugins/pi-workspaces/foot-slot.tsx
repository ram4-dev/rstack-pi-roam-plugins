// Where the spaces show: right below the foot Pi draws, at the sidebar's very end. Pi lets a plugin replace its foot
// whole, not add to it, and a copy of it would lose whatever a Pi of another version, or a changed one, has there. So
// this is a part of the rail, which stays mounted for the app's life, drawn into an element of its own after that
// foot. A foot it doesn't find (another plugin's): at the end of what holds the rail.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import { Switcher } from "./foot.tsx";
import { useMainOnly } from "./main-only.ts";
import { useSpaces } from "./spaces.ts";
import styles from "./workspaces.module.css";

const HOLDER = "[data-coding-sidebar], [data-coding-drawer-kept]";
const FOOT = "[data-coding-rail-foot]";
/** Narrower than this, pixels, the spaces stand in a column: a sidebar collapsed to its icons. */
const COLUMN = 120;

export function FootSlot({ root }: { readonly root: WorkspaceId }) {
	const marker = useRef<HTMLSpanElement>(null);
	const [slot, setSlot] = useState<HTMLElement>();
	const [compact, setCompact] = useState(false);
	const spaces = useSpaces();
	const [rail, setRail] = useState<Element | null>(null);
	useMainOnly(rail, root === spaces.pi && spaces.hub !== undefined, spaces);
	useLayoutEffect(() => {
		setRail(marker.current?.closest("[data-coding-rail]") ?? null);
		const holder = marker.current?.closest(HOLDER);
		if (!holder) return;
		const own = document.createElement("div");
		own.className = styles.slot ?? "";
		own.dataset.spacesSlot = "";
		const place = () => {
			const foot = holder.querySelector(FOOT);
			if (foot === null ? own.parentElement === holder : foot.nextElementSibling === own) return;
			if (foot === null) holder.append(own);
			else foot.after(own);
		};
		place();
		// Pi may draw its foot again, or later than the rail.
		const drawn = new MutationObserver(place);
		drawn.observe(holder, { childList: true, subtree: true });
		// Its own width says nothing (it takes none by itself): what it is given is the sidebar's, collapsed to icons or
		// whole, also where a collapsed one shows whole over the page.
		const measure = () => {
			if (own.clientWidth > 0) setCompact(own.clientWidth < COLUMN);
		};
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(own);
		setSlot(own);
		return () => {
			drawn.disconnect();
			sized.disconnect();
			own.remove();
		};
	}, []);
	return (
		<>
			<span hidden ref={marker} />
			{slot !== undefined && spaces.ready
				? createPortal(<Switcher compact={compact} spaces={spaces} />, slot)
				: null}
		</>
	);
}

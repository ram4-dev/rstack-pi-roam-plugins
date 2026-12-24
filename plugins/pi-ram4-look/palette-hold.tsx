import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useState } from "react";
import {
	COLORS,
	PALETTE_MARK,
	PALETTES_SHEET,
	Palette,
	type PaletteName,
	REMEMBERED_PALETTE,
	rememberedPalette,
} from "./palettes.ts";

const CURRENT = ["current"] as const;

/** The person's palette on the page, its browser bar and its tab: the one seen last until the preference answers. */
export function PaletteHold() {
	const hold = useHeld(MyPreferences, { key: Palette.name }, CURRENT);
	const current = hold.kind === "ready" ? hold.held.data.current : undefined;
	const live = current === undefined ? undefined : readPreferenceValue(Palette, current);
	const [known, setKnown] = useState(rememberedPalette);
	if (live !== undefined && live !== known) setKnown(live);
	// The page's head put this sheet there already, as it was when the page loaded: this one is the code's own.
	useLayoutEffect(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(PALETTES_SHEET);
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
			document.documentElement.removeAttribute(PALETTE_MARK);
		};
	}, []);
	useLayoutEffect(() => {
		wear(known);
		try {
			localStorage.setItem(REMEMBERED_PALETTE, known);
		} catch {
			// Refused or full: the next page starts with the default until the preference answers.
		}
	}, [known]);
	useBar(known);
	useTab(known);
	return null;
}

/** Puts `palette` on the page. Over another one, it is swept in from the side, where the browser can. */
function wear(palette: PaletteName): void {
	const root = document.documentElement;
	const worn = root.getAttribute(PALETTE_MARK);
	const put = () => root.setAttribute(PALETTE_MARK, palette);
	const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (worn === null || worn === palette || still || document.startViewTransition === undefined) {
		put();
		return;
	}
	root.setAttribute("data-ram4-sweep", "");
	const sweep = document.startViewTransition(put);
	// Skipped by another one, or by a hidden page: the palette is on all the same.
	sweep.ready.catch(() => {});
	sweep.finished.finally(() => root.removeAttribute("data-ram4-sweep")).catch(() => {});
}

/**
 * The browser's bar in the background's color, on a phone. Pi keeps `theme-color` tags of its own and the browser takes
 * the head's first, so this one stays first, also after Pi puts one ahead at a change of theme.
 */
function useBar(palette: PaletteName): void {
	useEffect(() => {
		const root = document.documentElement;
		const device = matchMedia("(prefers-color-scheme: dark)");
		const tag = document.createElement("meta");
		tag.name = "theme-color";
		const show = () => {
			const chosen = root.dataset.colorScheme;
			const dark = chosen === "dark" || (chosen !== "light" && device.matches);
			tag.content = COLORS[palette].canvas[dark ? 1 : 0];
			if (document.head.firstChild !== tag) document.head.prepend(tag);
		};
		show();
		const changes = new MutationObserver(show);
		changes.observe(root, { attributeFilter: ["data-color-scheme"] });
		changes.observe(document.head, { childList: true });
		device.addEventListener("change", show);
		return () => {
			changes.disconnect();
			device.removeEventListener("change", show);
			tag.remove();
		};
	}, [palette]);
}

/** The logo's last stroke on a block of the palette, as the page's icon in its tab. */
function useTab(palette: PaletteName): void {
	useEffect(() => {
		const icon = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
		if (icon === null) return;
		const own = icon.href;
		const { block, onBlock } = COLORS[palette];
		icon.href = `data:image/svg+xml,${encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-43 -54 240 240"><rect x="-43" y="-54" width="240" height="240" rx="52" fill="${block[0]}"/><path d="M148 31C104 50 52 76 6 101C34 70 58 36 84 6C70 44 60 84 52 126" fill="none" stroke="${onBlock[0]}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
		)}`;
		return () => {
			icon.href = own;
		};
	}, [palette]);
}

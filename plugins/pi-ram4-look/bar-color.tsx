import { useEffect } from "react";
import { CANVAS } from "./canvas.ts";

/**
 * The browser's bar in the theme's background, on a phone. Pi keeps `theme-color` tags of its own and the browser takes
 * the head's first, so this one stays first, also after Pi puts one ahead at a change of theme.
 */
export function BarColor() {
	useEffect(() => {
		const root = document.documentElement;
		const device = matchMedia("(prefers-color-scheme: dark)");
		const tag = document.createElement("meta");
		tag.name = "theme-color";
		const show = () => {
			const chosen = root.dataset.colorScheme;
			tag.content = CANVAS[chosen === "dark" || (chosen !== "light" && device.matches) ? "dark" : "light"];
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
	}, []);
	return null;
}

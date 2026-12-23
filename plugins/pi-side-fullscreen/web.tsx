import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { OpenInFullIcon, pageHold, plugin } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { FullScreen } from "./full-screen.tsx";
import { messages } from "./messages.ts";
import { sideFullscreenPlugin } from "./plugin.ts";

const web = plugin(sideFullscreenPlugin.name);

/** Says to the plugins that have a button of their own for it that this one is here. */
function Here() {
	useEffect(() => {
		document.documentElement.setAttribute("data-side-fullscreen", "");
		return () => document.documentElement.removeAttribute("data-side-fullscreen");
	}, []);
	return null;
}

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, Here);
	self.contribute(SessionParts, [
		// Never opened, nor offered: an entry's `commands` are what Pi mounts in every session shown with an area.
		sidePart({
			token: web.sidePart<undefined>("button"),
			title: messages.message("title"),
			icon: OpenInFullIcon,
			opens: "open",
			component: () => null,
			commands: FullScreen,
		}),
	]);
});

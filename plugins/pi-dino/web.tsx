import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AddIcon, type ThingViewProps, thingPage } from "@earendil-works/pi-roam/v1/web";
import { GameKind, GameView } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, GameKind, {
		title: messages.message("kindTitle"),
		icon: AddIcon,
		views: [{ id: GameView, title: messages.message("view"), area: "main", component: GameScreen, read: ["url"] }],
	});
	self.contribute(Translations, messages.translations);
});

function GameScreen({ held }: ThingViewProps<typeof GameKind, ["url"]>) {
	return (
		<iframe
			title="Dino"
			src={held.data.url}
			sandbox="allow-scripts allow-same-origin allow-popups"
			allow="clipboard-write"
			style={{ width: "100%", height: "100%", minHeight: 620, border: 0 }}
		/>
	);
}

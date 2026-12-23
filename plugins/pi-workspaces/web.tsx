// The spaces on the page: their kinds' looks, the app the hub opens with, a space's start screen, the sidebar's foot.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, command, LayersIcon, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { Hub, LookKind, Space, SpaceView, WorkspacesApp } from "./contract.ts";
import { MOVE_ROW, SwitchSpace } from "./foot.tsx";
import { FootSlot } from "./foot-slot.tsx";
import { HubIcon } from "./looks.tsx";
import { messages } from "./messages.ts";
import { Overview } from "./overview.tsx";
import { workspacesPlugin } from "./plugin.ts";
import { InsidePart, SpaceStart } from "./space-start.tsx";

const FACE = { share: true, manage: ["inheritThings"] } as const;

export default defineFacet((_host, self) => {
	// Neither may leave its place or open with another app: the sidebar's root depends on both. Archiving and deleting are
	// the switcher's, which checks first.
	workspacePage(self, Hub, { title: messages.message("hub"), icon: LayersIcon, face: FACE });
	workspacePage(self, Space, {
		title: messages.message("space"),
		icon: LayersIcon,
		face: FACE,
		views: [{ id: SpaceView, title: messages.message("start"), component: SpaceStart }],
	});
	thingPage(self, LookKind, { title: messages.message("look"), icon: LayersIcon, views: [] });
	appView(self, { id: WorkspacesApp, title: messages.message("app"), icon: LayersIcon, component: Overview });
	self.contribute(CodingRailSections, [
		{ slot: "header", part: workspacesPlugin.id("foot"), order: 100, component: FootSlot },
	]);
	self.contribute(CodingRailRows, [{ kind: Hub.name, icon: HubIcon }]);
	self.contribute(CodingRailActions, [MOVE_ROW]);
	composerPart(self, { slot: "below", part: workspacesPlugin.id("inside"), component: InsidePart });
	command(self, SwitchSpace);
	self.contribute(Translations, messages.translations);
});

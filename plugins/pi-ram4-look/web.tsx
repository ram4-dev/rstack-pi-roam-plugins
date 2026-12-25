import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, command, componentOf, pageHold, useCommand } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { Arrivals } from "./arrivals.tsx";
import "./fonts.module.css";
import "./colors.module.css";
import "./icons.module.css";
import "./look.module.css";
import "./components.module.css";
import "./motion.module.css";
import { messages } from "./messages.ts";
import { MiniMark } from "./mini-mark.tsx";
import { NearComposer } from "./near-composer.tsx";
import { PaletteHold } from "./palette-hold.tsx";
import { ChangePalette, PalettePage, PalettePicker } from "./palette-picker.tsx";
import { Palette } from "./palettes.ts";
import { StartScene } from "./start-scene.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(WorkingMark, MiniMark, { replaces: true })]);
	preferenceView(self, {
		preference: Palette,
		title: messages.message("palette"),
		group: messages.message("appearance"),
		description: messages.message("paletteLine"),
		component: PalettePicker,
	});
	command(self, ChangePalette);
	pageHold(self, PaletteHold);
	pageHold(self, PaletteCommand);
	pageHold(self, Arrivals);
	pageHold(self, NearComposer);
	pageHold(self, StartScene);
});

function PaletteCommand() {
	useCommand(ChangePalette, () => ({ page: <PalettePage /> }));
	return null;
}

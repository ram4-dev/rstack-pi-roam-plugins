import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, command, componentOf } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { ComposerLine, ComposerMic } from "./composer.tsx";
import { Dictate, DictationLine } from "./contract.web.ts";
import { MicIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { DictateCommand, Line, MicButton, SECTION } from "./mic.tsx";
import { dictationPlugin } from "./plugin.ts";
import { SetupSection } from "./setup.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, DictateCommand);
	self.contribute(Components, [componentOf(Dictate, MicButton), componentOf(DictationLine, Line)]);
	composerPart(self, { slot: "controls", part: dictationPlugin.id("mic"), component: ComposerMic });
	composerPart(self, { slot: "below", part: dictationPlugin.id("line"), component: ComposerLine });
	preferenceSection(self, {
		name: SECTION,
		title: messages.message("title"),
		icon: MicIcon,
		component: SetupSection,
	});
});

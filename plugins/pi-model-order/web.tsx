import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { ModelChoices, ModelCommands, ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { messages } from "./messages.ts";
import { ModelChoicesView, ModelCommandsView } from "./model-commands.tsx";
import { ModelPickerView } from "./model-picker.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(ModelPicker, ModelPickerView, { replaces: true }),
		componentOf(ModelCommands, ModelCommandsView, { replaces: true }),
		componentOf(ModelChoices, ModelChoicesView, { replaces: true }),
	]);
	self.contribute(Translations, messages.translations);
});

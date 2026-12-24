import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { PALETTE_HEAD_SCRIPT, Palette } from "./palettes.ts";

export default defineFacet((_host, self) => {
	self.contribute(Preferences, [Palette]);
	self.contribute(PageHeadScripts, { source: PALETTE_HEAD_SCRIPT, when: "always" });
});

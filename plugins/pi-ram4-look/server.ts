import { defineFacet } from "@earendil-works/pi-roam/v1";
import { PageHeadScripts } from "@earendil-works/pi-roam/v1/server";
import { CANVAS_HEAD_SCRIPT } from "./canvas.ts";

export default defineFacet((_host, self) => {
	self.contribute(PageHeadScripts, { source: CANVAS_HEAD_SCRIPT, when: "always" });
});

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, pageHold } from "@earendil-works/pi-roam/v1/web";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { Arrivals } from "./arrivals.tsx";
import { BarColor } from "./bar-color.tsx";
import "./fonts.module.css";
import "./colors.module.css";
import "./icons.module.css";
import "./look.module.css";
import "./motion.module.css";
import { MiniMark } from "./mini-mark.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(WorkingMark, MiniMark, { replaces: true })]);
	pageHold(self, BarColor);
	pageHold(self, Arrivals);
});

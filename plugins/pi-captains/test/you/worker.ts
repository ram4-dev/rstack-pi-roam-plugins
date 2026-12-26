import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveYouTools } from "../../you-tool.ts";

export default defineFacet((host) => {
	serveYouTools(host);
});

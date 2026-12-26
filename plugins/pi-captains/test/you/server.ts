import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveYou } from "../../you.ts";

export default defineFacet((host) => {
	serveYou(host);
});

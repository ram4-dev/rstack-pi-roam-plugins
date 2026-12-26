import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { TestMachine } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingHarness(self, TestMachine);
});

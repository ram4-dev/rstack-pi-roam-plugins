// What this plugin takes from Captains (`ram4.captains`), copied by name: its place kind. Without Captains there are no
// rows of it.

import { editor, obj, plugin } from "@earendil-works/pi-roam/v1";

export const captainsPlugin = plugin("ram4.captains");
export const CaptainPlace = captainsPlugin.workspace("captain", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: obj({}),
	showsThings: true,
});

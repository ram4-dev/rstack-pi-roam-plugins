// The icon library as a page asks for it, also before there is a captain: any signed-in person's.

import {
	allow,
	arr,
	constant,
	deny,
	type FacetHost,
	method,
	obj,
	type PiRoamPrincipal,
	Server,
} from "@earendil-works/pi-roam/v1";
import { LibraryIcon } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";

export const IconLibrary = captainsPlugin.remote("icon-library", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { all: method(obj({}), arr(LibraryIcon)) },
});

const PERSON = allow({});
const NOT_PERSON = deny("captains: the icon library is for people's pages");

/** Serves the library, whose icons `all` answers. */
export function serveIconLibrary(host: FacetHost<PiRoamPrincipal>, all: () => LibraryIcon[]): void {
	host.serve(IconLibrary, () => ({ all: async () => all() }), {
		admit: (_params, principal) => constant(principal.kind === "person" ? PERSON : NOT_PERSON),
	});
}

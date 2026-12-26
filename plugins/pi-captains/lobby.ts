import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { LobbyKind } from "./lobby-contract.ts";

export function serveLobby(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, LobbyKind, {
		implement: ({ self }) => {
			const here = self.writable(true);
			return { here: () => self.derive([here], ([value]) => value) };
		},
	});
}

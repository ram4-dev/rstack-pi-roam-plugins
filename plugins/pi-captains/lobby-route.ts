// The piece of the Lobby's address: who is chosen, by the id of its place. So Back closes its card, and a reload or a
// copied link shows it again.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type LobbyRoute = { readonly chosen: string | undefined };

export const lobbyRoute: RouteShape<LobbyRoute> = {
	parse: ([chosen, ...more]) => (more.length > 0 ? undefined : { value: { chosen }, inner: [] }),
	format: ({ chosen }) => (chosen === undefined ? [] : [chosen]),
};

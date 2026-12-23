// The session areas on the page now, each with how to open a PR in it. A session's area says so itself (the side part's
// `commands`, mounted wherever a session shows with an area), with a hidden mark that tells which presses are inside.
// A session drawn by another view, as a captain's chat beside its logbook, has an area too, but one with little room and
// none of the address: a tab there is a strip, and Back leaves the captain. The dock opens there instead.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { PrRef } from "./pr-route.ts";

export type Beside = { readonly session: SessionId; readonly conversation: ConversationKey };
export type Area = {
	readonly mark: Element;
	readonly beside: Beside;
	/** Opens a tab in it. */
	readonly open: (pr: PrRef | undefined) => void;
};

const areas = new Set<Area>();

export function addArea(area: Area): () => void {
	areas.add(area);
	return () => areas.delete(area);
}

/** The area `from` is in, else the page's only one. */
export function areaOf(from: Element | undefined): Area | undefined {
	const here = [...areas].filter(({ mark }) => mark.isConnected);
	const around = from && here.find(({ mark }) => mark.parentElement?.contains(from));
	return around ?? (here.length === 1 ? here[0] : undefined);
}

/** The page's place: its address without the piece a view moves in. */
export const placeNow = () => location.pathname.split("/-/")[0]!.replace(/\/+$/, "");

/** Whether the page is that session's own screen, whose address keeps its area's tabs, and `from` is not over it. */
export function isOwnScreen({ beside }: Area, from: Element | undefined): boolean {
	return placeNow().endsWith(`/${beside.session}`) && !from?.closest('[role="dialog"], [role="alertdialog"]');
}

/** The box of the chat the dock stands beside, if one shows. */
export const chatBox = (): HTMLElement | undefined => areaOf(undefined)?.mark.parentElement ?? undefined;

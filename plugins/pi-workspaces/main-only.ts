// In the main space the sidebar's root is Root, and what lists sessions from there down (Captains, Pinned, Working,
// Archive, any plugin's) lists every space's too. Pi gives no root that is "Root but the hub", so the rows of the other
// spaces are left out here: each row says whose it is by its id, and a place under the hub is another space's. The
// tree needs none of this: its one row leading there is the hub's, hidden by the stylesheet.
import { Locate, NOT_ASKED, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeldEach, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { messages } from "./messages.ts";
import type { SpacesHere } from "./spaces.ts";

type Listed = { readonly item: HTMLElement; readonly place: WorkspaceId };

/** The rows below no other row, each with the place that tells whose it is: itself, or an archived one's parent. */
function listed(rail: Element): readonly Listed[] {
	const found: Listed[] = [];
	for (const mark of rail.querySelectorAll<HTMLElement>("[data-coding-row]")) {
		const item = mark.closest<HTMLElement>("li");
		const place = mark.dataset.codingRow;
		if (item === null || place === undefined) continue;
		// The tree's, or one under a row that decides for it (a captain's crew).
		const above = item.parentElement?.closest("li");
		if (item.closest("[data-coding-item]") !== null || (above && rail.contains(above))) continue;
		found.push({ item, place: place as WorkspaceId });
	}
	for (const mark of rail.querySelectorAll<HTMLElement>("[data-coding-archived-in]")) {
		const item = mark.closest<HTMLElement>("li");
		const place = mark.dataset.codingArchivedIn;
		if (item !== null && place !== undefined) found.push({ item, place: place as WorkspaceId });
	}
	return found;
}

const NO_PLACES: readonly WorkspaceId[] = [];

/** Leaves out of `rail` what is in another space, while `on`. Until a row is known to be of this one, it waits. */
export function useMainOnly(rail: Element | null, on: boolean, { hub, strays }: SpacesHere): void {
	const { t } = useMessages(messages);
	const [places, setPlaces] = useState(NO_PLACES);
	const params = useMemo(
		() => (on ? places : NO_PLACES).map((workspace) => ({ ...NOT_ASKED, workspace })),
		[on, places],
	);
	const holds = useHeldEach(Locate, params, ["located"]);
	const known = useMemo(() => {
		const map = new Map<WorkspaceId, "here" | "elsewhere">();
		params.forEach(({ workspace }, at) => {
			const hold = holds[at];
			if (hold === undefined || hold.kind === "loading") return;
			// One it can't tell shows: hidden, nobody would know.
			const answer = hold.kind === "ready" ? hold.held.data.located : undefined;
			const path = answer?.kind === "ready" ? answer.path : [];
			map.set(workspace, path.some((row) => row.workspace === hub) ? "elsewhere" : "here");
		});
		// Right in Root: known with no question.
		for (const { row } of strays) map.set(row.workspace, "here");
		return map;
	}, [params, holds, hub, strays]);
	const latest = useRef(known);
	latest.current = known;
	const nothing = t("nothingArchived");
	const apply = useRef<() => void>(undefined);
	useLayoutEffect(() => {
		if (rail === null || !on) return;
		const mark = () => {
			const rows = listed(rail);
			for (const { item, place } of rows) {
				const whose = latest.current.get(place) ?? "waits";
				if (item.dataset.spacesRow !== whose) item.dataset.spacesRow = whose;
			}
			const archive = rail.querySelector<HTMLElement>("[data-coding-archived]");
			if (archive !== null) archive.dataset.spacesNothing = nothing;
			const asks = [...new Set(rows.map(({ place }) => place))].sort();
			setPlaces((before) =>
				before.length === asks.length && before.every((each, at) => each === asks[at]) ? before : asks,
			);
		};
		apply.current = mark;
		mark();
		// Before the page is painted with the row.
		const drawn = new MutationObserver(mark);
		drawn.observe(rail, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-coding-row", "data-coding-archived-in"],
		});
		return () => {
			drawn.disconnect();
			apply.current = undefined;
			for (const item of rail.querySelectorAll<HTMLElement>("[data-spaces-row]")) delete item.dataset.spacesRow;
		};
	}, [rail, on, nothing]);
	useLayoutEffect(() => {
		if (known !== undefined) apply.current?.();
	}, [known]);
	useEffect(() => {
		if (!on) setPlaces(NO_PLACES);
	}, [on]);
}

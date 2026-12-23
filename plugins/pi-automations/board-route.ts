import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

/** What is open beside the list: nothing, the form of a new one, or an automation by its place and id. */
export type BoardRoute =
	| { readonly kind: "list" }
	| { readonly kind: "new" }
	| { readonly kind: "one"; readonly place: WorkspaceId; readonly thing: ThingId; readonly edit: boolean };

export const LIST: BoardRoute = { kind: "list" };

export const boardRoute: RouteShape<BoardRoute> = {
	parse: (segments) => {
		const [first, thing, edit, ...more] = segments;
		if (first === undefined) return { value: LIST, inner: [] };
		if (first === "new" && thing === undefined) return { value: { kind: "new" }, inner: [] };
		if (thing === undefined || more.length > 0 || (edit !== undefined && edit !== "edit")) return undefined;
		const value = {
			kind: "one",
			place: first as WorkspaceId,
			thing: thing as ThingId,
			edit: edit !== undefined,
		} as const;
		return { value, inner: [] };
	},
	format: (value) =>
		value.kind === "list"
			? []
			: value.kind === "new"
				? ["new"]
				: [value.place, value.thing, ...(value.edit ? ["edit"] : [])],
};

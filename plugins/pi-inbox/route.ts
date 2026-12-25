import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type InboxRoute =
	| { readonly kind: "list" }
	| { readonly kind: "open"; readonly source: string; readonly id: string; readonly reach?: string };

const packed = (text: string) =>
	btoa(String.fromCodePoint(...new TextEncoder().encode(text)))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
function opened(text: string): string | undefined {
	try {
		const bytes = Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (each) => each.charCodeAt(0));
		return new TextDecoder().decode(bytes);
	} catch {
		return undefined;
	}
}
export const inboxRoute: RouteShape<InboxRoute> = {
	parse: ([source, id, reach, ...more]) => {
		if (source === undefined) return { value: { kind: "list" }, inner: [] };
		const [whole, message] = [id, reach].map((each) => (each === undefined ? undefined : opened(each)));
		if (whole === undefined || more.length > 0) return undefined;
		return {
			value: { kind: "open", source, id: whole, ...(message === undefined ? {} : { reach: message }) },
			inner: [],
		};
	},
	format: (value) =>
		value.kind === "list"
			? []
			: [value.source, packed(value.id), ...(value.reach === undefined ? [] : [packed(value.reach)])],
};
/** The same in a tab's name. */
export const paneName = (source: string, id: string): string => `${source}-${packed(id)}`;
export function ofPane(pane: string): { readonly source: string; readonly id: string } {
	const cut = pane.indexOf("-");
	return { source: pane.slice(0, cut), id: opened(pane.slice(cut + 1)) ?? "" };
}

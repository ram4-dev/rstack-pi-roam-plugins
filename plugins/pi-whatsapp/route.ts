import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type ChatRoute =
	| { readonly kind: "list" }
	/** The linked phone. */
	| { readonly kind: "phone" }
	/** `reach`: the message to show, when it was found by its words. */
	| { readonly kind: "chat"; readonly id: string; readonly reach?: string };

const packed = (text: string) => btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function opened(text: string): string | undefined {
	try {
		return atob(text.replace(/-/g, "+").replace(/_/g, "/"));
	} catch {
		return undefined;
	}
}
export const chatRoute: RouteShape<ChatRoute> = {
	parse: ([first, id, reach, ...more]) => {
		if (first === undefined) return { value: { kind: "list" }, inner: [] };
		if (first === "phone" && id === undefined) return { value: { kind: "phone" }, inner: [] };
		if (first !== "chat" || id === undefined || more.length > 0) return undefined;
		const [chat, message] = [opened(id), reach === undefined ? undefined : opened(reach)];
		if (chat === undefined) return undefined;
		return { value: { kind: "chat", id: chat, ...(message === undefined ? {} : { reach: message }) }, inner: [] };
	},
	format: (value) =>
		value.kind === "list"
			? []
			: value.kind === "phone"
				? ["phone"]
				: ["chat", packed(value.id), ...(value.reach === undefined ? [] : [packed(value.reach)])],
};

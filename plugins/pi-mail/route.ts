import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type MailRoute =
	| { readonly kind: "list" }
	/** The accounts, and signing in to one; `again`: that one, at once. */
	| { readonly kind: "accounts"; readonly again?: string }
	/** What agents read and left (`agent-parts.web.ts`). */
	| { readonly kind: "agents" }
	| { readonly kind: "thread"; readonly id: string }
	/** One being written, in no conversation. */
	| { readonly kind: "letter"; readonly id: string };

/** A conversation's name in an address: which account's, and its own, which may hold any letter. */
export const threadId = (account: string, thread: string): string =>
	btoa(encodeURIComponent(`${account} ${thread}`))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
export function threadOf(id: string): { readonly account: string; readonly thread: string } | undefined {
	try {
		const text = decodeURIComponent(atob(id.replace(/-/g, "+").replace(/_/g, "/")));
		const at = text.indexOf(" ");
		return at < 0 ? undefined : { account: text.slice(0, at), thread: text.slice(at + 1) };
	} catch {
		return undefined;
	}
}

export const mailRoute: RouteShape<MailRoute> = {
	parse: ([first, id, ...more]) => {
		if (first === undefined) return { value: { kind: "list" }, inner: [] };
		if (first === "accounts" && more.length === 0)
			return { value: { kind: "accounts", ...(id === undefined ? {} : { again: id }) }, inner: [] };
		if (first === "agents" && id === undefined) return { value: { kind: "agents" }, inner: [] };
		if ((first !== "thread" && first !== "letter") || id === undefined || more.length > 0) return undefined;
		return { value: { kind: first, id }, inner: [] };
	},
	format: (value) => {
		if (value.kind === "list") return [];
		const id = "id" in value ? value.id : value.kind === "accounts" ? value.again : undefined;
		return id === undefined ? [value.kind] : [value.kind, id];
	},
};

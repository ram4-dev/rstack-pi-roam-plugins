export { ImapFlow } from "imapflow";
export type * from "imapflow";
import sanitize = require("sanitize-html");
export { sanitize };
/** What of PostCSS this plugin reads: a style sheet as its rules. */
export type CssNode = {
	readonly type: string;
	readonly name?: string;
	readonly params?: string;
	readonly selector?: string;
	readonly prop?: string;
	readonly value?: string;
	readonly important?: boolean;
	readonly nodes?: readonly CssNode[];
};
export function parseCss(css: string, options: { readonly map: false }): CssNode;

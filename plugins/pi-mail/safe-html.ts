// A mail's HTML is a stranger's. Three locks, each enough by itself: it is cleaned here, its frame has an origin of its
// own, and the frame's CSP runs no script but ours and loads nothing from anywhere.

import { createHash } from "node:crypto";
import { hostOf } from "./deceives.ts";
import { sanitize } from "./vendor/mail-libs.cjs";

/** Ours, the only script the CSP lets run (by its hash): tells the page the body's height and the link pressed. */
const SCRIPT = `(() => {
	const tell = (message) => parent.postMessage(message, "*");
	const size = () => tell({ kind: "height", height: Math.ceil(document.body.getBoundingClientRect().height) });
	new ResizeObserver(size).observe(document.body);
	addEventListener("load", size);
	const press = (event) => {
		const link = event.target.closest("a");
		if (link === null) return;
		event.preventDefault();
		tell({ kind: "link", url: link.href, says: link.textContent.trim().slice(0, 200) });
	};
	addEventListener("click", press);
	addEventListener("auxclick", press);
})();`;
const HASH = createHash("sha256").update(SCRIPT).digest("base64");

const CSP = [
	"default-src 'none'",
	`script-src 'sha256-${HASH}'`,
	"style-src 'unsafe-inline'",
	"img-src data:",
	"base-uri 'none'",
	"form-action 'none'",
	"sandbox allow-scripts",
].join("; ");

/** `framer`: who frames Pi's own page, when someone does. */
export const bodyHeaders = (framer: string | undefined): Record<string, string> => ({
	"Cache-Control": "no-store",
	"Referrer-Policy": "no-referrer",
	"Content-Security-Policy": `${CSP}; frame-ancestors 'self'${framer === undefined ? "" : ` ${framer}`}`,
	...(framer === undefined ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
});

/** What moves a piece over another, hides it or stretches it: a mail could cover its own links with another. */
const COVERS =
	/^(position|inset.*|top|left|right|bottom|z-index|opacity|filter|transform.*|translate|scale|rotate|clip.*|mask.*|mix-blend-mode|visibility|pointer-events|content|animation.*|transition.*|cursor|float|overflow.*|margin.*|text-indent)$/;
const styled = (style: string): string =>
	style
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.split(";")
		.filter((each) => {
			const at = each.indexOf(":");
			const name = each.slice(0, at).trim().toLowerCase();
			const value = each.slice(at + 1);
			if (
				at < 0 ||
				!/^[a-z-]+$/.test(name) ||
				/url\(|expression|\\|image-set|var\(|\d(d|s|l)?v(h|w|i|b|min|max)\b/i.test(value)
			)
				return false;
			// Only a margin that pulls things over others is a trick.
			return (
				!COVERS.test(name) ||
				(/^(margin.*)$/.test(name) && !value.includes("-")) ||
				(name === "float" && /^\s*(left|right|none)\s*$/.test(value))
			);
		})
		.join(";");
const IS_PICTURE = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/;

/**
 * `html` with nothing that acts. `picture` gives a picture's bytes as a `data:` address, by its own address (`cid:` for
 * one the mail brings); `remote`: the addresses of those it didn't give.
 */
export function cleaned(
	html: string,
	picture: (address: string) => string | undefined = () => undefined,
): { readonly html: string; readonly remote: readonly string[] } {
	const remote: string[] = [];
	const clean = sanitize(html, {
		allowedTags: [...sanitize.defaults.allowedTags, "img", "center", "font"],
		allowedAttributes: {
			"*": ["style", "align", "width", "height", "bgcolor", "dir"],
			a: ["href", "data-host"],
			img: ["src", "alt"],
			font: ["color", "size"],
			td: ["colspan", "rowspan", "valign"],
			th: ["colspan", "rowspan", "valign"],
			table: ["cellpadding", "cellspacing", "border"],
		},
		allowedSchemes: ["https", "http", "mailto"],
		allowedSchemesByTag: { img: ["data"] },
		allowProtocolRelative: false,
		parseStyleAttributes: false,
		nonTextTags: ["script", "style", "textarea", "option", "title", "noscript", "template"],
		nestingLimit: 200,
		transformTags: {
			"*": (tagName, attribs) => ({
				tagName,
				attribs: attribs.style === undefined ? attribs : { ...attribs, style: styled(attribs.style) },
			}),
			a: (tagName, { href = "", style = "" }) => ({
				tagName,
				attribs: { href, "data-host": hostOf(href), style: styled(style) },
			}),
			img: (tagName, { src = "", alt = "", style = "", ...rest }) => {
				const address = src.trim();
				const shown = IS_PICTURE.test(address) ? address : picture(address);
				if (shown !== undefined && IS_PICTURE.test(shown))
					return { tagName, attribs: { ...rest, src: shown, alt, style: styled(style) } };
				if (/^https?:\/\//i.test(address)) remote.push(address);
				return { tagName: "span", attribs: {}, text: alt };
			},
		},
	});
	return { html: clean, remote };
}

/** On paper, whatever the page's theme: a mail's own colours are made for white. A link always says where it goes. */
const STYLE = `
	html { color-scheme: light; background: #fff; }
	body { margin: 0; padding: 16px; color: #1c1c1c; font: 15px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
	img { max-width: 100%; height: auto; }
	table { max-width: 100%; }
	a:not([data-host=""])::after { content: " (" attr(data-host) ")"; color: #555; font-size: 0.85em; }
`;

export const bodyPage = (clean: string): string =>
	`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${STYLE}</style></head><body>${clean}<script>${SCRIPT}</script></body></html>`;

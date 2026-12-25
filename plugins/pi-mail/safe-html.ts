// A mail's HTML is a stranger's. Three locks, each enough by itself: it is cleaned here, its frame has an origin of its
// own, and the frame's CSP runs no script but ours and loads nothing from anywhere.

import { createHash } from "node:crypto";
import { type CssNode, parseCss, sanitize } from "./vendor/mail-libs.cjs";

/**
 * Ours, the only script the CSP lets run (by its hash): tells the page the body's height and the link pressed. `room`: how
 * tall its frame is now; `whole`: everything of it is here, its pictures too.
 */
const SCRIPT = `(() => {
	const tell = (message) => parent.postMessage(message, "*");
	const { body, documentElement: root } = document;
	/** A mail made wider than there is room for is drawn smaller, whole, as mail apps do. */
	const size = () => {
		body.style.zoom = 1;
		const room = root.clientWidth / root.scrollWidth;
		if (room < 1) body.style.zoom = Math.max(room, 0.4);
		const height = Math.ceil(body.getBoundingClientRect().height);
		tell({ kind: "height", height, room: innerHeight, whole: document.readyState === "complete" });
	};
	new ResizeObserver(size).observe(body);
	addEventListener("resize", size);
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

/** What moves a piece over another or stretches it: a mail could cover its own links with another. */
const COVERS =
	/^(position|inset.*|top|left|right|bottom|z-index|filter|backdrop-filter|transform.*|translate|scale|rotate|zoom|offset.*|clip.*|mask.*|mix-blend-mode|pointer-events|content|animation.*|transition.*|cursor|margin.*|text-indent|grid-area|grid-row.*|grid-column.*|anchor.*)$/;
const IS_PICTURE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/;
/** All the pictures of a mail as text, counted each time they are drawn. */
const MOST_DRAWN = 40 * 1024 * 1024;
const MOST_CSS = 500_000;

/** A picture's bytes by the address the mail gives, if they are here. */
type Picture = (address: string) => string | undefined;

/** `name: value` with nothing that acts, or nothing. */
function kept(name: string, value: string, picture: Picture): string | undefined {
	if (!/^-?[a-z-]+$/.test(name) || /expression|\\|\0|image-set|var\(|[<>]|\d(d|s|l)?v(h|w|i|b|min|max)\b/i.test(value))
		return undefined;
	// Only a margin that pulls things over others is a trick, and only a float that floats is none.
	if (COVERS.test(name) && !(name.startsWith("margin") && !value.includes("-"))) return undefined;
	if (!/url\(|src\(/i.test(value)) return `${name}:${value}`;
	if (name !== "background" && name !== "background-image") return undefined;
	const drawn = value.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]*))\s*\)/gi, (_all, a, b, c) => {
		const data = picture(a ?? b ?? c ?? "");
		return data === undefined ? "none" : `\0${data}\0`;
	});
	// What is left of an address is one written to be read otherwise.
	if (/url\(|src\(/i.test(drawn)) return undefined;
	return `${name}:${drawn.replace(/\0([^\0]*)\0/g, "url($1)")}`;
}

/** Without its comments, in one pass however many are left open. */
function uncommented(style: string): string {
	let left = "";
	for (let at = 0; ; ) {
		const start = style.indexOf("/*", at);
		if (start < 0) return left + style.slice(at);
		left += style.slice(at, start);
		const end = style.indexOf("*/", start + 2);
		if (end < 0) return left;
		at = end + 2;
	}
}

const styled = (style: string, picture: Picture): string =>
	uncommented(style)
		.split(";")
		.map((each) => {
			const at = each.indexOf(":");
			return at < 0 ? undefined : kept(each.slice(0, at).trim().toLowerCase(), each.slice(at + 1).trim(), picture);
		})
		.filter((each) => each !== undefined)
		.join(";");

/** The style sheets a mail brings, whole; not those inside a comment, which are for Outlook. */
function sheetsOf(html: string): string {
	const low = html.toLowerCase();
	const found: string[] = [];
	for (let at = 0; ; ) {
		const comment = low.indexOf("<!--", at);
		const style = low.indexOf("<style", at);
		if (style < 0) break;
		if (comment >= 0 && comment < style) {
			const end = low.indexOf("-->", comment + 2);
			if (end < 0) break;
			at = end + 3;
			continue;
		}
		const start = low.indexOf(">", style);
		const end = start < 0 ? -1 : low.indexOf("</style", start);
		if (end < 0) break;
		found.push(html.slice(start + 1, end));
		at = end + 7;
	}
	return found.join("\n").slice(0, MOST_CSS);
}

/** A style sheet with nothing that acts or loads: its plain rules, and those for a width of screen. */
function sheet(css: string, picture: Picture): string {
	const rules = (nodes: readonly CssNode[] | undefined, deep: boolean): string =>
		(nodes ?? [])
			.map((node) => {
				if (node.type === "rule" && !/[<\\{}]/.test(node.selector!)) {
					const lines = (node.nodes ?? [])
						.filter(({ type }) => type === "decl")
						.map(({ prop, value, important }) => {
							const line = kept(prop!.toLowerCase(), value!, picture);
							return line === undefined ? undefined : `${line}${important === true ? "!important" : ""}`;
						})
						.filter((line) => line !== undefined);
					return lines.length === 0 ? "" : `${node.selector}{${lines.join(";")}}`;
				}
				// The paper is always white: a mail's dark dress would be half of one.
				const plain = /^[a-z0-9 ():.,-]+$/i.test(node.params ?? "") && !/color-scheme/i.test(node.params!);
				if (node.type !== "atrule" || node.name?.toLowerCase() !== "media" || deep || !plain) return "";
				return `@media ${node.params}{${rules(node.nodes, true)}}`;
			})
			.join("");
	try {
		const clean = css.replace(/<!--|-->/g, "");
		// No map: PostCSS would look for the file a sheet names.
		return rules(parseCss(clean, { map: false }).nodes, false).replaceAll("<", "");
	} catch {
		return "";
	}
}

/** One drawn as a dot or not at all: it only tells the sender that the mail was opened. */
const isBeacon = (width = "", height = "", style = ""): boolean =>
	[width, height].some((side) => /^\s*[0-2](px)?\s*$/.test(side)) ||
	/(^|;)\s*(max-)?(width|height)\s*:\s*[0-2](px)?\s*(!important\s*)?(;|$)/i.test(style);

const escaped = (text: string): string =>
	text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export type Clean = {
	readonly html: string;
	/** The mail's own style sheets. */
	readonly css: string;
	/** What its `<body>` says of itself, as attributes. */
	readonly body: string;
	/** The addresses of the pictures `picture` didn't give, but for those that only tell. */
	readonly remote: readonly string[];
};

/**
 * `html` with nothing that acts. `picture` gives a picture's bytes as a `data:` address, by its own address (`cid:` for
 * one the mail brings).
 */
export function cleaned(html: string, picture: Picture = () => undefined): Clean {
	const remote = new Set<string>();
	let drawn = 0;
	const given: Picture = (written) => {
		const address = written.trim().replace(/^\/\//, "https://");
		const data = IS_PICTURE.test(address) ? address : picture(address);
		if (data !== undefined && IS_PICTURE.test(data)) {
			drawn += data.length;
			return drawn > MOST_DRAWN ? undefined : data;
		}
		if (/^https?:\/\//i.test(address)) remote.add(address);
		return undefined;
	};
	let body = "";
	const clean = sanitize(html, {
		allowedTags: [...sanitize.defaults.allowedTags, "img", "center", "font"],
		allowedAttributes: {
			"*": ["style", "class", "id", "align", "width", "height", "bgcolor", "dir"],
			a: ["href", "title"],
			img: ["src", "alt", "border", "hspace", "vspace"],
			font: ["color", "size", "face"],
			tr: ["valign"],
			td: ["colspan", "rowspan", "valign", "nowrap"],
			th: ["colspan", "rowspan", "valign", "nowrap"],
			table: ["cellpadding", "cellspacing", "border"],
		},
		allowedSchemes: ["https", "http", "mailto"],
		allowedSchemesByTag: { img: ["data"] },
		allowProtocolRelative: false,
		parseStyleAttributes: false,
		nonTextTags: ["script", "style", "textarea", "option", "title", "noscript", "template"],
		nestingLimit: 200,
		transformTags: {
			"*": (tagName, { style = "", background = "", ...rest }) => {
				const behind = background === "" ? "" : `background-image:url("${background.replaceAll('"', "")}");`;
				const line = styled(behind + style, given);
				const attribs = line === "" ? rest : { ...rest, style: line };
				if (tagName === "body" && body === "") {
					const color = /^#?[a-z0-9]{1,20}$/i.test(rest.bgcolor ?? "") ? `background-color:${rest.bgcolor};` : "";
					body = Object.entries({ class: rest.class, id: rest.id, style: color + line })
						.filter(([, value]) => value !== undefined && value !== "")
						.map(([name, value]) => ` ${name}="${escaped(value!)}"`)
						.join("");
				}
				return { tagName, attribs };
			},
			a: (tagName, { href = "", style = "", class: named, id }) => ({
				tagName,
				attribs: {
					href,
					// Where it goes, for who stops over it; one whose words say another site asks (`deceives.ts`).
					title: /^(https?|mailto):/i.test(href) ? href.slice(0, 300) : "",
					style: styled(style, given),
					...(named === undefined ? {} : { class: named }),
					...(id === undefined ? {} : { id }),
				},
			}),
			img: (tagName, { src = "", alt = "", style = "", ...rest }) => {
				if (isBeacon(rest.width, rest.height, style)) return { tagName: "span", attribs: {}, text: "" };
				const data = given(src);
				const line = styled(style, given);
				// One that isn't here keeps its place, and says what it was.
				return { tagName, attribs: { ...rest, alt, style: line, ...(data === undefined ? {} : { src: data }) } };
			},
		},
	});
	return { html: clean, css: sheet(sheetsOf(html), given), body, remote: [...remote] };
}

/** On paper, whatever the page's theme: a mail's own colours are made for white. */
const STYLE = `
	html { color-scheme: light; background: #fff; }
	body { padding: 16px; color: #1c1c1c; font: 15px/1.5 system-ui, sans-serif; overflow-wrap: break-word; }
	img { max-width: 100%; }
	img:not([src]) { box-sizing: border-box; background: #f1f1f3; color: #6a6a72; font: 12px/1.4 system-ui, sans-serif; }
	pre { white-space: pre-wrap; }
	blockquote { margin: 0 0 0 4px; padding-left: 12px; border-left: 2px solid #d8d8de; }
`;
/** After the mail's own: its frame is as tall as what it says, never the other way round. */
const LAST = `
	html, body { height: auto !important; min-height: 0 !important; max-height: none !important; }
	body { display: flow-root !important; box-sizing: border-box !important; width: auto !important; margin: 0 !important; }
`;

export const bodyPage = ({ html, css, body }: Clean): string =>
	`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${STYLE}</style><style>${css}</style><style>${LAST}</style></head><body${body}>${html}<script>${SCRIPT}</script></body></html>`;

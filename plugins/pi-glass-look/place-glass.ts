import type { Step } from "./budget.ts";
import { LENSES, lensFilter, type Thickness } from "./lens.ts";

/** How much glass the page wears. The sheet reads it (`pieces.module.css`). */
export const WORN = "data-glass";
/** A piece's own filter, and the height of what stands over the end of a chat. */
const LENS = "--glass-lens";
const DOCK = "--glass-dock";

/** What floats: a window, what opens from a button, and the field over its chat. Each by marks, never by a class. */
const PIECES: readonly (readonly [Thickness, string])[] = [
	["dialog", "[data-base-ui-portal] :is([role=dialog], [role=alertdialog]):not([data-side])"],
	["menu", "[data-base-ui-portal] [data-side][data-open]:not([role=presentation], [role=tooltip], [aria-hidden])"],
	["field", "[data-transcript] ~ * [data-composer]"],
];
const DOCKS = "[data-transcript] ~ * [data-main-foot]";

/** Chromium alone bends light: the others say they don't, or draw nothing. */
export const canBend = (): boolean => "userAgentData" in navigator || /Chrom(e|ium)\//.test(navigator.userAgent);

/** Larger than this part of the window it is a page, not a piece over one. */
const PAGE = 0.85;

/** Puts the glass on all that floats, now and as it comes. Returns what takes everything away. */
export function placeGlass(worn: Step | "solid"): () => void {
	const root = document.documentElement;
	root.setAttribute(WORN, worn);
	const filters = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	filters.setAttribute("aria-hidden", "true");
	filters.setAttribute(`${WORN}-filters`, "");
	const bends = worn === "lens" && canBend();
	if (bends) document.body.append(filters);
	/** Each piece dressed: its thickness, its filter and the size that one was drawn for. */
	const pieces = new Map<HTMLElement, { readonly thick: Thickness; readonly id: string; size: string }>();
	const docks = new Set<HTMLElement>();
	let count = 0;

	const measure = (node: HTMLElement) => {
		if (docks.has(node)) {
			// On the conversation, where both the list and the dock read it.
			const conversation = node.closest("[data-transcript] ~ *")?.parentElement;
			conversation?.style.setProperty(DOCK, `${node.offsetHeight}px`);
		}
		const piece = pieces.get(node);
		if (piece === undefined) return;
		const { offsetWidth: w, offsetHeight: h } = node;
		const size = `${w} ${h}`;
		if (w === 0 || h === 0 || size === piece.size) return;
		piece.size = size;
		if (w * h > PAGE * innerWidth * innerHeight) {
			drop(node);
			return;
		}
		document.getElementById(piece.id)?.remove();
		filters.insertAdjacentHTML("beforeend", lensFilter(piece.id, w, h, LENSES[piece.thick]));
		node.style.setProperty(LENS, `url(#${piece.id})`);
	};
	const sizes = new ResizeObserver((all) => {
		for (const { target } of all) measure(target as HTMLElement);
	});
	const drop = (node: HTMLElement) => {
		const id = pieces.get(node)?.id;
		if (id !== undefined) document.getElementById(id)?.remove();
		node.style.removeProperty(LENS);
	};
	const look = () => {
		for (const node of [...pieces.keys(), ...docks]) {
			if (node.isConnected) continue;
			sizes.unobserve(node);
			drop(node);
			pieces.delete(node);
			docks.delete(node);
		}
		for (const node of document.querySelectorAll<HTMLElement>(DOCKS)) {
			if (docks.has(node)) continue;
			docks.add(node);
			sizes.observe(node);
			measure(node);
		}
		if (!bends) return;
		for (const [thick, selector] of PIECES)
			for (const node of document.querySelectorAll<HTMLElement>(selector)) {
				if (pieces.has(node)) continue;
				pieces.set(node, { thick, id: `glass-${++count}`, size: "" });
				sizes.observe(node);
				measure(node);
			}
	};
	let asked = 0;
	const changes = new MutationObserver((all) => {
		// An answer being written changes the page at every word: only what brings or takes an element away counts.
		if (asked !== 0 || !all.some(({ addedNodes, removedNodes }) => addedNodes.length + removedNodes.length > 0))
			return;
		asked = requestAnimationFrame(() => {
			asked = 0;
			look();
		});
	});
	look();
	changes.observe(document.body, { childList: true, subtree: true });

	return () => {
		cancelAnimationFrame(asked);
		changes.disconnect();
		sizes.disconnect();
		for (const node of pieces.keys()) drop(node);
		for (const node of docks)
			node.closest<HTMLElement>("[data-transcript] ~ *")?.parentElement?.style.removeProperty(DOCK);
		filters.remove();
		root.removeAttribute(WORN);
	};
}

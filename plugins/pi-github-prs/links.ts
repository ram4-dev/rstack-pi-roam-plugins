// The pull requests a page names, wherever it does: links, and plain text (a person's message, a log, a command's
// output) that has an address or `owner/repo#12`. One listener on the document answers every place, so nothing hangs
// from how a transcript draws, folds or drops its rows. Plain text is never touched, as React owns it: a press asks the
// browser which characters are under it, and the underline is a CSS highlight.

import { type PrRef, parsePrUrl, prsIn } from "./pr-route.ts";

/** What this plugin draws: a link there goes where it says. */
export const OWN = "data-github-prs";
/** Put by whoever draws it on a name that looks like a pull request and is not one (an issue's own number). */
const NOT_ONE = "[data-not-a-pr]";
/** Where a press already does something, or writes. */
const TAKEN =
	'a, button, input, textarea, select, option, label, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="tab"], [role="option"], [role="menuitem"], [role="textbox"]';
const HIGHLIGHT = "ram4-github-prs";
const HOVER = "data-github-prs-hover";
/** The longest name looked for around a press, and the longest text looked through for the underline. */
const NAME_MAX = 400;
const TEXT_MAX = 200_000;

const plain = (event: MouseEvent) =>
	!event.defaultPrevented && event.button === 0 && !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey);

/** The PR `link` leads to, unless it says it is a download or it is this plugin's own. */
export function linkedPr(link: HTMLAnchorElement): PrRef | undefined {
	if (link.hasAttribute("download") || link.closest(`[${OWN}], [contenteditable="true"]`) !== null) return undefined;
	return parsePrUrl(link.href);
}

/**
 * Opens with `open` the PR an ordinary press on the page names. Ctrl, Cmd, Shift, Alt and the middle button keep what
 * the browser does, and so do every other link and control. Answers how to stop.
 */
export function openPrOnClick(document: Document, open: (ref: PrRef, from: Element) => void): () => void {
	const view = document.defaultView;
	if (view === null) return () => {};
	const press = (event: MouseEvent) => {
		if (!plain(event) || !(event.target instanceof view.Element)) return;
		const link = event.target.closest("a[href]");
		const ref = link instanceof view.HTMLAnchorElement ? linkedPr(link) : prAt(document, event, event.target);
		if (ref === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		open(ref, event.target);
	};
	document.addEventListener("click", press, true);
	return () => document.removeEventListener("click", press, true);
}

/** The PR the text under a press names; none while the person selects, or where a press is something else's. */
function prAt(document: Document, { clientX: x, clientY: y }: MouseEvent, target: Element): PrRef | undefined {
	if (target.closest(`${TAKEN}, [${OWN}], ${NOT_ONE}`) !== null) return undefined;
	if (document.getSelection()?.isCollapsed === false) return undefined;
	const caret = caretAt(document, x, y);
	if (caret === undefined || !target.contains(caret.node)) return undefined;
	const word = wordAt(target, caret.node, caret.offset);
	for (const { ref, start, end } of prsIn(word.text)) {
		if (word.at < start || word.at > end) continue;
		// The nearest character may be far from the press (a line's empty end): the name itself must be under it.
		const range = document.createRange();
		const [from, to] = [word.place(start), word.place(end)];
		range.setStart(from.node, from.offset);
		range.setEnd(to.node, to.offset);
		const under = [...range.getClientRects()].some(
			(box) => x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 2 && y <= box.bottom + 2,
		);
		if (under) return ref;
	}
	return undefined;
}

function caretAt(document: Document, x: number, y: number): { node: Text; offset: number } | undefined {
	const position = document.caretPositionFromPoint?.(x, y);
	// Safari and older Chromium have only this one.
	const range = position == null ? document.caretRangeFromPoint?.(x, y) : undefined;
	const [node, offset] = [position?.offsetNode ?? range?.startContainer, position?.offset ?? range?.startOffset];
	return node?.nodeType === 3 && offset !== undefined ? { node: node as Text, offset } : undefined;
}

/**
 * The text around `offset` of `node` up to the spaces at its sides, across the elements inside `within` (colored code
 * cuts an address in several), with where each of its characters is.
 */
export function wordAt(within: Element, node: Text, offset: number) {
	const walker = within.ownerDocument.createTreeWalker(within, 4 | 1, (each) =>
		each.nodeType === 3 || /^(BR|P|LI|DIV|TR|TD|TH|PRE|H\d)$/.test(each.nodeName) ? 1 : 3,
	);
	const parts: { node: Text; from: number; to: number }[] = [{ node, from: 0, to: node.data.length }];
	const before = node.data.slice(0, offset).search(/\S*$/);
	const after = node.data.slice(offset).search(/\s/);
	parts[0]!.from = before;
	if (after !== -1) parts[0]!.to = offset + after;
	let length = node.data.length;
	walker.currentNode = node;
	if (before === 0)
		for (let each = walker.previousNode(); each?.nodeType === 3 && length < NAME_MAX; each = walker.previousNode()) {
			const { data } = each as Text;
			const from = data.search(/\S*$/);
			if (from < data.length) parts.unshift({ node: each as Text, from, to: data.length });
			length += data.length;
			if (from > 0) break;
		}
	walker.currentNode = node;
	if (after === -1)
		for (let each = walker.nextNode(); each?.nodeType === 3 && length < NAME_MAX; each = walker.nextNode()) {
			const { data } = each as Text;
			const end = data.search(/\s/);
			parts.push({ node: each as Text, from: 0, to: end === -1 ? data.length : end });
			length += data.length;
			if (end !== -1) break;
		}
	let at = 0;
	for (const part of parts) {
		if (part.node === node) {
			at += offset - part.from;
			break;
		}
		at += part.to - part.from;
	}
	return {
		text: parts.map((part) => part.node.data.slice(part.from, part.to)).join(""),
		/** Where the press is in `text`. */
		at,
		place(index: number) {
			let left = index;
			for (const part of parts) {
				const size = part.to - part.from;
				if (left <= size) return { node: part.node, offset: part.from + left };
				left -= size;
			}
			const last = parts.at(-1)!;
			return { node: last.node, offset: last.to };
		},
	};
}

/**
 * Underlines the PRs plain text names, where the browser can (`CSS.highlights`; without it a press works the same),
 * and shows the pointer over them. Looks only at what changed, a moment after it did. Answers how to stop.
 */
export function underlinePrs(document: Document): () => void {
	const view = document.defaultView;
	if (view === null || view.CSS?.highlights === undefined || view.Highlight === undefined) return () => {};
	const highlight = new view.Highlight();
	view.CSS.highlights.set(HIGHLIGHT, highlight);
	const known = new Map<Text, Range[]>();
	const changed = new Set<Node>([document.body]);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const forget = (node: Text) => {
		for (const range of known.get(node) ?? []) highlight.delete(range);
		known.delete(node);
	};
	const look = (node: Text) => {
		forget(node);
		const { data, parentElement } = node;
		if (data.length < 5 || data.length > TEXT_MAX || !/#\d|\/pull\/\d/.test(data)) return;
		if (parentElement === null || parentElement.closest(`${TAKEN}, script, style, [${OWN}], ${NOT_ONE}`) !== null)
			return;
		const ranges = prsIn(data).map(({ start, end }) => {
			const range = document.createRange();
			range.setStart(node, start);
			range.setEnd(node, end);
			highlight.add(range);
			return range;
		});
		if (ranges.length > 0) known.set(node, ranges);
	};
	const lookAgain = () => {
		timer = undefined;
		for (const node of [...known.keys()]) if (!node.isConnected) forget(node);
		for (const root of changed) {
			if (!root.isConnected) continue;
			if (root.nodeType === 3) look(root as Text);
			else {
				const walker = document.createTreeWalker(root, 4);
				while (walker.nextNode()) look(walker.currentNode as Text);
			}
		}
		changed.clear();
	};
	const soon = () => {
		timer ??= setTimeout(lookAgain, 250);
	};
	const observer = new view.MutationObserver((records) => {
		for (const { type, target, addedNodes } of records) {
			if (type === "characterData") changed.add(target);
			else for (const node of addedNodes) if (node.nodeType === 1 || node.nodeType === 3) changed.add(node);
		}
		soon();
	});
	observer.observe(document.body, { childList: true, subtree: true, characterData: true });
	soon();

	let frame = 0;
	const hover = (event: MouseEvent) => {
		if (frame !== 0 || (known.size === 0 && !document.documentElement.hasAttribute(HOVER))) return;
		frame = view.requestAnimationFrame(() => {
			frame = 0;
			const target = event.target instanceof view.Element ? event.target : null;
			const over = target !== null && prAt(document, event, target) !== undefined;
			document.documentElement.toggleAttribute(HOVER, over);
		});
	};
	document.addEventListener("mousemove", hover, { passive: true });
	return () => {
		observer.disconnect();
		clearTimeout(timer);
		view.cancelAnimationFrame(frame);
		document.removeEventListener("mousemove", hover);
		document.documentElement.removeAttribute(HOVER);
		// Only ours: the plugin's next version may have put its own already.
		if (view.CSS.highlights.get(HIGHLIGHT) === highlight) view.CSS.highlights.delete(HIGHLIGHT);
	};
}

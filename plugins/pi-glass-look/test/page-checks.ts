// What a browser test asks of a page, as code that runs in it.

/**
 * Every text in view whose contrast with what is painted behind it is under 4.5 (3 where it is large). A piece of glass
 * counts by its tint over the page's ground: over any other color, and over the page's lights, `tokens.test.ts` has it.
 */
export const DIM_TEXTS = `(() => {
	const paint = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
	const known = new Map();
	const rgba = (color) => {
		if (!known.has(color)) {
			paint.clearRect(0, 0, 1, 1);
			paint.fillStyle = color;
			paint.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
			known.set(color, [r, g, b, a / 255]);
		}
		return known.get(color);
	};
	const over = ([r, g, b, a], [x, y, z]) => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
	const light = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	const luminance = ([r, g, b]) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
	const contrast = (a, b) => {
		const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
		return (high + 0.05) / (low + 0.05);
	};
	/** The colors behind an element: more than one where a gradient is. */
	const grounds = (element) => {
		const layers = [];
		for (let at = element; at !== null; at = at.parentElement) {
			const { backgroundColor, backgroundImage, clipPath } = getComputedStyle(at);
			const own = rgba(getComputedStyle(at).getPropertyValue("--glass-face") !== "" && at.style.getPropertyValue("--glass-lens") !== "" ? getComputedStyle(document.querySelector("[data-glass-tint]") ?? at).floodColor : backgroundColor);
			const stops = backgroundImage.startsWith("linear-gradient") ? (backgroundImage.match(/(?:rgba?|oklab|oklch|color)\\([^()]*\\)/g) ?? []).map(rgba) : [];
			if (own[3] > 0) layers.push([own]);
			if (stops.length > 0) layers.push(stops);
			if ([own, ...stops].some((each) => each[3] === 1)) break;
		}
		return layers.reverse().reduce((under, layer) => under.flatMap((each) => layer.map((color) => over(color, each))), [rgba(getComputedStyle(document.documentElement).backgroundColor)]);
	};
	const dim = [];
	const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (texts.nextNode()) {
		const words = texts.currentNode.data.trim();
		const element = texts.currentNode.parentElement;
		if (words === "" || element === null || element.closest("[disabled], [data-disabled], [aria-hidden=true], script, style") !== null) continue;
		if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
		const range = document.createRange();
		range.selectNode(texts.currentNode);
		const box = range.getBoundingClientRect();
		const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
		if (box.width < 2 || box.height < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
		const hit = document.elementFromPoint(x, y);
		if (hit === null || !(element.contains(hit) || hit.contains(element))) continue;
		const style = getComputedStyle(element);
		const size = Number.parseFloat(style.fontSize);
		const least = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
		for (const ground of grounds(element)) {
			const reads = contrast(over(rgba(style.color), ground), ground);
			if (reads < least - 0.01) dim.push(words.slice(0, 40) + ": " + reads.toFixed(2) + " " + style.color + " on " + ground.map(Math.round).slice(0, 3));
		}
	}
	return [...new Set(dim)];
})()`;

/**
 * What can be pressed in view, by its name, and whether a press at its middle reaches it. With a window or a menu open,
 * only what is in it; what a list has scrolled past its edge, or under the field, is not in view.
 */
export const PRESSABLE = `(() => {
	const all = {};
	const seen = {};
	const open = [...document.querySelectorAll("[data-base-ui-portal]")].filter((each) => each.querySelector("[role=dialog], [role=menu]") !== null).at(-1);
	for (const each of document.querySelectorAll("button, a[href], input, [role=textbox], [role=menuitem], [role=tab], [role=combobox], [role=switch]")) {
		const box = each.getBoundingClientRect();
		const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
		if (box.width < 4 || box.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
		if (!each.checkVisibility({ visibilityProperty: true })) continue;
		if (open !== undefined && !open.contains(each)) continue;
		const dock = document.querySelector("[data-main-foot] [data-composer]")?.getBoundingClientRect().top ?? innerHeight;
		let clipped = each.closest("[data-transcript-scroller]") !== null && box.bottom > dock;
		for (let at = each.parentElement; at !== null; at = at.parentElement) {
			if (getComputedStyle(at).overflowY === "visible") continue;
			const edge = at.getBoundingClientRect();
			clipped ||= y < edge.top || y > edge.bottom || x < edge.left || x > edge.right;
		}
		if (clipped) continue;
		const short = each.getAttribute("aria-label") ?? each.textContent.trim().slice(0, 40);
		const name = short + " #" + (seen[short] = (seen[short] ?? 0) + 1);
		const hit = document.elementFromPoint(x, y);
		all[name] = hit !== null && (each.contains(hit) || hit.contains(each) || each.closest("label")?.contains(hit) === true);
	}
	return all;
})()`;

/** How the page is: the root's marks and styles, what hangs from the body, and how each kind of piece looks. */
export const LOOK_OF_PAGE = `(() => {
	const root = document.documentElement;
	const names = ["color", "background-color", "background-image", "border", "border-radius", "font", "letter-spacing", "box-shadow", "backdrop-filter", "padding", "margin", "transition", "scale"];
	const kinds = ["html", "body", "main", "[data-coding-sidebar]", "[data-coding-rail-foot]", "[data-coding-rail] a", "[data-coding-rail] [data-current], [data-coding-rail] :has(> a[data-active])", "[data-coding-splitter]", "[data-pane-tabs]", "[data-pane-tab]", "[role=tab]", "[data-transcript]", "[data-transcript-scroller]", "[data-transcript-scroller] > *", "[data-transcript-markdown] p", "[data-transcript-markdown] table", "[data-transcript-markdown] :not(pre) > code", "[data-code-snippet]", "[data-transcript-user] > div", "[data-main-foot]", "[data-composer]", "[data-composer-field]", "[data-composer-send]", "[data-composer-footer]", "time", "[data-account]", "button[data-hierarchy]"];
	const looks = (style) => names.map((name) => style.getPropertyValue(name)).join(" | ");
	return {
		root: [...root.attributes].map(({ name, value }) => name + "=" + value).sort(),
		body: document.body.children.length,
		glass: document.querySelectorAll("[style*='--glass'], [data-glass], [data-glass-filters]").length,
		pieces: Object.fromEntries(kinds.map((kind) => {
			const each = document.querySelector(kind);
			if (each === null) return [kind, "none"];
			const { x, y, width, height } = each.getBoundingClientRect();
			return [kind, [[x, y, width, height].map(Math.round), ...[null, "::before", "::after"].map((part) => looks(getComputedStyle(each, part)))].join(" || ")];
		})),
	};
})()`;

/**
 * What is crowded in view, a line each. The least air is `least`: between two controls of a row (`beside`), between one
 * row and the next (`between`), from what is lit to the edge of the piece it is in (`edge`), and from its words to its
 * own end (`words`), in px. Nor is one over another, nor cut. A control painted on no ground of its own counts by its box: that is what lights up under
 * the pointer. `touch`: a finger's zone, asked by where a press lands, 0 for a mouse.
 */
export const crowded = (least: {
	readonly beside: number;
	readonly between: number;
	readonly edge: number;
	readonly words: number;
	readonly touch: number;
}): string => `((least) => {
	const CONTROLS = "button, a[href], input:not([type=hidden]), [role=button], [role=tab], [role^=menuitem], [role=option], [role=combobox], [role=switch]";
	const LIT = "[data-active], [data-pressed], [data-highlighted], [aria-pressed=true], [aria-current]:not([aria-current=false]), [aria-selected=true], [data-selected], [data-current]";
	/** A row of tabs is a piece too, though nothing paints it. */
	const BANDS = "[data-pane-tabs], [data-coding-strip], [data-title-bar]";
	const paint = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
	const clear = new Map();
	const isClear = (color) => {
		if (!clear.has(color)) {
			paint.clearRect(0, 0, 1, 1);
			paint.fillStyle = color;
			paint.fillRect(0, 0, 1, 1);
			clear.set(color, paint.getImageData(0, 0, 1, 1).data[3] < 4);
		}
		return clear.get(color);
	};
	const styles = new Map();
	const styleOf = (each) => styles.get(each) ?? (styles.set(each, getComputedStyle(each)), styles.get(each));
	const painted = (each) => {
		// A line over or under a list is no edge of what is in it: a box has sides.
		const { backgroundColor, backgroundImage, borderLeftWidth, borderLeftColor, boxShadow } = styleOf(each);
		return !isClear(backgroundColor) || backgroundImage.includes("gradient") || (borderLeftWidth !== "0px" && !isClear(borderLeftColor)) || boxShadow.includes("inset");
	};
	const named = (each) => {
		const mark = each.getAttributeNames().find((name) => name.startsWith("data-") && !/^data-(active|pressed|hierarchy|semantic|density|variant|side|align|icon|slot|base)/.test(name));
		const words = (each.getAttribute("aria-label") ?? each.textContent).trim().replace(/\\s+/g, " ").slice(0, 24);
		return each.localName + (mark === undefined ? "" : "[" + mark + "]") + " '" + words + "'";
	};
	// Only what is on top: a page under a window isn't what the person sees.
	const open = [...document.querySelectorAll("[data-base-ui-portal]")].filter((each) => [...each.querySelectorAll("[role=dialog], [role=menu], [role=listbox]")].some((window) => window.checkVisibility({ visibilityProperty: true }) && window.getBoundingClientRect().right > 8)).at(-1);
	/** The part of a box the page shows: what a scroller has cut is not judged. */
	const seen = (each) => {
		// A row whose link lies over all of it (a "::after" to its edges) is that link's box.
		const over = getComputedStyle(each, "::after");
		const whole = styleOf(each).position === "static" && over.position === "absolute" && over.content !== "none" && over.inset === "0px" ? (each.offsetParent ?? each) : each;
		const box = whole.getBoundingClientRect();
		if (box.width < 4 || box.height < 4 || !each.checkVisibility({ visibilityProperty: true })) return;
		if (open !== undefined && !open.contains(each)) return;
		for (let at = each.parentElement; at !== null; at = at.parentElement) {
			const { overflowX, overflowY, clipPath } = styleOf(at);
			if (clipPath !== "none") return;
			const edge = at.getBoundingClientRect();
			if (overflowX !== "visible" && (box.left < edge.left - 1 || box.right > edge.right + 1)) return;
			if (overflowY !== "visible" && (box.top < edge.top - 1 || box.bottom > edge.bottom + 1)) return;
		}
		if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) return;
		const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
		return hit !== null && (each.contains(hit) || hit.contains(each)) ? box : undefined;
	};
	const faults = new Set();
	const px = (n) => Math.round(n * 10) / 10;
	const hidden = (each) => {
		for (let at = each; at !== null; at = at.parentElement) if (styleOf(at).opacity === "0") return true;
		return false;
	};
	/** A link in a text, and what a row holds inside its own box, are parts of what is around them. */
	const inline = (each) => styleOf(each).display === "inline" && each.closest("p, li, td, label") !== null;
	const controls = [...document.querySelectorAll(CONTROLS)].filter((each) => !inline(each) && !hidden(each) && each.closest("[data-selectable] [data-transcript-markdown]") === null).map((each) => [each, seen(each)]).filter(([, box]) => box !== undefined);
	for (const [n, [a, A]] of controls.entries())
		for (const [b, B] of controls.slice(n + 1)) {
			if (a.contains(b) || b.contains(a)) continue;
			const across = Math.min(A.right, B.right) - Math.max(A.left, B.left);
			const down = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
			if (across > 1 && down > 1) {
				// One whole inside the other is a row's own button; one half over the other is a mess.
				const inside = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
				const bar = (each) => each.closest("[data-title-bar]") !== null;
				if (bar(a) !== bar(b) || (!inside(A, B) && !inside(B, A))) faults.add("over: " + named(a) + " | " + named(b));
				continue;
			}
			if (down > Math.min(A.height, B.height) / 2 && -across < least.beside - 0.3) faults.add("beside " + px(-across) + ": " + named(a) + " | " + named(b));
			if (across > Math.min(A.width, B.width) / 2 && -down < least.between - 0.3) faults.add("between " + px(-down) + ": " + named(a) + " | " + named(b));
		}
	const lit = new Set([...controls.map(([each]) => each), ...document.querySelectorAll(LIT)]);
	for (const each of lit) {
		if (hidden(each) || !painted(each)) continue;
		const box = seen(each);
		if (box === undefined) continue;
		let around = each.parentElement;
		while (around !== null && !painted(around) && !around.matches(BANDS)) around = around.parentElement;
		const edge = around === null ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : around.getBoundingClientRect();
		const [air, side] = [[box.left - edge.left, "left"], [box.top - edge.top, "top"], [edge.right - box.right, "right"], [edge.bottom - box.bottom, "bottom"]].reduce((x, y) => (y[0] < x[0] ? y : x));
		if (air < least.edge - 0.3) faults.add("edge " + px(air) + " " + side + ": " + named(each) + " in " + (around === null ? "the page" : named(around)));
		const round = Math.min(Number.parseFloat(styleOf(each).borderTopLeftRadius) || 0, box.height / 2);
		const texts = document.createTreeWalker(each, NodeFilter.SHOW_TEXT);
		while (round > 0 && texts.nextNode()) {
			if (texts.currentNode.data.trim() === "" || !texts.currentNode.parentElement.checkVisibility({ visibilityProperty: true })) continue;
			const range = document.createRange();
			range.selectNode(texts.currentNode);
			const whole = range.getBoundingClientRect();
			if (whole.width < 3 || whole.height < 3) continue;
			// A name cut short ends where its box does.
			const words = { left: whole.left, right: whole.right };
			for (let at = texts.currentNode.parentElement; at !== each && at !== null; at = at.parentElement) {
				if (styleOf(at).overflowX === "visible") continue;
				words.left = Math.max(words.left, at.getBoundingClientRect().left);
				words.right = Math.min(words.right, at.getBoundingClientRect().right);
			}
			const room = Math.min(words.left - box.left, box.right - words.right);
			if (room > -1 && room < least.words - 0.3 && box.width > box.height * 1.3) faults.add("words " + px(room) + ": " + named(each));
		}
	}
	for (const [each] of controls)
		if (styleOf(each).overflowX !== "visible" && styleOf(each).textOverflow !== "ellipsis" && each.scrollWidth > each.clientWidth + 1 && !each.matches("input")) faults.add("cut " + each.scrollWidth + " in " + each.clientWidth + ": " + named(each));
	if (least.touch > 0)
		for (const [each, box] of controls) {
			if (each.matches("input, [disabled], [data-disabled]")) continue;
			const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
			const reach = least.touch / 2 - 1;
			const lost = [[-reach, 0], [reach, 0], [0, -reach], [0, reach]].filter(([dx, dy]) => {
				if (x + dx < 0 || y + dy < 0 || x + dx > innerWidth - 2 || y + dy > innerHeight - 2) return false;
				const hit = document.elementFromPoint(x + dx, y + dy);
				return hit === null || !(each.contains(hit) || (hit.matches("label") && hit.contains(each)));
			});
			if (lost.length > 0) faults.add("touch " + px(box.width) + "x" + px(box.height) + ": " + named(each));
		}
	if (document.documentElement.scrollWidth > innerWidth) faults.add("wide: the page is " + document.documentElement.scrollWidth + " in " + innerWidth);
	return [...faults];
})(${JSON.stringify(least)})`;

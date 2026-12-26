// What a browser test asks of a page, as code that runs in it.

/**
 * Every text in view whose contrast with what is painted behind it is under 4.5 (3 where it is large). A piece of glass
 * counts by its tint over the page's ground: over any other color, `tokens.test.ts` has it.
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

/** What can be pressed in view, by its name, and whether a press at its middle reaches it. */
export const PRESSABLE = `(() => {
	const all = {};
	const seen = {};
	for (const each of document.querySelectorAll("button, a[href], input, [role=textbox], [role=menuitem], [role=tab], [role=combobox], [role=switch]")) {
		const box = each.getBoundingClientRect();
		const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
		if (box.width < 4 || box.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
		if (!each.checkVisibility({ visibilityProperty: true })) continue;
		const short = each.getAttribute("aria-label") ?? each.textContent.trim().slice(0, 40);
		const name = short + " #" + (seen[short] = (seen[short] ?? 0) + 1);
		const hit = document.elementFromPoint(x, y);
		all[name] = hit !== null && (each.contains(hit) || hit.contains(each));
	}
	return all;
})()`;

/** How the page is: the root's marks and styles, what hangs from the body, and how a hundred pieces look. */
export const LOOK_OF_PAGE = `(() => {
	const root = document.documentElement;
	const names = ["color", "background-color", "background-image", "border-radius", "font-family", "font-style", "box-shadow", "backdrop-filter", "padding", "margin"];
	const pieces = [...document.querySelectorAll("body *")].filter((each) => each.getClientRects().length > 0 && each.closest("[role=status], [role=tooltip]") === null);
	return {
		root: [...root.attributes].map(({ name, value }) => name + "=" + value).sort(),
		body: document.body.children.length,
		glass: document.querySelectorAll("[style*='--glass'], [data-glass], [data-glass-filters]").length,
		pieces: pieces.filter((_, at) => at % Math.ceil(pieces.length / 150) === 0).map((each) => {
			const style = getComputedStyle(each);
			const { x, y, width, height } = each.getBoundingClientRect();
			return each.tagName + " " + [x, y, width, height].map(Math.round) + " " + names.map((name) => style.getPropertyValue(name)).join(" | ");
		}),
	};
})()`;

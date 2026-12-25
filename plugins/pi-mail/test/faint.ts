/** What finds each text in `where` whose contrast, as drawn, is under 4.5 (WCAG 2.2). */
export const FAINT = (where: string): string => `(() => {
	const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const over = (color, under) => {
		paint.fillStyle = \`rgb(\${under.join(" ")})\`;
		paint.fillRect(0, 0, 1, 1);
		paint.fillStyle = color;
		paint.fillRect(0, 0, 1, 1);
		return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (rgb) => {
		const [r, g, b] = rgb.map((each) => each / 255).map((each) => (each <= 0.04045 ? each / 12.92 : ((each + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const row = document.querySelector(${JSON.stringify(where)});
	return [...row.querySelectorAll("*")]
		.filter((each) => !each.matches(":disabled, :disabled *") && each.checkVisibility({ visibilityProperty: true }) && [...each.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== ""))
		.flatMap((each) => {
			const grounds = [];
			for (let at = each; at !== null; at = at.parentElement) grounds.unshift(getComputedStyle(at).backgroundColor);
			const ground = grounds.reduce((under, color) => over(color, under), [255, 255, 255]);
			const [one, other] = [light(over(getComputedStyle(each).color, ground)), light(ground)].sort((a, b) => b - a);
			const has = (one + 0.05) / (other + 0.05);
			(window.measured ??= []).push([each.textContent, has]);
			return has < 4.5 ? [each.textContent + " " + has.toFixed(2)] : [];
		});
})()`;

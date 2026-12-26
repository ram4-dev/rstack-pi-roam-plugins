export type Rgb = readonly [number, number, number];

const light = (channel: number) => {
	const c = channel / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);

/** WCAG's contrast between two colors: 4.5 is the least for a text. */
export function contrast(one: Rgb, other: Rgb): number {
	const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
	return (high + 0.05) / (low + 0.05);
}

/** `color` at `alpha` over `under`. */
export const over = (color: Rgb, alpha: number, under: Rgb): Rgb => [
	color[0] * alpha + under[0] * (1 - alpha),
	color[1] * alpha + under[1] * (1 - alpha),
	color[2] * alpha + under[2] * (1 - alpha),
];

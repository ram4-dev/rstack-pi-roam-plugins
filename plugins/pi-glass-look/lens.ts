/*
 * The lens of a piece of glass, as one SVG filter for `backdrop-filter: url(#…)` (Chromium alone draws it). It is worked
 * out from the piece's shape: a rounded rectangle whose rim is a quarter of an ellipse, and Snell's law. What is behind
 * bends at the rim and is frosted inside, so what the piece says is read. Text is never filtered: only its backdrop is.
 *
 * Working the map out of the shape, and not stretching a picture, is the idea of shuding/liquid-glass (MIT). The code is
 * our own, with no lines of it.
 */
export type Lens = {
	readonly radius: number;
	/** How wide the rim is, and how many px the picture moves at its edge. */
	readonly bezel: number;
	readonly bend: number;
	/** How much the middle is frosted, in px. */
	readonly frost: number;
	/** How much of the middle's frost and tint there is at the very edge, 0 to 1: less is a clearer rim. */
	readonly veil: number;
};

/** Three thicknesses: the larger the piece, the more it bends and frosts. `radius` is also in `pieces.module.css`. */
export const LENSES = {
	field: { radius: 26, bezel: 18, bend: 34, frost: 10, veil: 0.3 },
	menu: { radius: 20, bezel: 16, bend: 38, frost: 16, veil: 0.4 },
	dialog: { radius: 28, bezel: 22, bend: 44, frost: 22, veil: 0.6 },
} as const satisfies Record<string, Lens>;
export type Thickness = keyof typeof LENSES;

/** Where the page's light comes from: above, to the left. One for every piece. */
const LIGHT = { x: -0.5, y: -0.866 };
/** The light the rim adds of its own, and how much it lights up what is behind it. */
const SHINE = 0.3;
const GATHER = 1.6;
/** How much the rim melts what it bends, in px: a letter seen backwards is noise, a stroke of light is not. */
const SOFT = 2.6;

function bent(t: number): number {
	const x = 1 - Math.min(1, Math.max(0, t));
	const incoming = Math.atan((1.5 * x) / Math.sqrt(Math.max(1 - x * x, 0.0004)));
	const refracted = Math.asin(Math.sin(incoming) / 1.5);
	// It fades out before the flat part, or a line would show there.
	const ease = Math.min(1, x / 0.45);
	return Math.tan(incoming - refracted) * ease * ease * (3 - 2 * ease);
}

/** How much the picture moves, 0 to 1, by how far in from the edge a point is, 0 to 1 of the rim's width. */
const PROFILE = (() => {
	const raw = Array.from({ length: 129 }, (_, at) => bent(at / 128));
	const top = Math.max(...raw);
	return raw.map((each) => each / top);
})();

/** The light at a point of the rim, by where it looks: it comes in at the front and leaves, weaker, at the back. */
function facing(nx: number, ny: number): number {
	const toward = nx * LIGHT.x + ny * LIGHT.y;
	return toward >= 0 ? toward ** 1.5 : 0.62 * (-toward) ** 2.4;
}

type Rim = { readonly inside: number; readonly nx: number; readonly ny: number };

/** How far in from the edge a point of a `w` × `h` piece is, and where the edge nearest to it looks. */
export function rimAt(x: number, y: number, w: number, h: number, radius: number): Rim {
	const r = Math.min(radius, w / 2, h / 2);
	const nearX = Math.min(x, w - x);
	const nearY = Math.min(y, h - y);
	const sideX = x < w - x ? -1 : 1;
	const sideY = y < h - y ? -1 : 1;
	if (nearX < r && nearY < r) {
		const cx = r - nearX;
		const cy = r - nearY;
		const length = Math.hypot(cx, cy) || 1;
		return { inside: r - length, nx: (cx / length) * sideX, ny: (cy / length) * sideY };
	}
	return nearX < nearY ? { inside: nearX, nx: sideX, ny: 0 } : { inside: nearY, nx: 0, ny: sideY };
}

/** The map: red and green say how far the picture moves, blue how much light the rim has. And the middle, as a mask. */
function draw(w: number, h: number, { radius, bezel, veil }: Lens): { readonly map: string; readonly middle: string } {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const paint = canvas.getContext("2d");
	if (paint === null) return { map: "", middle: "" };
	const map = paint.createImageData(w, h);
	const middle = paint.createImageData(w, h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const at = (y * w + x) * 4;
			const { inside, nx, ny } = rimAt(x + 0.5, y + 0.5, w, h, radius);
			const part = Math.min(1, Math.max(0, inside) / bezel);
			const moved = part < 1 ? (PROFILE[Math.round(part * 128)] ?? 0) : 0;
			const line = Math.max(0, 1 - Math.max(0, inside - 0.5) / 1.1);
			const glow = Math.max(0, 1 - (inside * 2) / bezel) ** 2 * 0.3;
			map.data[at] = 128 - nx * moved * 127;
			map.data[at + 1] = 128 - ny * moved * 127;
			map.data[at + 2] = Math.min(1, facing(nx, ny) * (line + glow)) * 255;
			map.data[at + 3] = 255;
			middle.data[at + 3] = (veil + (1 - veil) * part * part * (3 - 2 * part)) * 255;
		}
	}
	paint.putImageData(map, 0, 0);
	const drawn = canvas.toDataURL("image/png");
	paint.putImageData(middle, 0, 0);
	return { map: drawn, middle: canvas.toDataURL("image/png") };
}

/**
 * The filter's markup. The tint is the page's (`--glass-tint`), so it follows the theme by itself. After each blur the
 * color keeps and the alpha goes back to whole: past the piece's edge there is nothing, and it would darken the rim.
 */
export function lensFilter(id: string, width: number, height: number, lens: Lens): string {
	const w = Math.max(2, Math.round(width));
	const h = Math.max(2, Math.round(height));
	const { map, middle } = draw(w, h, lens);
	const box = `x="0" y="0" width="${w}" height="${h}"`;
	const whole = "0 0 0 0 1";
	return `<filter id="${id}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" ${box} color-interpolation-filters="sRGB">
<feImage href="${map}" ${box} preserveAspectRatio="none" result="map"/>
<feImage href="${middle}" ${box} preserveAspectRatio="none" result="middle"/>
<feGaussianBlur in="SourceGraphic" stdDeviation="${SOFT}"/>
<feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 ${whole}" result="soft"/>
<feDisplacementMap in="soft" in2="map" scale="${((lens.bend * 255) / 127).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
<feColorMatrix in="map" values="0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 ${whole}" result="light"/>
<feComposite in="bent" in2="light" operator="arithmetic" k1="${GATHER}" k2="1" k3="${SHINE}" k4="0" result="rim"/>
<feGaussianBlur in="SourceGraphic" stdDeviation="${lens.frost}"/>
<feColorMatrix values="1.4 -0.36 -0.04 0 0 -0.15 1.2 -0.05 0 0 -0.15 -0.36 1.51 0 0 ${whole}" result="frost"/>
<feFlood data-glass-tint="" result="tint"/>
<feMerge><feMergeNode in="frost"/><feMergeNode in="tint"/></feMerge>
<feComposite in2="middle" operator="in" result="body"/>
<feMerge><feMergeNode in="rim"/><feMergeNode in="body"/></feMerge>
</filter>`;
}

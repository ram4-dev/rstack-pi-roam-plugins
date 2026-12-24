// A phone as WhatsApp knows it: the country, then what it wants there. Argentina takes a 9 and loses the 0 and the 15;
// Mexico takes a 1 (https://faq.whatsapp.com/1294841057948784). Shown whole before it is used: a code for another
// number is one the phone refuses.

/** Argentina's area codes of three digits; 11 has two and the rest four. */
const AREAS = new Set(
	"220 221 223 230 236 237 249 260 261 263 264 266 280 291 294 297 298 299 336 341 342 343 345 348 351 353 358 362 364 370 376 379 380 381 383 385 387 388".split(
		" ",
	),
);
const areaOf = (national: string): number => (national.startsWith("11") ? 2 : AREAS.has(national.slice(0, 3)) ? 3 : 4);

export type Phone = {
	/** Its digits, with the country's. */
	readonly digits: string;
	/** The other way an account of that number may be written, where there are two. */
	readonly other?: string;
};

/** `undefined`: something is missing, the country or the area for one. */
export function phoneIn(typed: string): Phone | undefined {
	const whole = /^\s*(\+|00)/.test(typed);
	const digits = typed.replace(/\D/g, "").replace(/^00/, "");
	// As it is said in Argentina, with no country: `011 15 …`, `11 …`.
	if (!whole && (digits.startsWith("0") || (digits.length === 10 && digits.startsWith("11"))))
		return argentine(digits);
	// `15 …` alone lacks its area, and nobody else can guess it.
	if (!whole && digits.length === 10 && digits.startsWith("15")) return undefined;
	if (digits.startsWith("54")) return argentine(digits.slice(2));
	if (digits.startsWith("52")) {
		const national = digits
			.slice(2)
			.replace(/^(044|045|01)/, "")
			.replace(/^1(?=\d{10}$)/, "");
		return national.length === 10 ? { digits: `521${national}`, other: `52${national}` } : undefined;
	}
	if (digits.startsWith("55")) return brazilian(digits.slice(2).replace(/^0/, ""));
	return digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0") ? { digits } : undefined;
}
function argentine(rest: string): Phone | undefined {
	let national = rest
		.replace(/^0/, "")
		.replace(/^9(?=\d{10,})/, "")
		.replace(/^0/, "");
	// The 15 comes after the area, which in some places was one digit longer before.
	const at = [areaOf(national), 4].find((area) => national.slice(area, area + 2) === "15");
	if (national.length === 12 && at !== undefined) national = national.slice(0, at) + national.slice(at + 2);
	return /^[1-3]\d{9}$/.test(national) ? { digits: `549${national}` } : undefined;
}
/** Outside São Paulo, Rio and Espírito Santo (11 to 28) an old account may have no ninth digit. */
function brazilian(rest: string): Phone | undefined {
	const national = /^\d{2}[6-9]\d{7}$/.test(rest) ? `${rest.slice(0, 2)}9${rest.slice(2)}` : rest;
	if (!/^[1-9]\d(9\d{8}|[2-5]\d{7})$/.test(national)) return undefined;
	const short = national.length === 11 && Number(national.slice(0, 2)) > 28;
	return {
		digits: `55${national}`,
		...(short ? { other: `55${national.slice(0, 2)}${national.slice(3)}` } : {}),
	};
}
export function shown(digits: string): string {
	const parts = (text: string, ...sizes: number[]) => {
		const cut: string[] = [];
		for (const size of sizes) {
			cut.push(text.slice(0, size));
			text = text.slice(size);
		}
		return [...cut, text].filter(Boolean).join(" ");
	};
	if (/^549\d{10}$/.test(digits)) {
		const area = areaOf(digits.slice(3));
		return `+${parts(digits, 2, 1, area, 6 - area)}`;
	}
	if (/^521\d{10}$/.test(digits)) return `+${parts(digits, 2, 1, 3, 3)}`;
	if (/^5[25]\d{10,11}$/.test(digits)) return `+${parts(digits, 2, 2, digits.length - 8)}`;
	return `+${digits}`;
}

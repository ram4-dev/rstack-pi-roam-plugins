// A mail's remote pictures, brought by Pi: the person's browser goes nowhere. Whoever sent the mail
// learns that it was opened and Pi's address; no cookie, no referrer, no address of the person's device.

import { ask } from "./network.ts";

const MOST = { count: 80, each: 5 * 1024 * 1024, all: 20 * 1024 * 1024, hops: 5, timeout: 8_000, at: 8 };
/** Pictures only: an SVG is a document. */
const TYPES: readonly (readonly [string, (bytes: Buffer) => boolean])[] = [
	["image/png", (bytes) => bytes.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n"],
	["image/jpeg", (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff],
	["image/gif", (bytes) => /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString("latin1"))],
	[
		"image/webp",
		(bytes) =>
			bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP",
	],
	["image/avif", (bytes) => /^ftypavi[fs]$/.test(bytes.subarray(4, 12).toString("latin1"))],
];

async function picture(address: string): Promise<string | undefined> {
	let url = new URL(address);
	for (let hop = 0; hop <= MOST.hops; hop += 1) {
		if (url.protocol === "http:") url.protocol = "https:";
		const { status, location, body } = await ask({
			...{ url, max: MOST.each, timeout: MOST.timeout },
			headers: { accept: "image/png,image/jpeg,image/gif,image/webp,image/avif", "user-agent": "Mozilla/5.0" },
		});
		if (status >= 300 && status < 400 && location !== undefined) {
			url = new URL(location, url);
			continue;
		}
		// By what it is, not by what it says it is.
		const type = status === 200 ? TYPES.find(([, is]) => is(body))?.[0] : undefined;
		return type === undefined ? undefined : `data:${type};base64,${body.toString("base64")}`;
	}
	return undefined;
}

export async function picturesOf(addresses: Iterable<string>): Promise<ReadonlyMap<string, string>> {
	const left = [...new Set(addresses)].slice(0, MOST.count);
	const found = new Map<string, string>();
	let size = 0;
	const worker = async () => {
		for (let next = left.shift(); next !== undefined && size < MOST.all; next = left.shift()) {
			const data = await picture(next).catch(() => undefined);
			if (data === undefined) continue;
			size += data.length;
			found.set(next, data);
		}
	};
	await Promise.all(Array.from({ length: MOST.at }, worker));
	return found;
}

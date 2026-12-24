// The icon library and the emojis, each read from its text at its first use and kept: only the server holds them.

import { collieIcon, collieIn, EMOJI } from "./avatar.ts";
import type { Icon, LibraryIcon } from "./contract.ts";
import { EMOJIS } from "./emoji/emojis.ts";
import { LUCIDE } from "./lucide/icons.ts";

let icons: ReadonlyMap<string, LibraryIcon> | undefined;
let faces: ReadonlyMap<string, LibraryIcon> | undefined;

/** Every icon by its name, in the names' order. */
export function library(): ReadonlyMap<string, LibraryIcon> {
	icons ??= new Map(
		// The file's own shape (scripts/icons.mjs); the contract checks each icon as it goes out.
		(JSON.parse(LUCIDE) as [string, string, [LibraryIcon["nodes"][number]["tag"], Record<string, string>][]][]).map(
			([name, words, nodes]) => [name, { name, words, nodes: nodes.map(([tag, attrs]) => ({ tag, attrs })) }],
		),
	);
	return icons;
}

/** Every emoji by its icon's name (`emoji:🐶`), in the order keyboards have them. */
export function emojis(): ReadonlyMap<string, LibraryIcon> {
	faces ??= new Map(
		(JSON.parse(EMOJIS) as [string, string][]).map(([emoji, words]) => {
			const name = `${EMOJI}${emoji}`;
			return [name, { name, words, nodes: [] }];
		}),
	);
	return faces;
}

/** The icon called `name`: of the library, an emoji or a collie over a colour; `undefined`: there is none. */
export function iconNamed(name: string): Icon | undefined {
	const collie = collieIn(name);
	if (collie !== undefined) return collieIcon(collie);
	const found = library().get(name) ?? emojis().get(name);
	return found === undefined ? undefined : { name: found.name, nodes: found.nodes };
}

// The icon library, read from its text at its first use and kept: only the server holds it.

import type { LibraryIcon } from "./contract.ts";
import { LUCIDE } from "./lucide/icons.ts";

let icons: ReadonlyMap<string, LibraryIcon> | undefined;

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

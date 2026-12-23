// Where a request's turn runs, from what its messages say and where the session's conversations work now.
import type { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import type { Message } from "@earendil-works/pi-roam/v1/worker";

/** The line the environments plugin writes for the agent: "Tools run on <machine>, in <folder>.". */
export function sectionOf(messages: readonly Message[]): string | undefined {
	let section: string | null | undefined;
	for (const message of messages)
		if (message.role === "system" && message.sections?.machine !== undefined) section = message.sections.machine;
	return section?.replace(/<\/?machine>/g, "").trim();
}

/** The session's own conversation, the first of its harness. */
const MAIN = "1" as ConversationKey;

/**
 * The location `messages` were written for, among where the conversations work now. Machines are told apart by name; a
 * folder that fits two of them, and no name that settles it, is refused. A request that says nothing of a machine (a
 * title, a summary) runs where the main conversation works.
 */
export function locationFor(
	messages: readonly Message[],
	locations: Readonly<Record<ConversationKey, Location>>,
	nameOf: (machine: string) => string | undefined,
	needsFolder: boolean,
): Location {
	const all = Object.values(locations) as Location[];
	const section = sectionOf(messages);
	const isLine = section?.startsWith("Tools run on ") === true;
	if (!isLine && !needsFolder) {
		const main = locations[MAIN] ?? all[0];
		if (main !== undefined) return main;
	}
	if (isLine) {
		const exact = distinct(all.filter(({ machine, folder }) => section === `Tools run on ${nameOf(machine)}, in ${folder}.`));
		if (exact.length === 1) return exact[0]!;
		const byFolder = distinct(all.filter(({ folder }) => section!.endsWith(`, in ${folder}.`)));
		// A name not known yet can't settle it, but one machine alone needs none.
		if (exact.length === 0 && byFolder.length === 1 && nameOf(byFolder[0]!.machine) === undefined) return byFolder[0]!;
		if (exact.length > 1 || byFolder.length > 1)
			throw new Error("This session works in the same folder on more than one machine, and which one this turn is for isn't clear: choose again where it works.");
	}
	throw new Error("This needs a folder to work in: choose where this session works.");
}

function distinct(locations: readonly Location[]): readonly Location[] {
	return [...new Map(locations.map((each) => [`${each.machine}\n${each.folder}`, each])).values()];
}

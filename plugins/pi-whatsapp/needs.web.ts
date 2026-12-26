// What a service gives the Inbox besides its rows (source.web.ts): what of its own needs the person, and the ways into
// its section. With them it needs no entry of its own in the bar, whatever happens to it. Its answer may bring them; one
// of before doesn't, and the Inbox says what it can. Apart from `source.web.ts`, which services that only tell things
// copy too: Mail and WhatsApp keep a copy of this one.

import type { SourceAnswer } from "./source.web.ts";

export type SourceNeed = {
	readonly id: string;
	/** Which of its accounts; `""`: it has one, or it is of none. */
	readonly who: string;
	/** What happened, in plain words. */
	readonly says: string;
	/** What puts it right, by its name: done here, or a place to go. It fails with words for the person. */
	readonly fix: { readonly label: string; readonly href?: string; readonly run?: () => Promise<unknown> };
	/** It tries again by itself: told, and in no number. */
	readonly quiet?: true;
};
export type SourcePlace = { readonly id: string; readonly name: string; readonly href: string };
export type AnswerWithNeeds = SourceAnswer & {
	readonly needs?: readonly SourceNeed[];
	readonly places?: readonly SourcePlace[];
};

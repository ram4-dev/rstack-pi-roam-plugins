// What a message can be said to be: one of these, and nothing else. Each is also its reason, in words of ours, so nothing
// a stranger writes is ever repeated as a reason.

/** `important`: it needs the person's attention. What it means is told to the model, as it is here. */
export const LABELS = {
	broken: {
		important: true,
		means: "something real of theirs is down, failing, blocked, suspended, full or damaged: a site, a server, a sale, a home",
	},
	security: { important: true, means: "a real warning about their account, card, access or data" },
	money: { important: true, means: "a payment or a charge of theirs that failed, is held or isn't recognized" },
	due: { important: true, means: "something real ends, changes or must be done today or tomorrow" },
	emergency: { important: true, means: "somebody is hurt, ill, in danger, locked out or needs them right now" },
	question: { important: true, means: "a person asks them something and waits for the answer" },
	request: {
		important: true,
		means: "a person or a procedure asks them to do, send, sign, review, confirm or decide something concrete",
	},
	confirmation: {
		important: false,
		means: "something went well, was received, paid, solved or arrived; nothing to do",
	},
	news: { important: false, means: "useful to know; nothing is asked and nothing is lost if it is read tomorrow" },
	chatter: {
		important: false,
		means: "talk, jokes, greetings, thanks, reactions, opinions, or a group talking among themselves",
	},
	ad: { important: false, means: "advertising, newsletters, surveys, social networks, sales by somebody unknown" },
	scam: { important: false, means: "a prize, a loan, a job or a threat from somebody unknown to get money or data" },
} as const satisfies Record<string, { readonly important: boolean; readonly means: string }>;
export type Label = keyof typeof LABELS;
/** Said by us alone: it reads like a threat, but whoever sends it had written before. It isn't hidden, nor vouched for. */
export type Said = Label | "careful";
export const isImportant = (said: Said): boolean => said === "careful" || LABELS[said].important;
export const isLabel = (word: string): word is Label => Object.hasOwn(LABELS, word);

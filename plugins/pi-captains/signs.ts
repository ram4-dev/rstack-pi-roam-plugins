// Whether a session of the flock that has work still shows signs of it, from what Pi says alone, and how its collie is
// told that it doesn't. Plain data, decided in one place.

import type { SessionId } from "@earendil-works/pi-roam/v1";

/** What Pi says of a session: its conversations at work, and its process. */
export type Known = {
	/** When it was last given work, if it hasn't reported since. */
	readonly given: number | null;
	/** Those at work: since when, their newest entry, and what they do. */
	readonly busy: readonly {
		readonly startedAt: number;
		readonly lastAt: number;
		readonly step: "thinking" | "tools" | "compacting" | "working";
		readonly tools: readonly string[];
	}[];
	/** `none`: Pi runs no process for it. */
	readonly process: "up" | "none" | "failed";
	readonly why: string;
};
/** `down`: it has work and no process; `still`: at work with nothing new; `quiet`: it stopped and never reported. */
export type NoSign = { readonly kind: "down" | "still" | "quiet"; readonly last: number };

/** Its newest sign, as Pi has it. */
export const lastOf = ({ given, busy }: Known): number =>
	Math.max(given ?? 0, ...busy.flatMap(({ startedAt, lastAt }) => [startedAt, lastAt]));

/** What is wrong with it at `now`; `after`: how long without anything new is too long; `ranFor`: for how much of the
 * time since then the server ran, as its own stops are no silence of the session. */
export function noSign(
	known: Known,
	now: number,
	after: number,
	ranFor: (from: number) => number = (from) => now - from,
): NoSign | undefined {
	const last = lastOf(known);
	const { busy, process, given } = known;
	// With nothing to do Pi runs no process, and a fallen one keeps nobody waiting.
	if (busy.length === 0 && given === null) return undefined;
	if (process === "failed" || (process === "none" && busy.length > 0)) return { kind: "down", last };
	if (ranFor(last) < after) return undefined;
	if (busy.length === 0) return { kind: "quiet", last };
	// A command may run for hours and say nothing until it ends: Pi can't tell a long one from a stuck one.
	return busy.some(({ step }) => step === "tools") ? undefined : { kind: "still", last };
}

const minutes = (ms: number) => {
	const all = Math.max(1, Math.round(ms / 60_000));
	return all < 120 ? `${all} min` : `${Math.round(all / 60)} h`;
};

export type Unseen = {
	readonly session: SessionId;
	readonly name: string;
	readonly sign: NoSign;
	readonly known: Known;
	/** What was done about it, in place of what is said of its sign. */
	readonly did?: Did | undefined;
};
/** `was`: how it fell, as `fellText` said it then. */
export type Did =
	| { readonly kind: "goesOn" | "fellAgain"; readonly was: string }
	/** Its process runs, and it answered nothing for a long while. */
	| { readonly kind: "unopened"; readonly was: string; readonly why: string }
	/** It was told that it could not be opened, and it answers. */
	| { readonly kind: "opened" }
	/** It fell again within the hour of being started again: left as it is. */
	| { readonly kind: "left" };

const isGood = (did: Did | undefined) => did?.kind === "goesOn" || did?.kind === "opened";

const doingOf = ({ busy }: Known) =>
	busy.map(({ step, tools }) => (step === "tools" ? `running ${tools.join(", ")}` : step)).join("; ");

/** How a session's process fell, kept for the message that tells what came of starting it again. */
export function fellText(known: Known): string {
	const doing = doingOf(known);
	return `its process went down${known.why === "" ? "" : ` (${known.why})`}${doing === "" ? "" : ` while it was at work (${doing})`}`;
}

const NEW_SESSION =
	"go on in a new session, with what this one last reported (`list_crew`) and left in its folder in the brief";

/** One message for all of them. */
export function noSignText(all: readonly Unseen[], now: number): string {
	const lines = all.map(({ session, name, sign, known, did }) => {
		const doing = doingOf(known);
		const what = {
			down:
				`its process is down${known.why === "" ? "" : ` (${known.why})`}, so it does nothing` +
				(doing === "" ? "" : `, though Pi still shows it as working (${doing})`),
			still: `it is at work (${doing}) with nothing new, and no command running`,
			quiet: "it isn't at work, and sent no report of what you gave it",
		}[sign.kind];
		const last = `Last sign: ${new Date(sign.last).toISOString()}, ${minutes(now - sign.last)} ago.`;
		const done = {
			goesOn: `. It was started again, and ${known.busy.length > 0 ? "goes on with its work" : "has ended its work since"}`,
			fellAgain: ". It was started again once, and is down again: it is left so",
			unopened: `. It was started again, and has not answered in 15 minutes${did?.kind === "unopened" && did.why !== "" ? ` (${did.why})` : ""}`,
			opened: "",
			left: ". It had been started again less than an hour before, so this time it is left so",
		};
		const said =
			did === undefined
				? what
				: did.kind === "opened"
					? "you were told that it did not answer. It was only slow: it answers now, so go on with it and not with a new one"
					: `${did.kind === "left" ? "its process went down again" : did.was}${done[did.kind]}`;
		return `- ${JSON.stringify(name)} (session ${session}): ${said}. ${last}`;
	});
	return [
		all.length === 1
			? "No signs from a session of your flock that has work:"
			: `No signs from ${all.length} sessions of your flock that have work:`,
		...lines,
		all.every(({ did }) => isGood(did))
			? "You are told once, and need do nothing."
			: "You are told once. `read_crew({ session })` shows what it last said, and starts a process that is down: its work goes on where it was. Else tell it, stop it or release it." +
				(all.some(({ did }) => did !== undefined && !isGood(did))
					? ` If it can't be started, ${NEW_SESSION}.`
					: ""),
	].join("\n");
}

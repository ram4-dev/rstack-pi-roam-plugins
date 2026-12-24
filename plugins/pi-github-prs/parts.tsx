// What the panel is made of, on Pi's own components: its buttons by what they do, a state as an icon in its color, and
// texts people wrote.
import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, type ButtonProps } from "@earendil-works/elanor-react";
import {
	CallSplitIcon,
	CheckIcon,
	CloseIcon,
	DraftIcon,
	HistoryIcon,
	PublishedWithChangesIcon,
	StopCircleIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { ComponentType, ReactNode } from "react";
import styles from "./panel.module.css";

/**
 * `main`: the one thing a view is for. `go`: it goes ahead (a merge, an approval). `plain`: another thing to do.
 * `quiet`: a way out, or something small. `drop`: it throws something away.
 */
const ACTS = {
	main: { hierarchy: "primary", semantic: "neutral" },
	go: { hierarchy: "primary", semantic: "positive" },
	stop: { hierarchy: "primary", semantic: "negative" },
	plain: { hierarchy: "secondary", semantic: "neutral" },
	quiet: { hierarchy: "tertiary", semantic: "neutral" },
	drop: { hierarchy: "tertiary", semantic: "negative" },
} as const;

export function Act({ act, ...props }: ButtonProps & { readonly act: keyof typeof ACTS }) {
	return <Button {...ACTS[act]} {...props} />;
}

/** A link that looks like what it is beside: a button. */
export function ActLink({ act, href, children }: { act: keyof typeof ACTS; href: string; children: ReactNode }) {
	return (
		<Button
			{...ACTS[act]}
			nativeButton={false}
			render={
				<a href={href} target="_blank" rel="noopener noreferrer">
					{children}
				</a>
			}
		/>
	);
}

export type Tone = "good" | "bad" | "pending" | "accent" | "neutral";

export function toneOf(status: string): Tone {
	switch (status.toLowerCase().replaceAll(" ", "_")) {
		case "open":
		case "success":
		case "passed":
		case "added":
			return "good";
		case "merged":
		case "renamed":
			return "accent";
		case "failure":
		case "failed":
		case "error":
		case "timed_out":
		case "action_required":
		case "startup_failure":
		case "closed":
		case "removed":
			return "bad";
		case "pending":
		case "queued":
		case "in_progress":
		case "waiting":
		case "requested":
		case "expected":
			return "pending";
		default:
			return "neutral";
	}
}

const BY_STATE: Readonly<Record<string, ComponentType<{ size?: number }>>> = {
	open: CallSplitIcon,
	draft: DraftIcon,
	merged: PublishedWithChangesIcon,
	closed: StopCircleIcon,
};
const BY_TONE: Readonly<Record<Tone, ComponentType<{ size?: number }>>> = {
	good: CheckIcon,
	bad: CloseIcon,
	pending: HistoryIcon,
	accent: CheckIcon,
	neutral: () => <span className={styles.dot} />,
};

/** GitHub's words for a state are in lower case; alone in its place it is a name. */
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** A state's icon in its color; the words beside it say it. */
export function StateIcon({ tone, state }: { tone: Tone; state?: string | undefined }) {
	const Icon = (state !== undefined && BY_STATE[state]) || BY_TONE[tone];
	return (
		<span aria-hidden className={styles.stateIcon} data-tone={tone}>
			<Icon size={16} />
		</span>
	);
}

/** A task's box shows what the text says: ticking it here would change nothing on GitHub. */
const TASKS = { ticked: new Map<number, boolean>(), onChange: () => {} };

/** A text of GitHub, anyone's: no HTML of its own runs, and pictures show as links, so nothing is fetched. */
export function Prose({ text }: { text: string }) {
	return (
		<div className={styles.prose}>
			<Markdown components={imageLinks} tasks={TASKS} text={text} />
		</div>
	);
}

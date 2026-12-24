// The state of an issue as a mark: its shape says it without its color, and its color is the interface's own.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./captains.module.css";
import type { GithubStatus } from "./github-contract.ts";
import { messages } from "./messages.ts";

export type Tone = "neutral" | "information" | "positive" | "warning" | "negative";

export const TONES = {
	blocked: "warning",
	failed: "negative",
	review: "information",
	doing: "information",
	ready: "neutral",
	todo: "neutral",
	done: "positive",
} as const satisfies Record<GithubStatus, Tone>;

/** What a panel shows together, what needs a person first. */
export const GROUPS = [
	{ group: "attention", statuses: ["blocked", "failed", "review"] },
	{ group: "underway", statuses: ["doing"] },
	{ group: "next", statuses: ["ready", "todo"] },
	{ group: "closed", statuses: ["done"] },
] as const satisfies readonly { group: string; statuses: readonly GithubStatus[] }[];

/** A circle that fills as the work goes on; full with a sign once it stops for someone or ends. */
const DRAWN: Readonly<Record<GithubStatus, React.ReactNode>> = {
	todo: <circle cx="8" cy="8" r="6" />,
	ready: <circle cx="8" cy="8" r="6" strokeDasharray="2.4 2.31" />,
	doing: (
		<>
			<circle cx="8" cy="8" r="6" />
			<path className={styles.markFill} d="M8 4.6a3.4 3.4 0 0 1 0 6.8z" />
		</>
	),
	review: (
		<>
			<circle cx="8" cy="8" r="6" />
			<path className={styles.markFill} d="M8 8V4.6A3.4 3.4 0 1 1 4.6 8z" />
		</>
	),
	blocked: (
		<>
			<circle className={styles.markFull} cx="8" cy="8" r="6" />
			<path className={styles.markSign} d="M8 4.8v3.6M8 11v.1" />
		</>
	),
	failed: (
		<>
			<circle className={styles.markFull} cx="8" cy="8" r="6" />
			<path className={styles.markSign} d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" />
		</>
	),
	done: (
		<>
			<circle className={styles.markFull} cx="8" cy="8" r="6" />
			<path className={styles.markSign} d="M5.3 8.2l1.9 1.9 3.6-4" />
		</>
	),
};

/** The mark; `named` where no word beside it says the state. */
export function StatusMark({ status, named = false }: { readonly status: GithubStatus; readonly named?: boolean }) {
	const { t } = useMessages(messages);
	return (
		<svg
			aria-hidden={named ? undefined : true}
			aria-label={named ? t(status) : undefined}
			className={styles.mark}
			data-issue-mark={status}
			data-tone={TONES[status]}
			role={named ? "img" : undefined}
			viewBox="0 0 16 16"
		>
			{DRAWN[status]}
		</svg>
	);
}

/** The state in a word, in its color. */
export function StatusWord({ status }: { readonly status: GithubStatus }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.status} data-captain-issue-status={status} data-tone={TONES[status]}>
			<StatusMark status={status} />
			{t(status)}
		</span>
	);
}

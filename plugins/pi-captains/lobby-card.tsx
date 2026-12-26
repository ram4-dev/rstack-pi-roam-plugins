// Who is chosen in the Lobby, in words: a sheep, with its state, role, issue and last report; or a collie, and its flock.
// It only tells, and links to each session. What the logbook says is read only here, of the one that is open.

import { Button, ButtonLink, IconButton } from "@earendil-works/elanor-react";
import { type EpochMs, sessionOf } from "@earendil-works/pi-roam/v1";
import { CloseIcon, ErrorLine, useAction, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, type RefCallback, useId } from "react";
import { CaptainView } from "./contract.ts";
import { shortRef } from "./crew-list.tsx";
import { captainRoute, LIST } from "./issue-route.ts";
import styles from "./lobby.module.css";
import type { LobbyFlock, LobbySheep } from "./lobby-feeds.tsx";
import { UNKNOWN } from "./lobby-moves.ts";
import { FlockFace, FlockState, Unread } from "./lobby-strip.tsx";
import { messages } from "./messages.ts";
import drawn from "./sheep.module.css";
import { issueOn } from "./sheep.ts";
import { useLogbook } from "./use-logbook.ts";

export type Chosen = { readonly flock: LobbyFlock; readonly sheep: LobbySheep | undefined };

type Props = {
	readonly chosen: Chosen;
	/** Its sheep the field leaves out. */
	readonly notDrawn: number;
	/** Of the field, the one away from who is chosen. */
	readonly side: "left" | "right";
	readonly onClose: () => void;
	readonly ref: RefCallback<HTMLElement>;
};

export function LobbyCard({ chosen: { flock, sheep }, notDrawn, side, onClose, ref }: Props) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const title = useId();
	const of = sheep ?? flock;
	return (
		<aside
			aria-labelledby={title}
			className={styles.card}
			data-lobby-card={of.id}
			data-side={side}
			ref={ref}
			tabIndex={-1}
		>
			<header className={styles.cardHead}>
				{sheep === undefined ? <FlockFace flock={flock} /> : <SheepFace sheep={sheep} />}
				<div className={styles.cardTitle}>
					<h3 id={title}>{of.name}</h3>
					{sheep === undefined ? <FlockState flock={flock} /> : <SheepState sheep={sheep} />}
				</div>
				<IconButton aria-label={t("closeIssue")} data-lobby-close="" hierarchy="tertiary" onClick={onClose}>
					<CloseIcon />
				</IconButton>
			</header>
			<div className={styles.cardBody}>
				{sheep === undefined ? <Flock flock={flock} notDrawn={notDrawn} /> : <Notes flock={flock} sheep={sheep} />}
			</div>
			<footer className={styles.cardFoot}>
				<ButtonLink
					data-lobby-open={of.id}
					hierarchy="primary"
					href={links.href({ kind: "workspace", workspace: of.id })}
				>
					{t(sheep === undefined ? "openChat" : "openSession")}
				</ButtonLink>
			</footer>
		</aside>
	);
}

const SheepFace = ({ sheep: { look = UNKNOWN } }: { readonly sheep: LobbySheep }) => (
	<span aria-hidden="true" className={drawn.sheep} data-sheep={look} />
);

function SheepState({ sheep: { look, says, unread }, id }: { readonly sheep: LobbySheep; readonly id?: string }) {
	return (
		<span className={styles.state} data-tone={look === "campana" ? "waits" : look === "negra" ? "failed" : undefined}>
			<span id={id}>{says}</span>
			{unread ? <Unread /> : null}
		</span>
	);
}

const NOTES = ["book", "tracker"] as const;

/** What the logbook says of a sheep, as the collie's Flock tab does. */
function Notes({ flock, sheep }: { readonly flock: LobbyFlock; readonly sheep: LobbySheep }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const logbook = useLogbook(flock.id, NOTES);
	if (logbook.kind === "loading") return null;
	const { book, tracker } = logbook.kind === "ready" ? logbook.held.data : {};
	const session = sessionOf(sheep.id);
	const issue = book && tracker ? issueOn(session, book, tracker) : undefined;
	const report = book?.reports.findLast((each) => each.session === session);
	return (
		<dl className={styles.notes}>
			<Note says={t("captain")}>{flock.name}</Note>
			{sheep.role === null ? null : <Note says={t("role")}>{t(`role_${sheep.role}`)}</Note>}
			{issue === undefined || tracker === undefined ? null : (
				<Note says={t("issueOn")}>
					<a
						data-lobby-issue=""
						href={links.href(
							{ kind: "workspace", workspace: flock.id },
							{ kind: "view", view: CaptainView, piece: captainRoute.format({ ...LIST, issue }) },
						)}
					>
						{shortRef(issue, tracker.repos.length)}
					</a>
				</Note>
			)}
			{book === undefined ? null : (
				<Note says={t("reported")}>
					{report === undefined ? t("notReported") : <TimeAgo at={report.at as EpochMs} />}
				</Note>
			)}
		</dl>
	);
}

const Note = ({ says, children }: { readonly says: string; readonly children: ReactNode }) => (
	<div>
		<dt>{says}</dt>
		<dd>{children}</dd>
	</div>
);

function Flock({ flock, notDrawn }: { readonly flock: LobbyFlock; readonly notDrawn: number }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const { sheep, more } = flock;
	const ids = useId();
	return (
		<div className={styles.flock}>
			<h4>{t("itsFlock")}</h4>
			{sheep.length === 0 ? <p className={styles.quiet}>{t("noCrewTitle")}</p> : null}
			<ul>
				{sheep.map((each) => (
					<li data-lobby-sheep={each.look ?? "unknown"} key={each.id}>
						<SheepFace sheep={each} />
						<span className={styles.sheepBody}>
							<a
								aria-describedby={`${ids}-${each.id}`}
								href={links.href({ kind: "workspace", workspace: each.id })}
							>
								{each.name}
							</a>
							<SheepState id={`${ids}-${each.id}`} sheep={each} />
						</span>
					</li>
				))}
			</ul>
			{notDrawn === 0 ? null : <p className={styles.quiet}>{t("notDrawn", notDrawn)}</p>}
			{more === undefined ? null : (
				<Button data-lobby-more="" hierarchy="tertiary" onClick={() => action.run(more)} pending={action.pending}>
					{t("more")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}

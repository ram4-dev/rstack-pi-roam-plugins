// What a message plugin shows of agents, drawn here once for all of them: the button that hands a conversation over, who
// reads it and what waits in it, and everything together.

import { Button, IconButton, Tooltip } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AddIcon, SmartToyIcon, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import styles from "./access.module.css";
import { ReaderChat } from "./chat.tsx";
import { DraftCard } from "./drafts.tsx";
import { useElsewhere } from "./elsewhere.ts";
import type { AgentParts, Of, Writes } from "./mail.web.ts";
import { messages } from "./messages.ts";
import { OpenSheet } from "./open-sheet.tsx";
import { useAccess } from "./use-access.ts";

function Hand({ workspace, ...of }: Of) {
	const { t } = useMessages(messages);
	const access = useAccess(workspace);
	const sheet = useSheet();
	if (access === undefined) return null;
	return (
		<>
			<Tooltip.Root>
				<Tooltip.Trigger
					render={
						<IconButton
							aria-label={t("hand")}
							data-access-hand=""
							hierarchy="tertiary"
							onClick={() => sheet.open("agent-access")}
						>
							<SmartToyIcon />
						</IconButton>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner>
						<Tooltip.Popup>{t("hand")}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
			{sheet.isOpen("agent-access") ? (
				<OpenSheet access={access} of={of} onClose={sheet.close} workspace={workspace} />
			) : null}
		</>
	);
}

function Waiting({ workspace, source, scope, onWrite }: Writes) {
	const access = useAccess(workspace);
	if (access === undefined) return null;
	const here = (each: { readonly source: string; readonly scope: string } | undefined) =>
		each?.source === source && each.scope === scope;
	const readers = access.desk.readers.filter(({ scopes, ended }) => !ended && scopes.some(here));
	const drafts = access.desk.drafts.filter((draft) => here(draft.scope));
	if (readers.length + drafts.length === 0) return null;
	return (
		<div className={styles.waiting} data-access-waiting="">
			{readers.map((reader) => (
				<ReaderChat access={access} key={reader.id} reader={reader} whole={false} workspace={workspace} />
			))}
			{drafts.map((draft) => (
				<DraftCard
					can={access.can}
					draft={draft}
					key={draft.id}
					{...(onWrite === undefined ? {} : { onWrite })}
					answers={access.answers.find((each) => each.draft === draft.id)?.message}
				/>
			))}
		</div>
	);
}

function Overview({
	workspace,
	onOpen,
}: {
	readonly workspace: WorkspaceId;
	readonly onOpen?: (source: string, scope: string, name: string) => void;
}) {
	const { t } = useMessages(messages);
	const access = useAccess(workspace);
	const sheet = useSheet();
	if (access === undefined) return null;
	const { drafts, readers } = access.desk;
	return (
		<div className={styles.overview} data-access-overview="">
			<section className={styles.group}>
				<h3 className={styles.heading}>{t("waiting")}</h3>
				{drafts.length === 0 ? <p className={styles.muted}>{t("noDrafts")}</p> : null}
				{drafts.map((draft) => {
					const { scope } = draft;
					return (
						<div className={styles.one} key={draft.id}>
							{scope === undefined ? null : onOpen === undefined || !scope.scope.startsWith("thread:") ? (
								<span className={styles.muted}>{`${scope.account} · ${scope.name}`}</span>
							) : (
								<button
									className={styles.go}
									onClick={() => onOpen(scope.source, scope.scope, scope.name)}
									type="button"
								>{`${scope.account} · ${scope.name}`}</button>
							)}
							<DraftCard can={access.can} draft={draft} />
						</div>
					);
				})}
			</section>
			<section className={styles.group}>
				<div className={styles.bar}>
					<h3 className={styles.heading}>{t("reading")}</h3>
					<Button data-access-let-in="" hierarchy="secondary" onClick={() => sheet.open("agent-access")}>
						<AddIcon />
						{t("letIn")}
					</Button>
				</div>
				{readers.length === 0 ? <p className={styles.muted}>{t("noReading")}</p> : null}
				{readers.map((reader) => (
					<ReaderChat access={access} key={reader.id} reader={reader} whole workspace={workspace} />
				))}
			</section>
			{sheet.isOpen("agent-access") ? (
				<OpenSheet access={access} onClose={sheet.close} workspace={workspace} />
			) : null}
		</div>
	);
}

/** Drafts that wait, and answers nobody saw. */
function Count({ workspace, look }: { readonly workspace: WorkspaceId; readonly look: "count" | "sign" }) {
	const { t } = useMessages(messages);
	const desk = useAccess(workspace)?.desk;
	/** The Inbox has each of them: not twice in the bar. */
	const elsewhere = useElsewhere();
	const count = (desk?.drafts.length ?? 0) + (desk?.readers.filter(({ unseen }) => unseen > 0).length ?? 0);
	if (count === 0 || (look === "sign" && elsewhere)) return null;
	return (
		<span
			aria-label={t("draftsCount", count)}
			className={look === "sign" ? styles.sign : styles.count}
			data-access-count={count}
			role="img"
			title={t("draftsCount", count)}
		>
			{look === "sign" ? "!" : count}
		</span>
	);
}

export const PARTS: AgentParts = { Hand, Waiting, Overview, Count };
/** Told apart by its mark, so the bar can leave it out (`access.module.css`). */
export const AccessIcon = () => <SmartToyIcon data-access-icon="" />;
export { Overview };

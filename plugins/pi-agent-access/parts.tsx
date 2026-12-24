// What a message plugin shows of agents, drawn here once for all of them: the button that hands a conversation over, who
// reads it and what waits in it, and everything together.

import { Button, IconButton, Tooltip } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ErrorLine,
	SmartToyIcon,
	useAction,
	useLinks,
	useMessages,
	useSheet,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import styles from "./access.module.css";
import type { Access } from "./contract.ts";
import { DraftCard } from "./drafts.tsx";
import type { AgentParts, Of } from "./mail.web.ts";
import { messages } from "./messages.ts";
import { OpenSheet } from "./open-sheet.tsx";
import { type Mine, useAccess } from "./use-access.ts";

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

function Waiting({ workspace, source, scope }: Of) {
	const access = useAccess(workspace);
	if (access === undefined) return null;
	const here = (each: { readonly source: string; readonly scope: string } | undefined) =>
		each?.source === source && each.scope === scope;
	const readers = access.mine.accesses.filter(({ scopes }) => scopes.some(here));
	const drafts = access.mine.drafts.filter((draft) => here(draft.scope));
	if (readers.length + drafts.length === 0) return null;
	return (
		<div className={styles.waiting} data-access-waiting="">
			{readers.map((reader) => (
				<Reader access={reader} can={access.can} key={reader.id} />
			))}
			{drafts.map((draft) => (
				<DraftCard can={access.can} draft={draft} key={draft.id} />
			))}
		</div>
	);
}

/** Who reads a conversation, beside what stops it. */
function Reader({ access, can }: { readonly access: Access; readonly can: Mine["can"] }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.reader}>
			<VisibilityIcon />
			<span className={styles.cutName}>{t("readBy", access.captain)}</span>
			<OpenLink access={access} />
			<Cut access={access} can={can} />
		</div>
	);
}

function OpenLink({ access }: { readonly access: Access }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<a
			className={styles.link}
			data-access-open=""
			href={links.href({ kind: "workspace", workspace: access.session })}
		>
			{t("open")}
		</a>
	);
}

function Cut({ access, can }: { readonly access: Access; readonly can: Mine["can"] }) {
	const { t } = useMessages(messages);
	const action = useAction();
	return (
		<>
			<Button
				aria-label={t("cutOf", access.name)}
				data-access-cut={access.name}
				density="compact"
				hierarchy="secondary"
				onClick={() => void action.run(async (ctx) => void (await can.cut({ access: access.id }, ctx)))}
				pending={action.pending}
			>
				{t("cut")}
			</Button>
			<ErrorLine text={action.error} />
		</>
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
	const { drafts, accesses } = access.mine;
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
				{accesses.length === 0 ? <p className={styles.muted}>{t("noReading")}</p> : null}
				{accesses.map((each) => (
					<div className={styles.access} data-access-row={each.name} key={each.id}>
						<span className={styles.name}>{each.name}</span>
						<div className={styles.acts}>
							<OpenLink access={each} />
							<Cut access={each} can={access.can} />
						</div>
						<div className={styles.scopes}>
							{each.scopes.map(({ source, scope, name, account }) => (
								<span className={styles.chip} key={`${source} ${scope}`}>{`${account} · ${name}`}</span>
							))}
						</div>
						<span className={styles.muted}>
							{`${each.once ? t("once") : each.until === 0 ? t("forever") : t("until", each.until)} · ${t("lastRead", each.read)}`}
						</span>
					</div>
				))}
			</section>
			{sheet.isOpen("agent-access") ? (
				<OpenSheet access={access} onClose={sheet.close} workspace={workspace} />
			) : null}
		</div>
	);
}

function Count({ workspace, look }: { readonly workspace: WorkspaceId; readonly look: "count" | "sign" }) {
	const { t } = useMessages(messages);
	const count = useAccess(workspace)?.mine.drafts.length ?? 0;
	if (count === 0) return null;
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

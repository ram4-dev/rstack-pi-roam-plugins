// One automation: when, what, for whom, its next runs and its last ones, and what a person may do with it.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	ActionRow,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	type ThingViewProps,
	useAction,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import styles from "./automations.module.css";
import type { AutomationKind, Run } from "./contract.ts";
import { messages } from "./messages.ts";
import { Prose } from "./prose.tsx";
import { OwnerName } from "./rows.tsx";

type Props = Pick<ThingViewProps<typeof AutomationKind, readonly ["card", "name"]>, "held"> & {
	readonly onEdit?: () => void;
	readonly onRemove?: (() => void) | undefined;
};

export const STATE = {
	waiting: "waiting",
	starting: "starting",
	running: "running",
	done: "done",
	failed: "failed",
	stopped: "stoppedRun",
	skipped: "skipped",
	missed: "missedRun",
} as const;

export function AutomationDetail({ held, onEdit, onRemove }: Props) {
	const { t } = useMessages(messages);
	const { card, name } = held.data;
	const { when, act, state, note, next, runs, owner, missed, overlap } = card;
	const edit = held.can.edit;
	const action = useAction(edit);
	return (
		<div className={styles.detail} data-automation="">
			<div className={styles.detailHead}>
				<h3 className={styles.detailName}>{name}</h3>
				{edit === undefined || onEdit === undefined ? null : (
					<IconButton
						aria-label={t("edit")}
						data-automation-edit=""
						hierarchy="tertiary"
						onClick={onEdit}
						title={t("edit")}
					>
						<EditIcon />
					</IconButton>
				)}
			</div>
			<p className={styles.words}>{t("when", JSON.stringify(when))}</p>
			{state === "stopped" ? (
				<output className={styles.problem}>{`${t("stopped")}. ${t("note", note)}`}</output>
			) : null}
			<RowList>
				<SwitchRow
					checked={state === "on"}
					disabled={edit === undefined || action.pending}
					label={t(state === "on" ? "on" : "paused")}
					{...(edit === undefined
						? {}
						: { onChange: (on: boolean) => void action.run((ctx) => edit.setOn({ on }, ctx)) })}
				/>
			</RowList>
			{edit === undefined ? null : (
				<Button
					data-automation-try=""
					hierarchy="secondary"
					onClick={() => action.run((ctx) => edit.tryNow({}, ctx))}
					pending={action.pending}
				>
					{t("tryNow")}
				</Button>
			)}
			<ErrorLine text={action.error} />
			<div>
				<RowHeading>{t("nextThree")}</RowHeading>
				{next.length === 0 ? <RowNote>{t(state === "on" ? "noNext" : "paused")}</RowNote> : null}
				<ol className={styles.next}>
					{next.map((at) => (
						<li key={at}>{t("at", at, when.zone)}</li>
					))}
				</ol>
				<RowNote>{when.zone}</RowNote>
			</div>
			<div>
				<RowHeading>{t("history")}</RowHeading>
				{runs.length === 0 ? <RowNote>{t("noRuns")}</RowNote> : null}
				<ul className={styles.runs}>
					{runs.map((run) => (
						<RunItem key={run.id} run={run} zone={when.zone} />
					))}
				</ul>
			</div>
			<div>
				<RowHeading>{t("what")}</RowHeading>
				<RowNote>{act.kind === "message" ? t("sends", act.toName) : t("opens", act.name)}</RowNote>
				<blockquote className={styles.quote}>{act.kind === "message" ? act.text : act.brief}</blockquote>
				<RowList>
					<ValueRow label={t("runsAs")} value={<OwnerName owner={owner} />} />
					<ValueRow description={t(missed === "once" ? "missedOnce" : "missedSkip")} label={t("missed")} />
					<ValueRow description={t(overlap === "skip" ? "overlapSkip" : "overlapWait")} label={t("overlap")} />
				</RowList>
			</div>
			{onRemove === undefined || edit === undefined ? null : (
				<RowList>
					<ActionRow
						danger
						data={{ "data-automation-remove": "" }}
						Icon={DeleteIcon}
						label={t("remove")}
						onChoose={onRemove}
					/>
				</RowList>
			)}
		</div>
	);
}

function RunItem({ run, zone }: { readonly run: Run; readonly zone: string }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { due, at, state, note, text, session } = run;
	const shown = at ?? due;
	const late = due !== null && at !== null && at - due > 60_000;
	return (
		<li className={styles.run} data-automation-run={state}>
			<div className={styles.runHead}>
				<span>{shown === null ? null : t("at", shown, zone)}</span>
				<span className={state === "failed" ? styles.bad : styles.muted}>{t(STATE[state])}</span>
			</div>
			{due === null ? <span className={styles.muted}>{t("tried")}</span> : null}
			{late ? <span className={styles.muted}>{t("late", due, zone)}</span> : null}
			{note === "" ? null : <span className={styles.muted}>{t("note", note)}</span>}
			{text === "" ? null : <Prose text={text} />}
			{session === null ? null : (
				<a className={styles.link} href={links.href({ kind: "workspace", workspace: session })}>
					{t("openSession")}
				</a>
			)}
		</li>
	);
}

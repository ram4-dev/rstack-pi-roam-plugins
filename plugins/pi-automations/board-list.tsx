// The first tab: every automation at or below this place, the soonest first, and the ones that won't run again folded
// below them.

import { Button, IconButton, Notice } from "@earendil-works/elanor-react";
import { type Context, type ThingId, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ConfirmSheet,
	ErrorLine,
	KeyboardArrowDownIcon,
	NotAvailable,
	type PagedHold,
	useAction,
	useHost,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId, useState } from "react";
import styles from "./automations.module.css";
import { type AutomationId, AutomationKind, type Desk } from "./contract.ts";
import { PauseIcon, PlayIcon, ResumeIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { isFinished, NextLine, OwnerName, type Row, RunMark, summaryOf } from "./rows.tsx";

/** What a person may do for all of Pi; `undefined` for who may not. */
export type DeskEdit =
	| {
			readonly pauseAll: (args: { on: boolean }, ctx: Context) => Promise<unknown>;
			readonly confirmHere: (args: Record<never, never>, ctx: Context) => Promise<unknown>;
	  }
	| undefined;

type Removed = (things: readonly ThingId[]) => void;

export function BoardList({
	list,
	desk,
	edit,
	onNew,
	onOpen,
	onRemoved,
}: {
	readonly list: PagedHold<Row>;
	readonly desk: Desk;
	readonly edit: DeskEdit;
	/** `undefined`: this person makes none here. */
	readonly onNew: (() => void) | undefined;
	readonly onOpen: (row: Row) => void;
	readonly onRemoved: Removed;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [confirming, setConfirming] = useState(false);
	const { allPaused, held: copy } = desk;
	const all = list.kind === "ready" ? list.rows : [];
	const finished = all.filter(isFinished);
	return (
		<div className={styles.main} data-automations-list="">
			<div className={styles.bar}>
				{edit === undefined || all.length === 0 ? null : (
					<Button
						data-automations-pause=""
						hierarchy="tertiary"
						onClick={() => action.run((ctx) => edit.pauseAll({ on: !allPaused }, ctx))}
						pending={action.pending}
					>
						{t(allPaused ? "resumeAll" : "pauseAll")}
					</Button>
				)}
				{onNew === undefined ? null : (
					<Button data-automations-add="" onClick={onNew}>
						<AddIcon />
						{t("newAutomation")}
					</Button>
				)}
			</div>
			{copy ? (
				<Notice.Root data-automations-held="" live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("held")}</Notice.Title>
					{edit === undefined ? null : (
						<Notice.Actions>
							<Notice.Action onClick={() => setConfirming(true)}>{t("confirmHere")}</Notice.Action>
						</Notice.Actions>
					)}
				</Notice.Root>
			) : null}
			{confirming && edit !== undefined ? (
				<ConfirmSheet
					act={t("confirmHere")}
					onClose={() => setConfirming(false)}
					onConfirm={(ctx) => edit.confirmHere({}, ctx)}
					text={t("heldDetail")}
					title={t("confirmTitle")}
				/>
			) : null}
			{allPaused ? (
				<output className={styles.problem} data-automations-off="">
					{t("allPaused")}
				</output>
			) : null}
			<ErrorLine text={action.error} />
			{list.kind === "failed" ? <ErrorLine text={list.error} /> : null}
			{list.kind === "unavailable" ? <NotAvailable /> : null}
			{list.kind === "ready" && all.length === 0 ? <p className={styles.empty}>{t("empty")}</p> : null}
			<ul className={styles.list} data-off={copy || allPaused ? "" : undefined}>
				{all
					.filter((row) => !isFinished(row))
					.map((row) => (
						<BoardRow key={row.row} onOpen={() => onOpen(row)} row={row} />
					))}
			</ul>
			{finished.length === 0 ? null : <Finished onOpen={onOpen} onRemoved={onRemoved} rows={finished} />}
			{list.kind === "ready" && list.moreAfter ? (
				<Button hierarchy="tertiary" onClick={() => action.run(list.more)}>
					{t("more")}
				</Button>
			) : null}
		</div>
	);
}

/** Those that won't run again, folded, with a way to be rid of them all. */
function Finished({
	rows,
	onOpen,
	onRemoved,
}: {
	readonly rows: readonly Row[];
	readonly onOpen: (row: Row) => void;
	readonly onRemoved: Removed;
}) {
	const { t } = useMessages(messages);
	const host = useHost();
	const id = useId();
	const [open, setOpen] = useState(false);
	const [removing, setRemoving] = useState(false);
	const removeAll = (context: Context) =>
		host.root(async (ctx) => {
			const refused: string[] = [];
			const gone: ThingId[] = [];
			for (const { row, name, parent } of rows) {
				const move = withTicks(await ctx.get(Workspace, { workspace: parent }), "move");
				if (move === undefined) refused.push(name);
				else {
					await move.removeThing({ thing: row }, ctx);
					gone.push(row);
				}
			}
			onRemoved(gone);
			if (refused.length > 0) throw new Error(t("notRemoved", refused.join(", ")));
		}, context);
	return (
		<section data-automations-finished={open ? "open" : "folded"}>
			<div className={styles.finishedHead}>
				<Button
					aria-controls={id}
					aria-expanded={open}
					data-automations-finished-fold=""
					hierarchy="tertiary"
					onClick={() => setOpen(!open)}
				>
					<span className={styles.fold} data-open={open ? "" : undefined}>
						<KeyboardArrowDownIcon />
					</span>
					{t("finished", rows.length)}
				</Button>
				{open ? (
					<Button data-automations-finished-remove="" hierarchy="tertiary" onClick={() => setRemoving(true)}>
						{t("removeFinished")}
					</Button>
				) : null}
			</div>
			<ul className={styles.list} hidden={!open} id={id}>
				{open ? rows.map((row) => <BoardRow key={row.row} onOpen={() => onOpen(row)} row={row} />) : null}
			</ul>
			{removing ? (
				<ConfirmSheet
					act={t("remove")}
					danger
					onClose={() => setRemoving(false)}
					onConfirm={removeAll}
					text={t("removeText")}
					title={t("removeFinishedTitle", rows.length)}
				/>
			) : null}
		</section>
	);
}

function BoardRow({ row, onOpen }: { readonly row: Row; readonly onOpen: () => void }) {
	const { t } = useMessages(messages);
	const summary = summaryOf(row);
	const host = useHost();
	const action = useAction();
	const on = summary?.state === "on";
	/** Asked of the automation itself, without opening it. */
	const ask = (what: "try" | "switch") =>
		action.run((context) =>
			host.root(async (ctx) => {
				const ref = await ctx.get(AutomationKind.contract, {
					workspace: row.parent,
					thing: row.row as AutomationId,
				});
				const edit = withTicks(ref, "edit");
				if (edit === undefined) throw new Error(t("lookOnly"));
				await (what === "try" ? edit.tryNow({}, ctx) : edit.setOn({ on: !on }, ctx));
			}, context),
		);
	const act = (label: string, key: string, icon: ReactNode, run: () => void) => (
		<IconButton
			aria-label={`${label}: ${row.name}`}
			data-automations-row-act={key}
			disabled={action.pending}
			hierarchy="tertiary"
			onClick={run}
			title={label}
		>
			{icon}
		</IconButton>
	);
	return (
		<li className={styles.item}>
			<button className={styles.row} data-automations-row={row.name} onClick={onOpen} type="button">
				<span className={styles.rowName}>{row.name}</span>
				{summary === null ? null : (
					<>
						<span className={styles.rowNext}>
							<NextLine summary={summary} />
						</span>
						<span className={styles.rowWhen}>{t("when", JSON.stringify(summary.when))}</span>
						<span className={styles.rowOwner}>
							<OwnerName owner={summary.owner} />
							{summary.last === undefined || summary.last === "done" ? null : <RunMark state={summary.last} />}
						</span>
					</>
				)}
			</button>
			{summary === null ? null : (
				<div className={styles.rowActs}>
					{act(t("tryNow"), "try", <PlayIcon />, () => ask("try"))}
					{act(t(on ? "pause" : "resume"), "pause", on ? <PauseIcon /> : <ResumeIcon />, () => ask("switch"))}
				</div>
			)}
			<ErrorLine text={action.error} />
		</li>
	);
}

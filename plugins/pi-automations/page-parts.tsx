// What an automation shows outside its section: its message in a session's transcript, its note in the Inbox, and the
// desk's Settings.

import { Button, Stack } from "@earendil-works/elanor-react";
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	PickRow,
	type RequestFormProps,
	RowHeading,
	RowList,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { EntryRendererProps } from "@earendil-works/pi-roam/v1/web/transcript";
import styles from "./automations.module.css";
import { boardRoute } from "./board-route.ts";
import { type AutomationRunData, type DeskKind, LEAST_MINUTES } from "./contract.ts";
import { messages } from "./messages.ts";
import { Prose } from "./prose.tsx";
import { useDesk } from "./rows.tsx";

/** The section's address for one automation, seen from its own place; `undefined` while the desk isn't known. */
function useSection(place: WorkspaceId, thing: ThingId): string | undefined {
	const links = useLinks();
	const desk = useDesk(place);
	if (desk === undefined) return undefined;
	const piece = boardRoute.format({ kind: "one", place, thing, edit: false });
	return links.href({ kind: "thing", workspace: place, thing: desk }, { kind: "piece", piece });
}

/** A run's message, under the automation's name, which the transcript writes. */
export function RunBody({ entry }: EntryRendererProps<AutomationRunData>) {
	return (
		<p className={styles.message} data-automation-message={entry.data.run}>
			{entry.data.text}
		</p>
	);
}

const WHAT = {
	done: "toldDone",
	failed: "toldFailed",
	stopped: "toldStopped",
	paused: "toldPaused",
	waiting: "toldWaiting",
} as const;
type ToldInput = {
	readonly automation: ThingId;
	readonly place: WorkspaceId;
	readonly name: string;
	readonly what: keyof typeof WHAT;
	readonly note: string;
	readonly text: string;
	readonly session: WorkspaceId | null;
};

export function ToldLine({ input }: { readonly input: ToldInput }) {
	const { t } = useMessages(messages);
	return `${input.name}: ${t(WHAT[input.what])}`;
}

export function ToldForm({ input, canAnswer, pending, answer }: RequestFormProps<ToldInput, { seen: true }>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { automation, place, what, note, text, session } = input;
	const section = useSection(place, automation);
	return (
		<Stack align="stretch" data-automation-told={what} gap="small">
			<span>
				{t(WHAT[what])} {what === "waiting" ? null : t("note", note)}
			</span>
			{text === "" ? null : <Prose text={note === "room" || note === "stopped" ? t("roomReason", text) : text} />}
			<div className={styles.links}>
				{section === undefined ? null : (
					<a className={styles.link} href={section}>
						{t("openAutomation")}
					</a>
				)}
				{session === null ? null : (
					<a className={styles.link} href={links.href({ kind: "workspace", workspace: session })}>
						{t("openSession")}
					</a>
				)}
			</div>
			{canAnswer ? (
				<Button
					data-automation-seen=""
					hierarchy="secondary"
					onClick={() => void answer({ seen: true })}
					pending={pending}
				>
					{t("seen")}
				</Button>
			) : null}
		</Stack>
	);
}

const MINUTES = [LEAST_MINUTES, 10, 15, 30, 60];
const FAILURES = [1, 2, 3, 5, 10];

export function DeskSettings({ held, readOnly }: ThingSettingsProps<typeof DeskKind, readonly ["desk"]>) {
	const { t } = useMessages(messages);
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(edit);
	const { minMinutes, maxFailures } = held.data.desk;
	const options = (values: readonly number[], now: number, words: (value: number) => string) =>
		[...new Set([...values, now])]
			.sort((a, b) => a - b)
			.map((value) => ({ value: String(value), label: words(value) }));
	return (
		<div data-automations-settings="">
			<RowHeading>{t("limits")}</RowHeading>
			<RowList>
				<PickRow
					description={t("minMinutesHint")}
					label={t("minMinutes")}
					options={options(MINUTES, minMinutes, (value) => t("minutesOf", value))}
					value={String(minMinutes)}
					{...(edit === undefined
						? {}
						: {
								onPick: (value: string) =>
									void action.run((ctx) => edit.setLimits({ minMinutes: Number(value) }, ctx)),
							})}
				/>
				<PickRow
					label={t("maxFailures")}
					options={options(FAILURES, maxFailures, String)}
					value={String(maxFailures)}
					{...(edit === undefined
						? {}
						: {
								onPick: (value: string) =>
									void action.run((ctx) => edit.setLimits({ maxFailures: Number(value) }, ctx)),
							})}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}

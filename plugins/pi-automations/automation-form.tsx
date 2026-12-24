// Makes an automation or changes one. The words and the next three runs follow what is typed.

import {
	Button,
	Dropdown,
	Field,
	Input,
	SearchableDropdown,
	SegmentedControl,
	TextArea,
} from "@earendil-works/elanor-react";
import type { Context, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	SwitchRow,
	type ThingViewProps,
	useAction,
	useMakeIn,
	useMessages,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, useState } from "react";
import styles from "./automations.module.css";
import { CaptainPlace } from "./captains.ts";
import { AutomationKind, type Card, type Plan, Targets } from "./contract.ts";
import { type Draft, type Times, UNITS, type Unit } from "./draft.ts";
import { messages } from "./messages.ts";
import { nextRuns, parseCron, shortestGap, type When, wallOf } from "./schedule.ts";

const KINDS = ["weekly", "every", "once", "cron"] as const;
const ZONES = [...new Set(["America/Argentina/Buenos_Aires", "UTC", ...Intl.supportedValuesOf("timeZone")])];
const two = (n: number) => String(n).padStart(2, "0");

type Held = ThingViewProps<typeof AutomationKind, readonly ["card", "name"]>["held"];

function draftOf(name: string, card: Card | undefined): Draft {
	const act = card?.act;
	return {
		name,
		times: timesOf(card?.when),
		kind: act?.kind ?? "message",
		to: act?.kind === "message" ? { id: act.to, name: act.toName } : null,
		text: act?.kind === "message" ? act.text : "",
		session: act?.kind === "session" ? act.name : "",
		brief: act?.kind === "session" ? act.brief : "",
		missed: card?.missed ?? "once",
		overlap: card?.overlap ?? "skip",
		tell: card?.tell ?? false,
	};
}

function timesOf(when: When | undefined): Times {
	const zone = when?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
	const tomorrow = wallOf(Date.now() + 86_400_000, zone);
	const times: Times = {
		kind: when?.kind ?? "weekly",
		zone,
		date: `${tomorrow.y}-${two(tomorrow.mo)}-${two(tomorrow.d)}`,
		time: "09:00",
		days: [1, 2, 3, 4, 5],
		count: "2",
		unit: "hours",
		from: Math.floor(Date.now() / 60_000) * 60_000,
		expression: "0 9 * * 1-5",
	};
	switch (when?.kind) {
		case undefined:
			return times;
		case "once": {
			const [date, time] = when.at.split("T") as [string, string];
			return { ...times, date, time };
		}
		case "every": {
			const unit = when.minutes % 1440 === 0 ? "days" : when.minutes % 60 === 0 ? "hours" : "minutes";
			return { ...times, unit, count: String(when.minutes / UNITS[unit]), from: when.from };
		}
		case "weekly":
			return { ...times, days: when.days, time: when.time };
		case "cron":
			return { ...times, expression: when.expression };
	}
}

function whenOf({ kind, zone, date, time, days, count, unit, from, expression }: Times): When | undefined {
	switch (kind) {
		case "once":
			return date === "" || time === "" ? undefined : { kind, at: `${date}T${time}`, zone };
		case "every": {
			const minutes = Number(count) * UNITS[unit];
			return Number.isInteger(minutes) && minutes > 0 ? { kind, minutes, from, zone } : undefined;
		}
		case "weekly":
			return days.length === 0 || time === "" ? undefined : { kind, days: [...days], time, zone };
		case "cron":
			return parseCron(expression) === undefined ? undefined : { kind, expression: expression.trim(), zone };
	}
}

export function AutomationForm({
	workspace,
	held,
	draft,
	onDraft,
	minMinutes,
	onDone,
	onCancel,
	onRename,
}: {
	readonly workspace: WorkspaceId;
	readonly held?: Held;
	/** What was typed and not saved, kept by the page; `null`: nothing. */
	readonly draft: Draft | null;
	readonly onDraft: (draft: Draft | null) => void;
	readonly onDone: (thing: ThingId) => void;
	readonly onCancel: () => void;
	readonly minMinutes: number;
	/** Renames the one being changed; none: this person may not. */
	readonly onRename?: ((name: string, ctx: Context) => Promise<unknown>) | undefined;
}) {
	const { t } = useMessages(messages);
	const card = held?.data.card;
	const [saved] = useState(() => draftOf(held?.data.name ?? "", card));
	const { name, times, kind, to, text, session, brief, missed, overlap, tell } = draft ?? saved;
	const edited = (part: Partial<Draft>) => {
		const next = { ...(draft ?? saved), ...part };
		// Back as it was: nothing to lose.
		onDraft(JSON.stringify(next) === JSON.stringify(saved) ? null : next);
	};
	const change = (part: Partial<Times>) => edited({ times: { ...times, ...part } });
	const makeIn = useMakeIn();
	const action = useAction(held?.can.edit);
	const targets = useSelection(Targets, { workspace });
	const rows = targets.kind === "ready" ? targets.rows : [];
	const captains = new Map(rows.filter((row) => row.kind === CaptainPlace.name).map((row) => [row.row, row.name]));
	const options = [...rows]
		// A captain's own session goes by its place.
		.filter((row) => captains.get(row.parent) !== row.name)
		.sort((a, b) => Number(b.kind === CaptainPlace.name) - Number(a.kind === CaptainPlace.name))
		.map((row) => ({ value: row.row as string, label: captains.has(row.row) ? t("captain", row.name) : row.name }));
	const when = whenOf(times);
	const next = when === undefined ? [] : nextRuns(when, Date.now(), 3);
	const often = when !== undefined && shortestGap(when) < minMinutes;
	const plan: Plan | undefined =
		when === undefined || next.length === 0 || often
			? undefined
			: kind === "message"
				? to === null || text.trim() === ""
					? undefined
					: { when, act: { kind, to: to.id, toName: to.name, text }, missed, overlap, tell }
				: session.trim() === "" || brief.trim() === ""
					? undefined
					: { when, act: { kind, name: session.trim(), brief }, missed, overlap, tell };
	const save = async (event: FormEvent) => {
		event.preventDefault();
		if (plan === undefined || name.trim() === "") return;
		const edit = held?.can.edit;
		if (edit === undefined) {
			const made = await action.run((ctx) =>
				makeIn(workspace, AutomationKind, { name: name.trim(), input: plan }, ctx),
			);
			if (made.kind !== "done") return;
			onDraft(null);
			onDone(made.value.thing);
			return;
		}
		const changed = await action.run(async (ctx) => {
			await edit.change(plan, ctx);
			if (onRename !== undefined && name.trim() !== held?.data.name) await onRename(name.trim(), ctx);
		});
		if (changed.kind !== "done") return;
		onDraft(null);
		onDone("" as ThingId);
	};
	return (
		<form className={styles.form} data-automation-form="" onSubmit={save}>
			<Field.Root className={styles.field}>
				<Field.Label>{t("name")}</Field.Label>
				<Input
					data-automation-name=""
					disabled={held !== undefined && onRename === undefined}
					onValueChange={(value: string) => edited({ name: value })}
					placeholder={t("nameExample")}
					value={name}
				/>
			</Field.Root>

			<fieldset className={styles.group}>
				<legend className={styles.legend}>{t("whenLabel")}</legend>
				<SegmentedControl.Root
					aria-label={t("whenLabel")}
					className={styles.kinds}
					onValueChange={([next]) => {
						if (next !== undefined) change({ kind: next });
					}}
					value={[times.kind]}
				>
					{KINDS.map((each) => (
						<SegmentedControl.Item data-automation-kind={each} key={each} value={each}>
							{t(each)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
				{times.kind === "weekly" ? (
					<fieldset aria-label={t("days")} className={styles.days}>
						{[1, 2, 3, 4, 5, 6, 7].map((day) => (
							<button
								aria-pressed={times.days.includes(day)}
								className={styles.day}
								key={day}
								onClick={() =>
									change({
										days: times.days.includes(day)
											? times.days.filter((each) => each !== day)
											: [...times.days, day].sort((a, b) => a - b),
									})
								}
								type="button"
							>
								{t("day", day)}
							</button>
						))}
					</fieldset>
				) : null}
				<div className={styles.line}>
					{times.kind === "once" ? (
						<label className={styles.native}>
							{t("date")}
							<input onChange={(event) => change({ date: event.target.value })} type="date" value={times.date} />
						</label>
					) : null}
					{times.kind === "once" || times.kind === "weekly" ? (
						<label className={styles.native}>
							{t("time")}
							<input
								data-automation-time=""
								onChange={(event) => change({ time: event.target.value })}
								type="time"
								value={times.time}
							/>
						</label>
					) : null}
					{times.kind === "every" ? (
						<>
							<label className={styles.native}>
								{t("each")}
								<input
									inputMode="numeric"
									min={1}
									onChange={(event) => change({ count: event.target.value })}
									type="number"
									value={times.count}
								/>
							</label>
							<UnitList onChange={(unit) => change({ unit })} value={times.unit} />
						</>
					) : null}
				</div>
				{times.kind === "cron" ? (
					<Field.Root className={styles.field}>
						<Field.Label>{t("cronField")}</Field.Label>
						<Input
							autoCapitalize="off"
							autoComplete="off"
							data-automation-cron=""
							onValueChange={(value: string) => change({ expression: value })}
							spellCheck={false}
							value={times.expression}
						/>
						<Field.Description>{t("cronHint")}</Field.Description>
					</Field.Root>
				) : null}
				<ZoneList onChange={(zone) => change({ zone })} value={times.zone} />
				<output className={styles.preview} data-automation-preview="">
					<strong>
						{t("when", JSON.stringify(when ?? { kind: "cron", expression: times.expression, zone: times.zone }))}
					</strong>
					{often ? <span className={styles.bad}>{t("tooOften", minMinutes)}</span> : null}
					{when !== undefined && next.length === 0 ? <span className={styles.bad}>{t("noneLeft")}</span> : null}
					{next.map((at) => (
						<span key={at}>{t("at", at, times.zone)}</span>
					))}
				</output>
			</fieldset>

			<fieldset className={styles.group}>
				<legend className={styles.legend}>{t("what")}</legend>
				<SegmentedControl.Root
					aria-label={t("what")}
					className={styles.kinds}
					onValueChange={([next]) => {
						if (next !== undefined) edited({ kind: next });
					}}
					value={[kind]}
				>
					<SegmentedControl.Item value="message">{t("message")}</SegmentedControl.Item>
					<SegmentedControl.Item value="session">{t("session")}</SegmentedControl.Item>
				</SegmentedControl.Root>
				{kind === "message" ? (
					<>
						<RowList>
							<PickRow
								data={{ "data-automation-to": to?.id ?? "" }}
								label={t("to")}
								onPick={(picked) => {
									const row = rows.find((each) => each.row === picked);
									if (row !== undefined)
										edited({
											to: {
												id: row.row,
												name: options.find(({ value }) => value === picked)?.label ?? row.name,
											},
										});
								}}
								options={options}
								placeholder={to?.name ?? t("choose")}
								value={(to?.id ?? "") as string}
							/>
						</RowList>
						<Field.Root className={styles.field}>
							<Field.Label>{t("text")}</Field.Label>
							<TextArea
								data-automation-text=""
								onValueChange={(value: string) => edited({ text: value })}
								rows={4}
								value={text}
							/>
							<Field.Description>{t("textHint")}</Field.Description>
						</Field.Root>
					</>
				) : (
					<>
						<Field.Root className={styles.field}>
							<Field.Label>{t("sessionName")}</Field.Label>
							<Input onValueChange={(value: string) => edited({ session: value })} value={session} />
						</Field.Root>
						<Field.Root className={styles.field}>
							<Field.Label>{t("brief")}</Field.Label>
							<TextArea onValueChange={(value: string) => edited({ brief: value })} rows={5} value={brief} />
							<Field.Description>{t("briefHint")}</Field.Description>
						</Field.Root>
					</>
				)}
			</fieldset>

			<div>
				<RowHeading>{t("options")}</RowHeading>
				<RowList>
					<PickRow
						label={t("missed")}
						onPick={(missed) => edited({ missed })}
						options={[
							{ value: "once", label: t("missedOnce") },
							{ value: "skip", label: t("missedSkip") },
						]}
						value={missed}
					/>
					<PickRow
						label={t("overlap")}
						onPick={(overlap) => edited({ overlap })}
						options={[
							{ value: "skip", label: t("overlapSkip") },
							{ value: "wait", label: t("overlapWait") },
						]}
						value={overlap}
					/>
					<SwitchRow
						checked={tell}
						description={t("tellHint")}
						label={t("tell")}
						onChange={(tell) => edited({ tell })}
					/>
				</RowList>
			</div>
			{targets.kind === "failed" ? <ErrorLine text={targets.error} /> : null}
			<ErrorLine text={action.error} />
			<div className={styles.actions}>
				<Button
					data-automation-save=""
					disabled={plan === undefined || name.trim() === ""}
					pending={action.pending}
					type="submit"
				>
					{t(held === undefined ? "create" : "save")}
				</Button>
				<Button hierarchy="tertiary" onClick={onCancel} type="button">
					{t("cancel")}
				</Button>
			</div>
		</form>
	);
}

function UnitList({ value, onChange }: { readonly value: Unit; readonly onChange: (unit: Unit) => void }) {
	const { t } = useMessages(messages);
	const units = Object.keys(UNITS) as Unit[];
	return (
		<Dropdown.Root
			items={Object.fromEntries(units.map((unit) => [unit, t(unit)]))}
			onValueChange={(next) => next !== null && onChange(next)}
			value={value}
		>
			<Dropdown.Trigger aria-label={t("each")} className={styles.unit!} data-automation-unit="">
				<Dropdown.Value />
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup>
						<Dropdown.List>
							{units.map((unit) => (
								<Dropdown.Item key={unit} value={unit}>
									<Dropdown.ItemText>{t(unit)}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

/** A zone as it is read and searched: "America/Argentina/Buenos Aires". */
const zoneName = (zone: string) => zone.replaceAll("_", " ");

/** More than four hundred, so it is searched. */
function ZoneList({ value, onChange }: { readonly value: string; readonly onChange: (zone: string) => void }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.native}>
			<span>{t("zone")}</span>
			<SearchableDropdown.Root
				autoHighlight
				items={ZONES.includes(value) ? ZONES : [value, ...ZONES]}
				itemToStringLabel={zoneName}
				onValueChange={(next: string | null) => next !== null && onChange(next)}
				value={value}
			>
				<SearchableDropdown.Trigger aria-label={t("zone")} data-automation-zone="">
					<span className={styles.zoneName}>{zoneName(value)}</span>
					<SearchableDropdown.Icon />
				</SearchableDropdown.Trigger>
				<SearchableDropdown.Portal>
					<SearchableDropdown.Positioner>
						<SearchableDropdown.Popup aria-label={t("zone")} className={styles.zones!}>
							<SearchableDropdown.InputGroup>
								<SearchableDropdown.Input
									aria-label={t("searchZone")}
									data-automation-zone-search=""
									placeholder={t("searchZone")}
								/>
							</SearchableDropdown.InputGroup>
							<SearchableDropdown.Empty>{t("noZone")}</SearchableDropdown.Empty>
							<SearchableDropdown.List>
								{(zone: string) => (
									<SearchableDropdown.Item data-automation-zone-option={zone} key={zone} value={zone}>
										<span data-ram4-word="">{zoneName(zone)}</span>
										<SearchableDropdown.ItemIndicator />
									</SearchableDropdown.Item>
								)}
							</SearchableDropdown.List>
						</SearchableDropdown.Popup>
					</SearchableDropdown.Positioner>
				</SearchableDropdown.Portal>
			</SearchableDropdown.Root>
		</div>
	);
}

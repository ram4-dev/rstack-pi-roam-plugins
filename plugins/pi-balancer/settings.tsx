// The balancer's Settings: which machines receive sessions and how, the exceptions by repo. With
// rstack's file, what it says is only shown. A reader without Edit sees the same, with nothing to press.

import { Button, Notice, Stack } from "@earendil-works/elanor-react";
import { type Context, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import {
	type Access,
	type Action,
	ActionRow,
	ErrorLine,
	InputRow,
	MemoryIcon,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useWatch,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type MachinesHold, useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useState } from "react";
import {
	type BalancerKind,
	type Busy,
	COMPLEXITIES,
	type Complexity,
	type FileView,
	MACHINE_ROLES,
	type MachineRule,
	PRIORITIES,
	type Priority,
	RECEIVES,
	REPO_PATTERN,
	type Receives,
	type RepoRule,
	type Waiting,
} from "./contract.ts";
import { type Barred, governed } from "./governed.ts";
import { CPU_WAIT_PERCENT, limitOf, newMachine } from "./limits.ts";
import { messages } from "./messages.ts";
import { OTHER_REPOS } from "./repos.ts";

type Edit = Access<typeof BalancerKind.contract, "edit">;
type Row = Extract<MachinesHold, { kind: "ready" }>["rows"][number];
const useWords = () => useMessages(messages).t;
type Words = ReturnType<typeof useWords>;

const INFO = ["info"] as const;
const NO_ROWS: readonly Row[] = [];
const RECEIVES_LABEL = { off: "receivesOff", on: "receivesOn", never: "receivesNever" } as const;
const PRIORITY_LABEL = { high: "priorityHigh", normal: "priorityNormal", last: "priorityLast" } as const;
const NONE = "none";
const NOT_BUSY: Busy = { cpuPercent: null, ramGb: null };

export function BalancerSettings({ held, readOnly, workspace }: ThingSettingsProps<typeof BalancerKind>) {
	const t = useWords();
	const set = useWatch(held.can.read?.config);
	const changed = useWatch(held.can.read?.changed);
	const file = useWatch(held.can.read?.file);
	const spread = useWatch(held.can.read?.spread);
	const busy = useWatch(held.can.read?.busy);
	const hardware = useWatch(held.can.read?.hardware);
	// Pi's machines, wherever this shows; where the reader isn't let in on Pi, those of the place they read it at.
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const info = pi.kind === "ready" ? pi.held.data.info : undefined;
	const machines = useMachines(info?.present === true ? info.workspace : workspace);
	const edit = readOnly ? undefined : held.can.edit;
	const waiting = useWatch(held.can.edit?.queue);
	const action = useAction(held);
	const [open, setOpen] = useState<string>();
	const [repo, setRepo] = useState<RepoRule | "new">();
	if (set === undefined || changed === undefined || file === undefined || spread === undefined || busy === undefined)
		return null;
	const rows = machines.kind === "ready" ? machines.rows : NO_ROWS;
	// With rstack's file, the settings as it leaves them: what it says is shown, and changed there.
	const ramOf = (id: string) => hardware?.find((each) => each.machine === id)?.ramTotalGb;
	const { config, barred, unmatched } = governed(set, file, rows, ramOf);
	const fixed = file !== null;
	const ruleOf = (id: string) => config.machines[id] ?? newMachine(ramOf(id));
	const chosen = rows.find((row) => row.machine === open);
	const kept = (id: string) => ruleOf(id).receives === "never" || barred[id] === "captain" || barred[id] === "absent";
	const stillAllowed = rows.filter((row) => kept(row.machine) && row.agentsWork);
	// The file names a machine by its name, whichever answers to it now.
	const others = fixed ? [] : rows.filter((row) => changed.includes(row.machine));
	return (
		<Stack align="stretch" data-balancer-settings gap="small">
			<RowNote>{t("note")}</RowNote>
			{file === null ? null : (
				<FileNotice
					action={action}
					file={file}
					forget={edit === undefined ? undefined : (ctx) => edit.forgetFile({}, ctx)}
					unmatched={unmatched}
				/>
			)}
			{others.length === 0 ? null : (
				<Notice.Root data-balancer-changed live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>{t("changed", others.map((row) => row.name).join(", "))}</Notice.Trigger>
					<Notice.Detail>{t("changedNote")}</Notice.Detail>
				</Notice.Root>
			)}
			{stillAllowed.length === 0 ? null : (
				<Notice.Root data-balancer-still-allowed live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>{t("stillAllowed", stillAllowed.map((row) => row.name).join(", "))}</Notice.Trigger>
					<Notice.Detail>{t("stillAllowedNote")}</Notice.Detail>
				</Notice.Root>
			)}
			{waiting === undefined ? null : <WaitingList edit={edit} waiting={waiting} />}
			<RowHeading>{t("machines")}</RowHeading>
			{machines.kind === "failed" ? <ErrorLine text={machines.error} /> : null}
			{machines.kind === "unavailable" ? <RowNote>{machines.why ?? t("noMachines")}</RowNote> : null}
			{machines.kind === "ready" && rows.length === 0 ? <RowNote>{t("noMachines")}</RowNote> : null}
			<RowList>
				{rows.map((row) => (
					<ValueRow
						data={{ "data-balancer-machine": row.machine }}
						description={lineOf(ruleOf(row.machine), busy[row.machine], t)}
						key={row.machine}
						label={row.name}
						onChoose={() => setOpen(row.machine)}
						value={receivesWords(ruleOf(row.machine), barred[row.machine], t)}
					/>
				))}
			</RowList>
			<RowHeading>{t("newSessions")}</RowHeading>
			<RowList>
				<SwitchRow
					checked={spread}
					data={{ "data-balancer-spread": "" }}
					description={t("spreadNote")}
					disabled={action.pending}
					label={t("spread")}
					onChange={edit === undefined ? undefined : (on) => action.run((ctx) => edit.setSpread({ on }, ctx))}
				/>
			</RowList>
			<RowHeading>{t("verifiers")}</RowHeading>
			<RowList>
				<SwitchRow
					checked={config.separateVerifier}
					data={{ "data-balancer-separate": "" }}
					disabled={action.pending}
					label={t("separate")}
					onChange={
						edit === undefined || fixed
							? undefined
							: (on) => action.run((ctx) => edit.setSeparateVerifier({ on }, ctx))
					}
				/>
			</RowList>
			<RowHeading>{t("repos")}</RowHeading>
			<RowNote>{t("reposNote")}</RowNote>
			<RowList>
				{config.repos.map((each) => (
					<ValueRow
						data={{ "data-balancer-repo": each.repo }}
						description={machinesOf(each, rows, t)}
						key={each.repo}
						label={each.repo === OTHER_REPOS ? t("otherRepos") : each.repo}
						onChoose={() => setRepo(each)}
					/>
				))}
				{edit === undefined || fixed ? null : (
					<ActionRow
						data={{ "data-balancer-add-repo": "" }}
						label={t("addRepo")}
						onChoose={() => setRepo("new")}
					/>
				)}
			</RowList>
			<ErrorLine text={action.error} />
			{chosen === undefined ? null : (
				<MachineSheet
					barred={barred[chosen.machine]}
					file={file}
					changed={!fixed && changed.includes(chosen.machine)}
					edit={edit}
					onClose={() => setOpen(undefined)}
					row={chosen}
					rule={ruleOf(chosen.machine)}
					when={busy[chosen.machine] ?? NOT_BUSY}
				/>
			)}
			{repo === undefined ? null : (
				<RepoSheet
					edit={fixed ? undefined : edit}
					onClose={() => setRepo(undefined)}
					rows={rows}
					rule={repo === "new" ? undefined : repo}
				/>
			)}
		</Stack>
	);
}

/** The sessions that wait for a machine, the next one first; one pressed is moved or cancelled. */
function WaitingList({ waiting, edit }: { readonly waiting: readonly Waiting[]; readonly edit: Edit | undefined }) {
	const t = useWords();
	const action = useAction(edit);
	const [open, setOpen] = useState<string>();
	const chosen = waiting.find((each) => each.id === open);
	const lineOf = ({ by, repo, ramGb, at, urgent, opening }: Waiting) =>
		[
			opening ? t("opening") : t("since", Math.max(0, Math.floor((Date.now() - at) / 60_000))),
			...(urgent ? [t("urgent")] : []),
			by,
			...(repo === null ? [] : [repo]),
			...(ramGb === null ? [] : [t("needs", t("gb", ramGb))]),
		].join(" · ");
	const move = (to: "first" | "up" | "down") =>
		chosen !== undefined && edit !== undefined
			? void action.run((ctx) => edit.moveWaiting({ id: chosen.id, to }, ctx))
			: undefined;
	return (
		<>
			<RowHeading>{t("queue")}</RowHeading>
			<RowNote>{t(waiting.length === 0 ? "queueEmpty" : "queueNote")}</RowNote>
			{waiting.length === 0 ? null : (
				<RowList>
					{waiting.map((each) => (
						<ValueRow
							data={{ "data-balancer-waiting": each.id }}
							description={lineOf(each)}
							key={each.id}
							label={`${each.place}. ${each.name}`}
							onChoose={() => setOpen(each.id)}
						/>
					))}
				</RowList>
			)}
			{chosen === undefined ? null : (
				<RowSheet
					data={{ "data-balancer-waiting-sheet": chosen.id }}
					Icon={MemoryIcon}
					line={lineOf(chosen)}
					onClose={() => setOpen(undefined)}
					title={chosen.name}
				>
					{({ close }) => (
						<Stack align="stretch" gap="xxSmall">
							<RowHeading>{t("waitingWhy")}</RowHeading>
							<RowNote>{t("reason", chosen.why)}</RowNote>
							{edit === undefined || chosen.opening ? null : (
								<RowList>
									{chosen.place === 1 ? null : (
										<>
											<ActionRow
												data={{ "data-balancer-move": "first" }}
												disabled={action.pending}
												label={t("moveFirst")}
												onChoose={() => move("first")}
											/>
											<ActionRow
												data={{ "data-balancer-move": "up" }}
												disabled={action.pending}
												label={t("moveUp")}
												onChoose={() => move("up")}
											/>
										</>
									)}
									{chosen.place === waiting.length ? null : (
										<ActionRow
											data={{ "data-balancer-move": "down" }}
											disabled={action.pending}
											label={t("moveDown")}
											onChoose={() => move("down")}
										/>
									)}
									<ActionRow
										danger
										data={{ "data-balancer-cancel": "" }}
										disabled={action.pending}
										label={t("cancelWaiting")}
										onChoose={() =>
											void action
												.run((ctx) => edit.cancelWaiting({ id: chosen.id }, ctx))
												.then((done) => done.kind === "done" && close())
										}
									/>
								</RowList>
							)}
							<ErrorLine text={action.error} />
						</Stack>
					)}
				</RowSheet>
			)}
		</>
	);
}

/** A machine's rule in one line; none for one that receives nothing. */
function lineOf(rule: MachineRule, when: Busy | undefined, t: Words): string | undefined {
	if (rule.receives !== "on") return undefined;
	return [
		...(rule.paused ? [t("paused")] : []),
		t(PRIORITY_LABEL[rule.priority]),
		limitWords(rule, t),
		rule.roles.map((role) => t(role)).join(", "),
		...(when === undefined ? [] : busyWords(when, t)),
	].join(" · ");
}

/** When it isn't used, in words; none with no such rule. */
function busyWords({ cpuPercent, ramGb }: Busy, t: Words): readonly string[] {
	const cpu = cpuPercent === null ? undefined : t("percent", cpuPercent);
	const ram = ramGb === null ? undefined : t("gb", ramGb);
	if (cpu !== undefined && ram !== undefined) return [t("busyBoth", cpu, ram)];
	if (cpu !== undefined) return [t("busyCpuOnly", cpu)];
	return ram === undefined ? [] : [t("busyRamOnly", ram)];
}

/** What the file is, and what is wrong with it: what it said last holds meanwhile. */
function FileNotice({
	file,
	unmatched,
	forget,
	action,
}: {
	readonly file: FileView;
	readonly unmatched: readonly string[];
	readonly forget: ((ctx: Context) => Promise<unknown>) | undefined;
	readonly action: Action;
}) {
	const t = useWords();
	const { path, status, problem, dispatch } = file;
	return (
		<>
			<RowNote data={{ "data-balancer-file": status }}>{t("byFile", path)}</RowNote>
			{status === "ok" ? null : (
				<Notice.Root data-balancer-file-problem live={false} semantic={dispatch === null ? "negative" : "warning"}>
					<Notice.Icon />
					<Notice.Trigger>
						{t(status === "missing" ? "fileMissing" : "fileInvalid")}{" "}
						{t(dispatch === null ? "fileNever" : "fileLast")}
					</Notice.Trigger>
					<Notice.Detail>{problem ?? path}</Notice.Detail>
				</Notice.Root>
			)}
			{status === "missing" && forget !== undefined ? (
				<RowList>
					<ActionRow
						data={{ "data-balancer-forget-file": "" }}
						disabled={action.pending}
						label={t("forgetFile")}
						onChoose={() => void action.run(forget)}
					/>
				</RowList>
			) : null}
			{unmatched.length === 0 ? null : (
				<Notice.Root data-balancer-unmatched live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("unmatched", unmatched.join(", "))}</Notice.Title>
				</Notice.Root>
			)}
		</>
	);
}

/** Whether a machine receives, in words; with the file, why not. */
function receivesWords(rule: MachineRule, barred: Barred | undefined, t: Words): string {
	if (barred === "captain") return t("onlyCaptain");
	if (rule.receives === "never") return t("receivesNever");
	if (barred === "absent") return t("notInFile");
	return t(RECEIVES_LABEL[rule.receives]);
}

/** The limit in words: a number, or that CPU and memory decide. */
function limitWords(rule: MachineRule, t: Words): string {
	const limit = limitOf(rule);
	return limit === null ? t("auto") : t("upTo", limit);
}

function machinesOf({ machines }: RepoRule, rows: readonly Pick<Row, "machine" | "name">[], t: Words): string {
	const used = rows.flatMap((row) => {
		const most = machines[row.machine];
		return most === undefined ? [] : [`${row.name}: ${t(most).toLowerCase()}`];
	});
	return used.length === 0 ? t("noneUsed") : used.join(" · ");
}

/** `presets` and `value`: what a person or an import set is offered too, though it is no preset. */
const withValue = (presets: readonly number[], value: number | "auto" | null): readonly number[] =>
	typeof value !== "number" || presets.includes(value) ? presets : [...presets, value].sort((a, b) => a - b);

/** One machine's rule, each change written as it is picked. */
function MachineSheet({
	barred,
	file,
	changed,
	row,
	rule,
	when,
	edit,
	onClose,
}: {
	/** Why the file keeps it out. */
	readonly barred: Barred | undefined;
	readonly file: FileView | null;
	readonly changed: boolean;
	readonly row: Row;
	readonly rule: MachineRule;
	/** When it isn't used. */
	readonly when: Busy;
	readonly edit: Edit | undefined;
	readonly onClose: () => void;
}) {
	const t = useWords();
	const action = useAction(edit);
	const set =
		edit === undefined
			? undefined
			: (change: Partial<MachineRule>) =>
					void action.overlap((ctx) => edit.setMachine({ machine: row.machine, rule: change }, ctx));
	// What the file says is changed there.
	const own = file === null ? set : undefined;
	const limit = (
		name: "minRamGb" | "minDiskGb" | "maxCpuPercent",
		label: string,
		presets: readonly number[],
		words: (value: number) => string,
		description?: string,
	) => {
		const value = rule[name];
		const writes = name === "maxCpuPercent" ? set : own;
		const options = [
			{ value: NONE, label: t(name === "minRamGb" || name === "minDiskGb" ? "noMinimum" : "noLimit") },
			...withValue(presets, value).map((each) => ({ value: String(each), label: words(each) })),
		];
		return (
			<PickRow
				data={{ "data-balancer-limit": name }}
				description={description}
				label={label}
				onPick={writes && ((picked) => writes({ [name]: picked === NONE ? null : Number(picked) }))}
				options={options}
				presentation="dropdown"
				value={value === null ? NONE : String(value)}
			/>
		);
	};
	// Written whole, so one at a time: a second pick before the first is back would undo it.
	const busyAction = useAction(edit);
	const busyRow = (name: keyof Busy, label: string, presets: readonly number[], words: (value: number) => string) => (
		<PickRow
			data={{ "data-balancer-busy": name }}
			label={label}
			onPick={
				edit === undefined
					? undefined
					: (picked) =>
							void busyAction.run((ctx) =>
								edit.setBusy(
									{ machine: row.machine, when: { ...when, [name]: picked === NONE ? null : Number(picked) } },
									ctx,
								),
							)
			}
			options={[
				{ value: NONE, label: t("busyAny") },
				...withValue(presets, when[name]).map((each) => ({ value: String(each), label: words(each) })),
			]}
			pending={busyAction.pending}
			presentation="dropdown"
			value={when[name] === null ? NONE : String(when[name])}
		/>
	);
	return (
		<RowSheet
			data={{ "data-balancer-sheet": row.machine }}
			Icon={MemoryIcon}
			line={lineOf(rule, when, t) ?? receivesWords(rule, barred, t)}
			onClose={onClose}
			title={row.name}
		>
			{() => (
				<Stack align="stretch" gap="xxSmall">
					{changed ? <RowNote>{t("changedNote")}</RowNote> : null}
					<RowList>
						{changed && set !== undefined ? (
							<ActionRow
								data={{ "data-balancer-settle": "" }}
								label={t(rule.receives === "never" ? "keepNever" : "keepOff")}
								onChoose={() => set({ receives: rule.receives })}
							/>
						) : null}
						{file === null ? (
							<PickRow
								data={{ "data-balancer-receives": "" }}
								description={t("neverNote")}
								label={t("receives")}
								onPick={set && ((receives) => set({ receives: receives as Receives }))}
								options={RECEIVES.map((value) => ({ value, label: t(RECEIVES_LABEL[value]) }))}
								presentation="dropdown"
								value={rule.receives}
							/>
						) : (
							<>
								<ValueRow
									data={{ "data-balancer-receives": "" }}
									description={t("fromFile", file.path)}
									label={t("receives")}
									value={receivesWords(rule, barred, t)}
								/>
								<SwitchRow
									checked={rule.receives === "never" && barred !== "captain"}
									data={{ "data-balancer-never": "" }}
									description={t("neverHereNote")}
									label={t("neverHere")}
									onChange={
										// Only a captain's in the file: there is nothing more to keep out.
										barred === "captain"
											? undefined
											: set && ((on) => set({ receives: on ? "never" : "off" }))
									}
								/>
							</>
						)}
						<SwitchRow
							checked={rule.paused}
							data={{ "data-balancer-paused": "" }}
							description={t("pausedNote")}
							label={t("paused")}
							onChange={set && ((paused) => set({ paused }))}
						/>
						<PickRow
							data={{ "data-balancer-priority": "" }}
							label={t("priority")}
							onPick={set && ((priority) => set({ priority: priority as Priority }))}
							options={PRIORITIES.map((value) => ({ value, label: t(PRIORITY_LABEL[value]) }))}
							presentation="dropdown"
							value={rule.priority}
						/>
						<PickRow
							data={{ "data-balancer-limit": "maxSessions" }}
							description={t("maxSessionsNote")}
							label={t("maxSessions")}
							onPick={own && ((picked) => own({ maxSessions: picked === "auto" ? "auto" : Number(picked) }))}
							options={[
								{ value: "auto", label: t("auto") },
								...withValue([1, 2, 3, 4, 5, 6, 8, 10], rule.maxSessions).map((each) => ({
									value: String(each),
									label: String(each),
								})),
							]}
							presentation="dropdown"
							value={rule.maxSessions === null ? "auto" : String(rule.maxSessions)}
						/>
						<SwitchRow
							checked={rule.brake}
							data={{ "data-balancer-brake": "" }}
							description={t("brakeNote", CPU_WAIT_PERCENT)}
							label={t("brake")}
							onChange={set && ((brake) => set({ brake }))}
						/>
						{limit("minRamGb", t("minRam"), [0.5, 1, 1.5, 2, 3, 4, 6, 8, 16], (value) => t("gb", value))}
						{limit("minDiskGb", t("minDisk"), [1, 3, 5, 10, 20, 50, 100], (value) => t("gb", value))}
						{limit("maxCpuPercent", t("maxCpu"), [50, 60, 70, 80, 90, 95], (value) => t("percent", value))}
					</RowList>
					<RowHeading>{t("busyWhen")}</RowHeading>
					<RowNote>{t("busyNote")}</RowNote>
					<RowList>
						{busyRow("cpuPercent", t("busyCpu"), [30, 40, 50, 60, 70, 80, 90], (value) => t("percent", value))}
						{busyRow("ramGb", t("busyRam"), [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16], (value) => t("gb", value))}
					</RowList>
					<ErrorLine text={busyAction.error} />
					<RowHeading>{t("roles")}</RowHeading>
					<RowList>
						{MACHINE_ROLES.map((role) => (
							<SwitchRow
								checked={rule.roles.includes(role)}
								data={{ "data-balancer-role": role }}
								key={role}
								label={t(role)}
								onChange={
									own &&
									((on) =>
										own({
											roles: MACHINE_ROLES.filter((each) =>
												each === role ? on : rule.roles.includes(each),
											),
										}))
								}
							/>
						))}
					</RowList>
					<ErrorLine text={action.error} />
				</Stack>
			)}
		</RowSheet>
	);
}

/** A repo's machines, saved together; a new one with its name. */
function RepoSheet({
	rule,
	rows,
	edit,
	onClose,
}: {
	readonly rule: RepoRule | undefined;
	readonly rows: readonly Row[];
	readonly edit: Edit | undefined;
	readonly onClose: () => void;
}) {
	const t = useWords();
	const action = useAction(edit);
	const [name, setName] = useState(rule?.repo ?? "");
	const [machines, setMachines] = useState<Record<string, Complexity>>(rule?.machines ?? {});
	const valid = REPO_PATTERN.test(name.trim());
	return (
		<RowSheet
			data={{ "data-balancer-repo-sheet": "" }}
			Icon={MemoryIcon}
			line={t("reposNote")}
			onClose={onClose}
			title={rule === undefined ? t("addRepo") : rule.repo === OTHER_REPOS ? t("otherRepos") : rule.repo}
		>
			{({ close }) => {
				const save = async (next: Record<string, Complexity> | null) => {
					if (edit === undefined) return;
					const saved = await action.run((ctx) => edit.setRepo({ repo: name.trim(), machines: next }, ctx));
					if (saved.kind === "done") close();
				};
				return (
					<Stack align="stretch" gap="xxSmall">
						<RowList>
							{rule === undefined ? (
								<InputRow
									autoFocus
									data={{ "data-balancer-repo-name": "" }}
									label={t("repo")}
									onChange={setName}
									placeholder={t("repoHint")}
									value={name}
								/>
							) : null}
							{rows.map((row) => (
								<PickRow
									data={{ "data-balancer-repo-machine": row.machine }}
									key={row.machine}
									label={row.name}
									onPick={
										edit === undefined
											? undefined
											: (picked) =>
													setMachines(({ [row.machine]: _was, ...others }) =>
														picked === NONE ? others : { ...others, [row.machine]: picked },
													)
									}
									options={[
										{ value: NONE, label: t("notUsed") } as const,
										...COMPLEXITIES.map((value) => ({ value, label: t(value) })),
									]}
									presentation="dropdown"
									value={machines[row.machine] ?? NONE}
								/>
							))}
							{edit === undefined || rule === undefined ? null : (
								<ActionRow
									danger
									data={{ "data-balancer-repo-remove": "" }}
									disabled={action.pending}
									label={t("removeRepo")}
									onChoose={() => void save(null)}
								/>
							)}
						</RowList>
						<ErrorLine text={action.error} />
						{edit === undefined ? null : (
							<Button
								data-balancer-repo-save
								disabled={!valid || action.pending}
								onClick={() => void save(machines)}
							>
								{t("save")}
							</Button>
						)}
					</Stack>
				);
			}}
		</RowSheet>
	);
}

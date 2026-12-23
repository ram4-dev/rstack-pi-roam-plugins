// The make form: what the captain is for, and the folder and model it and its crew start with.

import { Field, Input, TextArea } from "@earendil-works/elanor-react";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { LocationChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import {
	createPortal,
	ErrorLine,
	type MakeProps,
	PickRow,
	RowList,
	useMakeState,
	useMessages,
	useThings,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { LocationPicker, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useLayoutEffect, useRef, useState } from "react";
import styles from "./captains.module.css";
import type { CaptainInput, Icon } from "./contract.ts";
import { repoOf } from "./github-contract.ts";
import { CaptainIcon, Drawn } from "./icon.tsx";
import { IconSheet } from "./icon-picker.tsx";
import { messages } from "./messages.ts";

/** What was typed, by commas or spaces. */
const namesIn = (typed: string) => typed.split(/[\s,]+/).filter(Boolean);

export function CaptainMake({ workspace, onState, blocked, prefill }: MakeProps<CaptainInput>) {
	const { t } = useMessages(messages);
	const models = useSessionModels(workspace, "new");
	const nearest = useNearestDefaults(workspace);
	const [icon, setIcon] = useState<Icon | null>(null);
	const [picking, setPicking] = useState(false);
	// The step's own head shows the kind's icon: a button over it, drawn from here. No such head: the button above the form.
	const form = useRef<HTMLDivElement>(null);
	const [tile, setTile] = useState<Element | null>(null);
	useLayoutEffect(() => {
		const drawn = form.current
			?.closest("[data-things-add-thing]")
			?.querySelector("[data-captain-icon]:not([data-captain-make] *)");
		setTile(drawn?.parentElement ?? null);
	}, []);
	const [mission, setMission] = useState(prefill?.mission ?? "");
	const [typed, setTyped] = useState(prefill?.repos?.join(", ") ?? "");
	const wrong = namesIn(typed).find((name) => repoOf(name) === undefined);
	const problem = wrong === undefined ? undefined : t("repoInvalid", wrong);
	const machines = useMachines(workspace);
	const devices = useThings(workspace, { kind: ThisDevice });
	const device = devices.kind === "ready" ? devices.rows[0]?.thing : undefined;
	// Untouched, where sessions start here anyway (`null`: a scratch folder on this device).
	const [picked, setPicked] = useState<LocationChoiceOrNull>();
	const location = picked ?? (nearest.kind === "ready" ? (nearest.defaults?.location ?? null) : null);
	const machine =
		location === null ? device : location.kind === "folder" ? location.location.machine : location.machine;
	// Those the person and the captain's own agents may both work on, this device first.
	const usable = (machines.kind === "ready" ? machines.rows : [])
		.filter((row) => row.access === "use" && row.agentsWork)
		.sort((a, b) => Number(b.machine === device) - Number(a.machine === device));
	const online = usable.filter((row) => row.status !== "unavailable");
	const offline = usable.filter((row) => row.status === "unavailable");
	const [model, setModel] = useState<ModelChoice | null | undefined>(undefined);
	const shownModel =
		model === undefined ? (nearest.kind === "ready" ? (nearest.defaults?.model ?? null) : null) : model;
	useMakeState(
		onState,
		() =>
			nearest.kind === "loading"
				? { kind: "waiting" }
				: nearest.kind === "failed"
					? { kind: "missing", line: nearest.error }
					: problem !== undefined
						? { kind: "missing", line: problem }
						: {
								kind: "ready",
								input: {
									mission,
									...(typed.trim() === ""
										? {}
										: { repos: namesIn(typed).flatMap((name) => repoOf(name) ?? []) }),
									...(icon === null ? {} : { icon: icon.name }),
									model: shownModel,
									...(picked === undefined || picked === null
										? {}
										: picked.kind === "folder"
											? { folder: picked.location.folder, machine: picked.location.machine }
											: { machine: picked.machine }),
								},
							},
		[nearest, mission, icon, picked, shownModel, typed, problem],
	);
	const change = (
		<button
			aria-label={t("changeIcon")}
			className={styles.tile}
			data-captain-make-icon={icon?.name ?? ""}
			disabled={blocked}
			onClick={() => setPicking(true)}
			title={t("changeIcon")}
			type="button"
		>
			{icon === null ? <CaptainIcon /> : <Drawn nodes={icon.nodes} />}
		</button>
	);
	return (
		<div className={styles.make} data-captain-make="" ref={form}>
			{tile === null ? change : createPortal(change, tile)}
			{picking ? (
				<IconSheet
					chosen={icon?.name ?? null}
					onClose={() => setPicking(false)}
					onPick={(picked) => {
						setIcon(picked);
						return true;
					}}
				/>
			) : null}
			<Field.Root className={styles.field}>
				<Field.Label>{t("mission")}</Field.Label>
				<TextArea disabled={blocked} onValueChange={(text: string) => setMission(text)} rows={5} value={mission} />
				<Field.Description>{t("missionHint")}</Field.Description>
			</Field.Root>
			<RowList>
				<PickRow
					data={{ "data-captain-machine": machine ?? "" }}
					description={
						offline.length === 0 ? t("machineHint") : t("offline", offline.map(({ name }) => name).join(", "))
					}
					label={t("machine")}
					onPick={(next) => {
						const row = online.find((each) => each.machine === next);
						// Another machine has other folders: a new one there until one is chosen.
						if (row !== undefined && next !== machine) setPicked({ kind: "scratch", machine: row.machine });
					}}
					options={online.map(({ machine: id, name }) => ({ value: id as string, label: name }))}
					placeholder={usable.find((row) => row.machine === machine)?.name ?? ""}
					value={(machine ?? "") as string}
				/>
				<ValueRow
					control={
						<LocationPicker
							look="row"
							onChange={setPicked}
							takes="choice"
							value={location}
							workspace={workspace}
						/>
					}
					label={t("folder")}
				/>
				<ModelPicker
					models={models.kind === "ready" ? models.rows : undefined}
					onChange={setModel}
					value={shownModel}
					variant="rows"
				/>
			</RowList>
			<Field.Root className={styles.field}>
				<Field.Label>{t("reposMake")}</Field.Label>
				<Input
					autoCapitalize="off"
					autoComplete="off"
					data-captain-make-repos=""
					disabled={blocked}
					onValueChange={(value: string) => setTyped(value)}
					placeholder={t("repoExample")}
					spellCheck={false}
					value={typed}
				/>
				<Field.Description>{problem ?? t("reposMakeHint")}</Field.Description>
			</Field.Root>
			{machines.kind === "failed" ? <ErrorLine text={machines.error} /> : null}
			{models.kind === "failed" ? <ErrorLine text={models.error} /> : null}
		</div>
	);
}

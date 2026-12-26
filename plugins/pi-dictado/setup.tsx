// Each person's own setup, among their preferences: which machine listens, with which model, and their words.
import { Button, IconButton, Input, Switch } from "@earendil-works/elanor-react";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	AddIcon,
	DeleteIcon,
	ErrorLine,
	RowList,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { PreferenceChoice, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useId, useState } from "react";
import { Dictation, Setup, Vocabulary } from "./contract.ts";
import styles from "./dictation.module.css";
import { messages } from "./messages.ts";
import { useMyMachines, usePi } from "./use-machines.ts";

type Model = { readonly id: string; readonly name: string };

export function SetupSection() {
	const { t } = useMessages(messages);
	const [setup, set] = usePreference(Setup);
	const machines = useMyMachines().map(({ machine, name }) => ({ value: machine, label: name }));
	const { models, trouble } = useModels(setup.machine);
	const clean = useAction();
	const id = useId();
	const none = { value: "", label: t("none") };
	const name = machines.find(({ value }) => value === setup.machine)?.label ?? t("thatMachine");
	const known = models.some((each) => each.id === setup.model) || setup.model === "";
	return (
		<div className={styles.setup} data-dictation-setup-form="">
			<RowList>
				<PreferenceChoice
					description={t("machineLine")}
					label={t("machine")}
					onPick={(machine, ctx) =>
						set({ ...setup, machine, model: "", other: machine === setup.other ? "" : setup.other }, ctx)
					}
					options={[none, ...machines]}
					value={setup.machine}
				/>
				<PreferenceChoice
					description={t("otherLine")}
					label={t("other")}
					onPick={(other, ctx) => set({ ...setup, other }, ctx)}
					options={[none, ...machines.filter(({ value }) => value !== setup.machine)]}
					value={setup.other}
				/>
				<PreferenceChoice
					description={trouble === undefined ? t("speechModelLine") : t(trouble, name)}
					label={t("speechModel")}
					onPick={(model, ctx) => set({ ...setup, model }, ctx)}
					options={[
						{ value: "", label: t("hexChoice") },
						...models.map((each) => ({ value: each.id, label: each.name })),
						...(known ? [] : [{ value: setup.model, label: setup.model }]),
					]}
					value={setup.model}
				/>
				<PreferenceChoice
					description={undefined}
					label={t("language")}
					onPick={(language, ctx) => set({ ...setup, language }, ctx)}
					options={[
						{ value: "es" as const, label: t("spanish") },
						{ value: "en" as const, label: t("english") },
					]}
					value={setup.language}
				/>
			</RowList>
			<div className={styles.switch}>
				<div>
					<label htmlFor={id}>{t("cleanTitle")}</label>
					<p className={styles.note}>{t("cleanLine")}</p>
					<ErrorLine text={clean.error} />
				</div>
				<Switch.Root
					checked={setup.clean}
					id={id}
					onCheckedChange={(on) => void clean.overlap((ctx) => set({ ...setup, clean: on }, ctx))}
				>
					<Switch.Thumb />
				</Switch.Root>
			</div>
			<Words />
		</div>
	);
}

/** The models installed on `machine`, asked when it is chosen. */
function useModels(machine: string) {
	const pi = usePi();
	const hold = useHeld(Dictation, pi === undefined ? undefined : { workspace: pi }, []);
	const ask = hold.kind === "ready" ? hold.held.plain.models : undefined;
	const action = useAction();
	const [found, setFound] = useState<{ of: string; why: string; models: readonly Model[] }>();
	const { overlap } = action;
	useEffect(() => {
		if (machine === "" || ask === undefined || found?.of === machine) return;
		void overlap(async (ctx) => {
			const { why, models } = await ask({ machine: machine as MachineId }, ctx);
			setFound({ of: machine, why, models });
		});
	}, [machine, ask, found, overlap]);
	const now = found?.of === machine ? found : undefined;
	const trouble =
		now !== undefined && now.why !== "none"
			? (now.why as "asleep" | "notInstalled" | "noAccess" | "failed")
			: undefined;
	return { models: now?.models ?? [], trouble };
}

const saidOf = (text: string) => [...new Set(text.split(",").map((each) => each.trim()))].filter((each) => each !== "");

function Words() {
	const { t } = useMessages(messages);
	const [{ terms }, set] = usePreference(Vocabulary);
	const action = useAction();
	const save = (next: readonly { write: string; heard: string[] }[]) =>
		void action.overlap((ctx) => set({ terms: [...next] }, ctx));
	const [adding, setAdding] = useState(false);
	return (
		<section className={styles.words}>
			<h3>{t("vocabulary")}</h3>
			<p className={styles.note}>{t("vocabularyLine")}</p>
			{terms.map((term, at) => (
				<Word
					heard={term.heard}
					// The same word twice is one to fix: its place tells them apart.
					key={`${at}/${term.write}`}
					onRemove={() => save(terms.filter((_, i) => i !== at))}
					onSave={(next) => save(terms.map((each, i) => (i === at ? next : each)))}
					write={term.write}
				/>
			))}
			{adding ? (
				<Word
					focus
					heard={[]}
					onRemove={() => setAdding(false)}
					onSave={(next) => {
						setAdding(false);
						save([...terms, next]);
					}}
					write=""
				/>
			) : (
				<div>
					<Button hierarchy="secondary" onClick={() => setAdding(true)}>
						<AddIcon />
						{t("add")}
					</Button>
				</div>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}

/** One word: saved when the person leaves it, if it says how it is written. */
function Word(props: {
	readonly write: string;
	readonly heard: readonly string[];
	readonly focus?: boolean;
	readonly onSave: (next: { write: string; heard: string[] }) => void;
	readonly onRemove: () => void;
}) {
	const { t } = useMessages(messages);
	const [write, setWrite] = useState(props.write);
	const [heard, setHeard] = useState(props.heard.join(", "));
	const leave = () => {
		const next = { write: write.trim(), heard: saidOf(heard) };
		if (next.write === "" || (next.write === props.write && next.heard.join() === props.heard.join())) return;
		props.onSave(next);
	};
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: no control of its own; it hears when the person leaves its fields.
		<div
			className={styles.word}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) leave();
			}}
		>
			<Input
				aria-label={t("write")}
				autoFocus={props.focus}
				maxLength={80}
				onChange={(event) => setWrite(event.currentTarget.value)}
				placeholder={t("write")}
				value={write}
			/>
			<Input
				aria-label={t("heard")}
				maxLength={400}
				onChange={(event) => setHeard(event.currentTarget.value)}
				placeholder={t("heard")}
				value={heard}
			/>
			<IconButton aria-label={t("remove", props.write)} hierarchy="tertiary" onClick={props.onRemove}>
				<DeleteIcon />
			</IconButton>
		</div>
	);
}

// Letting an agent in: one conversation, handed over from itself; or folders and labels, from the overview.

import { Button, Checkbox, Radio, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, RowList, SheetFrame, useAction, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { firstOffered, ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useId, useState } from "react";
import styles from "./access.module.css";
import { CaptainPlace } from "./captains.ts";
import type { Scope } from "./contract.ts";
import { messages } from "./messages.ts";
import { CaptainsBelow } from "./selections.ts";
import type { Mine } from "./use-access.ts";

const ME = "me";

export function OpenSheet({
	workspace,
	access,
	of,
	onClose,
}: {
	readonly workspace: WorkspaceId;
	readonly access: Mine;
	/** The conversation handed over; without it the person chooses folders. */
	readonly of?: { readonly source: string; readonly scope: string; readonly name: string };
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { can, mine } = access;
	const action = useAction();
	const below = useSelection(CaptainsBelow, { workspace });
	const captains = below.kind === "ready" ? below.rows.filter((row) => row.kind === CaptainPlace.name) : [];
	const [what, setWhat] = useState(of === undefined ? "live" : "now");
	const [captain, setCaptain] = useState(ME);
	const [days, setDays] = useState("0");
	const [ask, setAsk] = useState<string>();
	const [chosen, setChosen] = useState<readonly string[]>([]);
	const [scopes, setScopes] = useState<readonly Scope[]>();
	const [picked, setPicked] = useState<ModelChoice>();
	const models = useSessionModels(workspace, "new");
	// Only Pi's own: in another program's harness an agent has none of the reader's tools.
	const rows =
		models.kind === "ready" ? models.rows.filter(({ provider }) => !mine.harnesses.includes(provider)) : undefined;
	const model = picked ?? (rows === undefined ? undefined : (firstOffered(rows) ?? undefined));
	const load = action.run;
	const whole = of === undefined;
	useEffect(() => {
		if (whole) void load(async (ctx) => setScopes(await can.scopes({}, ctx)));
	}, [whole, load, can]);
	const words = ask ?? t(captain !== ME ? "askCaptain" : whole ? "askFolder" : "askStart");
	const which = whole
		? (scopes ?? []).filter((each) => chosen.includes(keyOf(each))).map(({ source, scope }) => ({ source, scope }))
		: [{ source: of.source, scope: of.scope }];
	const accounts = [...new Set((scopes ?? []).map(({ account }) => account))];
	const give = () =>
		void action
			.run((ctx) =>
				can.open(
					{
						...{ place: workspace, scopes: which, once: what === "now", ask: words, model: model! },
						...{ captain: captain === ME ? "" : captain, days: what === "now" ? 0 : Number(days) },
					},
					ctx,
				),
			)
			.then(({ kind }) => kind === "done" && onClose());
	return (
		<SheetFrame onClose={onClose} title={whole ? t("letIn") : t("hand")}>
			<div className={styles.sheet} data-access-sheet={whole ? "folders" : "conversation"}>
				{whole ? (
					<fieldset className={styles.group}>
						<legend className={styles.label}>{t("scope")}</legend>
						{scopes === undefined ? <p className={styles.muted}>{t("loading")}</p> : null}
						{accounts.map((account) => (
							<div className={styles.scope} key={account}>
								<span className={styles.name}>{account}</span>
								<div className={styles.scopes}>
									{scopes!
										.filter((each) => each.account === account)
										.map((each) => (
											<Check
												checked={chosen.includes(keyOf(each))}
												key={keyOf(each)}
												name={each.name}
												onChange={(on) =>
													setChosen((before) =>
														on ? [...before, keyOf(each)] : before.filter((key) => key !== keyOf(each)),
													)
												}
											/>
										))}
								</div>
							</div>
						))}
					</fieldset>
				) : (
					<>
						<p className={styles.about}>{of.name}</p>
						<Options
							label={t("what")}
							name="what"
							onChange={setWhat}
							options={[
								{ value: "now", name: t("whatNow") },
								{ value: "live", name: t("whatLive") },
							]}
							value={what}
						/>
					</>
				)}
				{captains.length === 0 ? null : (
					<Options
						label={t("forWhom")}
						name="captain"
						onChange={setCaptain}
						options={[
							{ value: ME, name: t("forMe") },
							...captains.map(({ row, name }) => ({ value: row as string, name: t("forCaptain", name) })),
						]}
						value={captain}
					/>
				)}
				{what === "now" ? null : (
					<Options
						label={t("untilWhen")}
						name="days"
						onChange={setDays}
						options={[
							{ value: "0", name: t("forever") },
							{ value: "1", name: t("oneDay") },
							{ value: "7", name: t("oneWeek") },
						]}
						value={days}
					/>
				)}
				<div className={styles.group}>
					<span className={styles.label}>{t("ask")}</span>
					<TextArea aria-label={t("ask")} data-access-ask="" onValueChange={setAsk} rows={2} value={words} />
				</div>
				{rows !== undefined && model === undefined ? (
					<p className={styles.muted}>{t("noModels")}</p>
				) : (
					<RowList>
						<ModelPicker models={rows} onChange={setPicked} value={model ?? null} variant="rows" />
					</RowList>
				)}
				<div className={styles.rules}>
					<p>{t("rule")}</p>
					{captain === ME ? null : <p>{t("ruleCaptain")}</p>}
					<p className={styles.muted}>{t("copied")}</p>
				</div>
				<ErrorLine text={action.error ?? (models.kind === "failed" ? models.error : undefined)} />
				<div className={styles.foot}>
					<Button
						data-access-give=""
						disabled={which.length === 0 || model === undefined || words.trim() === ""}
						onClick={give}
						pending={action.pending}
					>
						{t(whole ? "give" : "handOver")}
					</Button>
				</div>
			</div>
		</SheetFrame>
	);
}
const keyOf = ({ source, scope }: Scope): string => `${source} ${scope}`;

function Options({
	label,
	name,
	options,
	value,
	onChange,
}: {
	readonly label: string;
	readonly name: string;
	readonly options: readonly { readonly value: string; readonly name: string }[];
	readonly value: string;
	readonly onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<fieldset className={styles.group}>
			<legend className={styles.label}>{label}</legend>
			<Radio.Group aria-label={label} onValueChange={(next) => onChange(String(next))} value={value}>
				{options.map((each) => (
					<div className={styles.choice} key={each.value}>
						<Radio.Root
							data-access-option={`${name}-${each.value}`}
							id={`${id}-${each.value}`}
							value={each.value}
						>
							<Radio.Indicator />
						</Radio.Root>
						<label htmlFor={`${id}-${each.value}`}>{each.name}</label>
					</div>
				))}
			</Radio.Group>
		</fieldset>
	);
}

function Check({
	name,
	checked,
	onChange,
}: {
	readonly name: string;
	readonly checked: boolean;
	readonly onChange: (on: boolean) => void;
}) {
	const id = useId();
	return (
		<div className={styles.choice}>
			<Checkbox.Root checked={checked} data-access-scope={name} id={id} onCheckedChange={onChange}>
				<Checkbox.Indicator />
			</Checkbox.Root>
			<label htmlFor={id}>{name}</label>
		</div>
	);
}

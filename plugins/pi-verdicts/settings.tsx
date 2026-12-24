// The plugin's settings: the App it speaks as, letting a pull request in without a verifier, and what it said last.

import { Button, Field, Input, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { PersonName } from "@earendil-works/pi-roam/v1/web/kit";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import type { VerdictsKind } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["status"] as const;
type Props = ThingSettingsProps<typeof VerdictsKind, typeof SETTINGS_READ>;

export function VerdictsSettings({ held, readOnly }: Props) {
	const { t } = useMessages(messages);
	const { app, recent } = held.data.status;
	const edit = readOnly ? undefined : held.can.edit;
	return (
		<Stack align="stretch" data-verdicts={app === null ? "none" : "ready"} gap="medium">
			<Text>{t("about")}</Text>
			<Text data-verdicts-app="">{app === null ? t("none") : t("connected", app.slug)}</Text>
			{edit === undefined ? null : app === null ? <Connect edit={edit} /> : <Ready edit={edit} />}
			<div>
				<RowHeading>{t("recent")}</RowHeading>
				{recent.length === 0 ? (
					<Text>{t("nothing")}</Text>
				) : (
					<RowList>
						{recent.map(({ at, repo, sha, result, note, by }) => (
							<ValueRow
								description={
									<>
										{note === "" ? t(result) : `${t(result)} · ${note}`}
										{by === null ? null : (
											<>
												{" "}
												· <PersonName person={by} />
											</>
										)}
									</>
								}
								key={`${at} ${sha}`}
								label={`${repo === "" ? "" : `${repo} `}${sha.slice(0, 7)}`}
								value={<TimeAgo at={at as EpochMs} />}
							/>
						))}
					</RowList>
				)}
			</div>
		</Stack>
	);
}

type Edit = NonNullable<Props["held"]["can"]["edit"]>;

function Connect({ edit }: { readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	const [id, setId] = useState("");
	const [key, setKey] = useState("");
	const app = /^[1-9]\d{0,11}$/.test(id.trim()) ? Number(id.trim()) : undefined;
	return (
		<Stack align="stretch" gap="small">
			<Field.Root>
				<Field.Label>{t("appId")}</Field.Label>
				<Input
					data-verdicts-id=""
					inputMode="numeric"
					onChange={(event) => setId(event.currentTarget.value)}
					value={id}
				/>
			</Field.Root>
			<Field.Root>
				<Field.Label>{t("key")}</Field.Label>
				<TextArea
					autoComplete="off"
					data-verdicts-key=""
					onChange={(event) => setKey(event.currentTarget.value)}
					rows={4}
					spellCheck={false}
					value={key}
				/>
				<Field.Description>{t("keyHint")}</Field.Description>
			</Field.Root>
			<ErrorLine text={action.error} />
			<div>
				<Button
					data-verdicts-connect=""
					disabled={app === undefined || key.trim().length < 100}
					onClick={() => {
						if (app === undefined) return;
						void action.run(async (ctx) => {
							await edit.connect({ app, key }, ctx);
							setKey("");
						});
					}}
					pending={action.pending}
				>
					{t("connect")}
				</Button>
			</div>
		</Stack>
	);
}

function Ready({ edit }: { readonly edit: Edit }) {
	const { t } = useMessages(messages);
	const waive = useAction(edit);
	const drop = useAction(edit);
	const [pull, setPull] = useState("");
	return (
		<Stack align="stretch" gap="small">
			<RowHeading>{t("waive")}</RowHeading>
			<Field.Root>
				<Field.Label>{t("pull")}</Field.Label>
				<Input data-verdicts-pull="" onChange={(event) => setPull(event.currentTarget.value)} value={pull} />
				<Field.Description>{t("waiveHint")}</Field.Description>
			</Field.Root>
			<ErrorLine text={waive.error ?? drop.error} />
			<div>
				<Button
					data-verdicts-waive=""
					disabled={pull.trim() === ""}
					hierarchy="secondary"
					onClick={() =>
						void waive.run(async (ctx) => {
							await edit.waive({ pull }, ctx);
							setPull("");
						})
					}
					pending={waive.pending}
				>
					{t("letIn")}
				</Button>{" "}
				<Button
					hierarchy="tertiary"
					onClick={() => void drop.run((ctx) => edit.disconnect({}, ctx))}
					pending={drop.pending}
					semantic="negative"
				>
					{t("disconnect")}
				</Button>
			</div>
		</Stack>
	);
}

// The way to people of other Pis: what is told of you, before you turn it on, and by which name they see you.
import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, InputRow, RowList, SwitchRow, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./battle.module.css";
import type { Play } from "./clock.ts";
import type { FarView } from "./contract.ts";
import { messages } from "./messages.ts";
import { cleanName } from "./wire.ts";

const LINES = {
	connecting: "farConnecting",
	on: "farOn",
	down: "farDown",
	crowded: "farCrowded",
	old: "farOld",
	full: "farFull",
	off: "farIdle",
	rude: "farRude",
	stopped: "farStopped",
} as const;
/** From these it doesn't come back by itself. */
const ENDED: readonly FarView["line"][] = ["old", "full", "off", "rude", "stopped"];

type Props = { readonly far: FarView; readonly play: Play };
export function OtherPis({ far, play }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const [name, setName] = useState(far.name);
	const save = async (on: boolean) => {
		const { kind } = await action.run((ctx) => play.setFar({ on, name }, ctx));
		// As the others will read it.
		if (kind === "done") setName(cleanName(name) || far.name);
	};
	const changed = name.trim() !== far.name;
	return (
		<div className={styles.far} data-battle-far={far.on ? far.line : "no"}>
			<RowList>
				<SwitchRow
					checked={far.on}
					description={t("farAbout")}
					disabled={action.pending}
					label={t("far")}
					onChange={(on) => void save(on)}
				/>
				<InputRow
					data={{ "data-battle-far-name": "" }}
					end={
						far.on && changed ? (
							<Button
								data-battle-far-save=""
								density="compact"
								hierarchy="secondary"
								onClick={() => void save(true)}
							>
								{t("farSave")}
							</Button>
						) : undefined
					}
					label={t("farName")}
					onChange={setName}
					onSubmit={() => void save(far.on)}
					value={name}
				/>
			</RowList>
			{far.on ? (
				<div className={styles.seeking}>
					<output className={styles.quiet}>{t(LINES[far.line])}</output>
					{ENDED.includes(far.line) ? (
						<Button data-battle-far-retry="" hierarchy="secondary" onClick={() => void save(true)}>
							{t("farRetry")}
						</Button>
					) : null}
				</div>
			) : null}
			<ErrorLine text={action.error} />
		</div>
	);
}

/** The same switch in a battle with another Pi: off is out, at once. */
export function FarSwitch({ far, play }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	return (
		<div data-battle-far-switch="">
			<RowList>
				<SwitchRow
					checked={far.on}
					description={t("farOffLoses")}
					disabled={action.pending}
					label={t("far")}
					onChange={(on) => void action.run((ctx) => play.setFar({ on, name: far.name }, ctx))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}

import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { CheckIcon, type Command, DrawIcon, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { type PreferenceControlProps, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useId } from "react";
import { messages } from "./messages.ts";
import styles from "./palette-picker.module.css";
import { PALETTE_MARK, PALETTES, Palette } from "./palettes.ts";
import { lookPlugin } from "./plugin.ts";

/** The palettes as small pages in their own colors; one picked is saved and worn at once, a refusal under them. */
export function PalettePicker({ label, description }: PreferenceControlProps) {
	const [palette, set] = usePreference(Palette);
	const { t } = useMessages(messages);
	const action = useAction();
	const name = useId();
	return (
		<li className={styles.row}>
			<fieldset className={styles.palettes} data-ram4-palettes="">
				<legend className={styles.label}>{label}</legend>
				{description === undefined ? null : <p className={styles.line}>{description}</p>}
				<div className={styles.grid}>
					{PALETTES.map((each) => (
						<label className={styles.palette} key={each}>
							<input
								checked={each === palette}
								className={styles.input}
								name={name}
								onChange={() => void action.overlap((ctx) => set(each, ctx))}
								type="radio"
								value={each}
							/>
							<Sample palette={each} />
							<span className={styles.name}>{t(each)}</span>
						</label>
					))}
				</div>
				<ErrorLine text={action.error} />
			</fieldset>
		</li>
	);
}

/** Pi, small: its rail with the row in use, what the reader said, an answer, the stroke and the ground. */
function Sample({ palette }: { readonly palette: (typeof PALETTES)[number] }) {
	return (
		<span aria-hidden className={styles.sample} {...{ [PALETTE_MARK]: palette }}>
			<span className={styles.rail}>
				<i />
				<i data-block="" />
				<i />
			</span>
			<span className={styles.page}>
				<i data-said="" />
				<i data-stroke="" />
				<i data-answer="" />
				<i data-action="" />
			</span>
			<span className={styles.ground} />
		</span>
	);
}

/** Palette: a menu page of them, the current one checked; a pick writes the person's. */
export const ChangePalette: Command = {
	id: lookPlugin.id("palette"),
	title: messages.message("palette"),
	icon: DrawIcon,
};

export function PalettePage() {
	const [palette, set] = usePreference(Palette);
	const { t } = useMessages(messages);
	const action = useAction();
	const query = useCommandMenuQuery();
	return (
		<CommandGroup title={messages.message("palette")}>
			{PALETTES.filter((each) => rankLabel(query, t(each)) > 0).map((each) => (
				<CommandItem
					icon={each === palette ? CheckIcon : undefined}
					key={each}
					onPick={() => action.run((ctx) => set(each, ctx))}
					title={t(each)}
				/>
			))}
		</CommandGroup>
	);
}

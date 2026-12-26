import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { AMOUNTS, GlassAmount } from "./amount.ts";
import { messages } from "./messages.ts";

export function AmountPicker({ label, description }: PreferenceControlProps) {
	const [amount, set] = usePreference(GlassAmount);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": GlassAmount.name }}
			description={description}
			label={label}
			onPick={set}
			options={AMOUNTS.map((value) => ({ value, label: t(value) }))}
			value={amount}
		/>
	);
}

// A session's composer as a field to dictate in: the microphone beside Send, and its line under the frame.
import { Composer } from "@earendil-works/elanor-react";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { Line, MicButton } from "./mic.tsx";

type Where = ComposerButtonProps["where"];
const fieldOf = ({ workspace, session, conversation }: Where) =>
	`composer/${JSON.stringify([workspace, session, conversation])}`;

type Value = ReturnType<ReturnType<typeof Composer.useActions>["getValue"]>;
/** Its text with a character for each chip, so a place in it is a place in the composer. */
const textOf = (value: Value) => value.map((each) => (typeof each === "string" ? each : "\uFFFC")).join("");

export function ComposerMic({ where, insert, focus }: ComposerButtonProps) {
	const actions = Composer.useActions();
	return (
		<MicButton
			field={fieldOf(where)}
			focus={focus}
			insert={insert}
			replace={(from, to) => {
				const start = textOf(actions.getValue()).lastIndexOf(from);
				return start >= 0 && actions.insert(to, { at: { start, end: start + from.length } });
			}}
			workspace={where.workspace}
		/>
	);
}

export const ComposerLine = ({ where }: ComposerButtonProps) => <Line field={fieldOf(where)} />;

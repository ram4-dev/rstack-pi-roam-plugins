// Dictation for a field of any plugin: a microphone, and the line that says what became of what was said. A field gives
// its name, how to write in it and how to change what was written; where the voice goes and how it is cleaned is each
// person's own setup. The composer of a session uses these same two (`composer.tsx`).
//
//   <Dictate field={`mail/${letter}`} insert={…} replace={…} workspace={workspace} />
//   <DictationLine field={`mail/${letter}`} />
//
// Both draw nothing while the plugin is off. Nothing here sends a message: it writes in the field.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { Field } from "./takes.ts";

const dictationWeb = plugin("ram4.dictation");

export type DictateProps = Field & {
	/** The field's own name on the page, the same each time it is shown. */
	readonly field: string;
	/** The place it is in: the person's machines are those they may use there. */
	readonly workspace: WorkspaceId;
	/** Gives the focus back to the text. */
	readonly focus?: () => void;
};
export const Dictate = dictationWeb.component<DictateProps>("dictate");
export const DictationLine = dictationWeb.component<{ readonly field: string }>("line");

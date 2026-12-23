import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import styles from "./automations.module.css";

/** A box shows what the text says: ticking it here would change nothing. */
const TASKS = { ticked: new Map<number, boolean>(), onChange: () => {} };

/** The start of an agent's answer: none of its HTML runs, and pictures show as links, so nothing is fetched. */
export function Prose({ text }: { readonly text: string }) {
	return (
		<div className={styles.prose} data-automation-prose="">
			<Markdown components={imageLinks} tasks={TASKS} text={text} />
		</div>
	);
}

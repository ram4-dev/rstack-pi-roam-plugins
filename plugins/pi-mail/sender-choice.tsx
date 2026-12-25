// What the person wants of who wrote: to be told always, or never. Pressed again, as of anybody.

import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { type Held, useAnswer } from "./use-mail.ts";

export function SenderChoice({
	held,
	account,
	thread,
}: {
	readonly held: Held;
	readonly account: string;
	readonly thread: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const read = held.can.read;
	const { value: sender, error } = useAnswer(
		`${account} ${thread}`,
		held.data.mine.beat,
		read === undefined ? undefined : (ctx) => read.sender({ account, thread }, ctx),
	);
	// On its way, and it takes a line.
	if (sender === undefined && error === undefined && read !== undefined) return <span data-mail-moving="" />;
	if (sender === undefined || sender.from === "") return null;
	const { from, said } = sender;
	return (
		<fieldset className={styles.choiceOf} data-mail-sender={said} title={from}>
			<span className={styles.muted}>{t("tellMe")}</span>
			{(["always", "never"] as const).map((each) => (
				<button
					aria-label={`${t(each)}: ${from}`}
					aria-pressed={said === each}
					className={styles.press}
					data-mail-tell={each}
					disabled={action.pending}
					key={each}
					onClick={() =>
						void action.run((ctx) => read!.tell({ account, from, said: said === each ? "" : each }, ctx))
					}
					type="button"
				>
					{t(each)}
				</button>
			))}
		</fieldset>
	);
}

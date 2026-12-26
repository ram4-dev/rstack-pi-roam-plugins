// Over what an agent was asked to see to: who has it, how it goes, and what it answered. A draft it wrote is put where
// the person writes; sending it is theirs, by the button that was always there.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, SmartToyIcon, useAction, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { EntryRendererProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import styles from "./errand.module.css";
import type { Errand, ErrandData } from "./errand-contract.ts";
import { besidesDraft, draftIn } from "./errand-text.ts";
import { messages } from "./messages.ts";
import type { ErrandsHere } from "./use-errands.ts";

export function ErrandBar({
	errand,
	errands,
	onDraft,
	onAsk,
}: {
	readonly errand: Errand;
	readonly errands: ErrandsHere;
	/** Its service takes drafts. */
	readonly onDraft: ((text: string) => Promise<void>) | undefined;
	readonly onAsk: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const { id, session, name, state, draft, ended } = errand;
	const [said, setSaid] = useState<string | "late">();
	const [drafted, setDrafted] = useState(false);
	const { answer } = errands;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `ended`: it is another answer.
	useEffect(() => {
		if (state !== "answered") return setSaid(undefined);
		let old = false;
		answer(id).then(
			(text) => old || setSaid(text === "" ? "late" : text),
			() => old || setSaid("late"),
		);
		return () => {
			old = true;
		};
	}, [answer, id, state, ended]);
	if (state === "starting") return null;
	const ready = said !== undefined && said !== "late" ? said : undefined;
	const written = ready !== undefined && draft && onDraft !== undefined ? draftIn(ready) : undefined;
	const besides = ready === undefined ? "" : written === undefined ? ready : besidesDraft(ready);
	return (
		<section aria-label={t(`errand_${state}`, name)} className={styles.bar} data-inbox-errand-state={state}>
			<div className={styles.head}>
				<span className={styles.holder}>
					<SmartToyIcon />
					<b>{t(`errand_${state}`, name)}</b>
				</span>
				<a
					className={styles.go}
					data-inbox-errand-session=""
					href={links.href({ kind: "workspace", workspace: session as WorkspaceId })}
				>
					{t("errandOpen")}
				</a>
			</div>
			{state !== "answered" ? null : said === undefined ? (
				<p className={styles.quiet}>{t("errandReading")}</p>
			) : said === "late" ? (
				<p className={styles.quiet}>{t("errandUnread")}</p>
			) : (
				<div className={styles.answer} data-inbox-errand-answer="">
					{besides === "" ? null : <Markdown components={imageLinks} text={besides} />}
					{written === undefined ? null : <blockquote className={styles.written}>{written}</blockquote>}
				</div>
			)}
			{state === "working" ? null : (
				<div className={styles.picks}>
					{written === undefined || written === "" ? null : (
						<Button
							data-inbox-errand-draft=""
							density="compact"
							disabled={action.pending || drafted}
							hierarchy="primary"
							onClick={() =>
								void action.run(async () => {
									await onDraft!(written);
									setDrafted(true);
								})
							}
						>
							{t("errandDraft")}
						</Button>
					)}
					<Button data-inbox-errand-again="" density="compact" hierarchy="secondary" onClick={onAsk}>
						{t("errandAgain")}
					</Button>
				</div>
			)}
			{drafted ? <output className={styles.quiet}>{t("errandDrafted")}</output> : null}
			<ErrorLine text={action.error} />
		</section>
	);
}

/** In the session, what its person gave it: what they want in sight, and the copy folded. */
export function ErrandBody({ entry }: EntryRendererProps<ErrandData>) {
	const { t } = useMessages(messages);
	const { about, wants, given } = entry.data;
	return (
		<div className={styles.entry} data-inbox-errand-entry={entry.data.id}>
			<p className={styles.wants}>{wants}</p>
			<details>
				<summary>
					{t("errandGiven")}: {about}
				</summary>
				<p className={styles.wants}>{given}</p>
			</details>
		</div>
	);
}

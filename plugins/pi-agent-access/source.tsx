// What agents wrote and waits for its person, for the Inbox: each draft, and each reader with an answer nobody saw.
// Opened, it is the same card as beside the mail it is of.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import styles from "./access.module.css";
import { ReaderChat } from "./chat.tsx";
import { DraftCard } from "./drafts.tsx";
import { useInstead } from "./elsewhere.ts";
import { messages } from "./messages.ts";
import { AccessIcon } from "./parts.tsx";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";
import { useAccess } from "./use-access.ts";

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const desk = useAccess(workspace)?.desk;
	const plain = { person: "", group: false, unread: 1, waits: true, muted: false, why: "agent" } as const;
	const drafts = (desk?.drafts ?? []).map(
		(draft): SourceRow => ({
			...{ ...plain, id: `draft ${draft.id}`, at: draft.at, start: draft.text.slice(0, 200), acts: ["done"] },
			who: draft.kind === "note" ? t("noteBy", draft.captain) : t("draftBy", draft.captain),
			...(draft.scope === undefined ? {} : { subject: draft.scope.name }),
			reason: t("waitsForYou"),
		}),
	);
	const readers = (desk?.readers ?? []).flatMap((reader): SourceRow[] => {
		const last = reader.turns.findLast(({ who }) => who === "reader");
		if (reader.unseen === 0 || last === undefined) return [];
		return [
			{
				...{ ...plain, id: `reader ${reader.id}`, at: last.at, start: last.text.slice(0, 200), acts: ["done"] },
				...{
					who: reader.captain === "" ? t("reader") : t("readerOf", reader.captain),
					subject: reader.scopes[0]?.name ?? "",
					reason: t("answered"),
				},
			},
		];
	});
	const sought = ask.words.trim().toLowerCase();
	const rows = [...drafts, ...readers].filter(
		({ who, subject = "", start }) =>
			ask.people.length === 0 && `${who} ${subject} ${start}`.toLowerCase().includes(sought),
	);
	const answer: SourceAnswer = {
		...{ state: "on", rows, more: false, waits: rows.length, account: { name: "", address: "" } },
		act: async () => async () => undefined,
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
	return null;
};

const View: Source["View"] = ({ workspace, id }) => {
	const { t } = useMessages(messages);
	const access = useAccess(workspace);
	if (access === undefined) return null;
	const [kind, which] = id.split(" ");
	const draft = access.desk.drafts.find((each) => kind === "draft" && each.id === which);
	const reader = access.desk.readers.find((each) => kind === "reader" && each.id === which);
	return (
		<div className={styles.overview} data-access-one={kind}>
			{draft === undefined ? null : (
				<DraftCard
					answers={access.answers.find((each) => each.draft === draft.id)?.message}
					can={access.can}
					draft={draft}
				/>
			)}
			{reader === undefined ? null : <ReaderChat access={access} reader={reader} whole workspace={workspace} />}
			{draft === undefined && reader === undefined ? <p className={styles.muted}>{t("noDrafts")}</p> : null}
		</div>
	);
};
export const SOURCE: Source = {
	...{ id: "access", name: messages.message("access"), Icon: AccessIcon, asides: true, Feed, View },
};

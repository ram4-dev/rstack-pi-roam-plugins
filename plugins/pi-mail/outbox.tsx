// What was sent and is still on its way, or didn't make it: said wherever the person is, until it is over.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { LetterLine } from "./contract.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { useSendTrouble } from "./parts.tsx";
import type { Held } from "./use-mail.ts";

const SHOWN_MS = 5_000;
/** Its copy is given this long before it is told that it isn't there. */
const COPY_MS = 60_000;

/** `open`: those already in front of the person. `onSee`: takes them to one. */
export function Outbox({
	held,
	open,
	onSee,
}: {
	readonly held: Held;
	readonly open: (line: LetterLine) => boolean;
	readonly onSee?: (line: LetterLine) => void;
}) {
	const { t } = useMessages(messages);
	const say = useSendTrouble();
	const action = useAction();
	const lines = held.data.letters;
	/** Seen on their way by this page: that they went is told once. */
	const watched = useRef(new Set<string>());
	const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => {
		const went = lines.filter(({ id, state }) => {
			if (state === "queued" || state === "sending" || state === "unknown") watched.current.add(id);
			return state === "sent" && watched.current.delete(id);
		});
		if (went.length === 0) return;
		setFresh((before) => new Set([...before, ...went.map(({ id }) => id)]));
		setTimeout(
			() => setFresh((before) => new Set([...before].filter((id) => !went.some((each) => each.id === id)))),
			SHOWN_MS,
		);
	}, [lines]);
	const shown = lines.filter((line) => {
		const { state, copied, changed, id, note } = line;
		if (state === "sent") return note !== "" || fresh.has(id) || (!copied && Date.now() - changed > COPY_MS);
		return state === "queued" || state === "sending" || (state !== "draft" && !open(line));
	});
	if (shown.length === 0) return null;
	const wordsOf = ({ id, state, to: all, trouble, people, note, went, from }: LetterLine): string => {
		if (note === "swapped") return t("wentSwapped", went, from);
		if (note === "found") return t("wentFound");
		const whom = all.split(", ");
		const to = whom.length < 4 ? all : `${whom.slice(0, 3).join(", ")} +${whom.length - 3}`;
		if (state === "queued") return t("goesSoon", to);
		if (state === "sending") return t("sendingTo", to);
		if (state === "sent") return fresh.has(id) ? t("sentTo", to) : t("sentNoCopy");
		if (state === "unknown") return t("maybeGone");
		return `${t("didntGo")} ${trouble === undefined ? "" : say(trouble, people)}`;
	};
	return (
		<div className={styles.outbox}>
			{shown.map((line) => (
				<output className={styles.sending} data-mail-note-of={line.note} data-mail-out={line.state} key={line.id}>
					<span className={styles.sendingWords}>
						{line.state === "failed" || line.state === "unknown" || line.note !== "" ? (
							<b>{line.subject === "" ? t("noSubject") : line.subject}: </b>
						) : null}
						{wordsOf(line)}
					</span>
					{line.state === "queued" ? (
						<Button
							data-mail-unsend=""
							density="compact"
							hierarchy="secondary"
							onClick={() => void action.run((ctx) => held.can.write!.unsend({ id: line.id }, ctx))}
						>
							{t("undo")}
						</Button>
					) : null}
					{line.note === "" && (line.state !== "sent" || fresh.has(line.id)) ? null : (
						<Button
							data-mail-noticed=""
							density="compact"
							hierarchy="secondary"
							onClick={() => void action.run((ctx) => held.can.write!.noticed({ id: line.id }, ctx))}
						>
							{t("seen")}
						</Button>
					)}
					{(line.state === "failed" || line.state === "unknown") && onSee !== undefined ? (
						<Button data-mail-see="" density="compact" hierarchy="secondary" onClick={() => onSee(line)}>
							{t("seeIt")}
						</Button>
					) : null}
				</output>
			))}
			<ErrorLine text={action.error} />
		</div>
	);
}

// A draft that waits for its person: whole, with where it goes beside what sends it.

import { Button, Notice, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, SmartToyIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import styles from "./access.module.css";
import type { Draft } from "./contract.ts";
import { messages } from "./messages.ts";
import type { Mine } from "./use-access.ts";

const LINK = /https?:\/\/([^\s/?#)\]>"]+)/gi;
/** What shows as nothing, or turns around what is beside it. */
const HIDDEN =
	/\u00ad|\u034f|\u061c|[\u115f\u1160\u180e\u3164\ufeff\uffa0]|[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f]|[\u{e0000}-\u{e0fff}]/u;

export function DraftCard({ draft, can }: { readonly draft: Draft; readonly can: Mine["can"] }) {
	const { t } = useMessages(messages);
	/** What the person reads: it goes only if it is still what the agent left. */
	const [seen, setSeen] = useState(draft);
	const [text, setText] = useState(draft.text);
	const [changed, setChanged] = useState(false);
	const [copied, setCopied] = useState(false);
	const action = useAction();
	const newer = draft.revision !== seen.revision || draft.to !== seen.to;
	const show = () => {
		setSeen(draft);
		setText(draft.text);
		setChanged(true);
		setCopied(false);
	};
	// Written again while the person hadn't touched it: the new one shows, and says so.
	if (newer && text === seen.text) show();
	const send = () =>
		void action.run(async (ctx) => {
			const answer = await can.send({ draft: seen.id, revision: seen.revision, to: seen.to, text }, ctx);
			if (answer === "changed") show();
		});
	const field = useRef<HTMLTextAreaElement>(null);
	const copy = async () => setCopied(await copiedFrom(text, field.current));
	const links = [...new Set([...text.matchAll(LINK)].map(([, name]) => name!))];
	const note = draft.kind === "note";
	return (
		<section
			aria-label={note ? t("noteBy", draft.captain) : t("draftBy", draft.captain)}
			className={styles.draft}
			data-access-draft={draft.kind}
		>
			<div className={styles.line}>
				<SmartToyIcon />
				<span className={styles.name}>{note ? t("noteBy", draft.captain) : t("draftBy", draft.captain)}</span>
				<span className={styles.muted}>{t("at", draft.at)}</span>
			</div>
			<TextArea
				aria-label={t("draftText")}
				className={styles.text!}
				ref={field}
				data-access-text=""
				onValueChange={(value: string) => {
					setText(value);
					setCopied(false);
				}}
				value={text}
			/>
			{links.length === 0 ? null : <p className={styles.muted}>{t("links", links.join(", "))}</p>}
			{HIDDEN.test(text) ? <Warn text={t("hidden")} /> : null}
			{changed ? <Warn text={t("changed")} /> : null}
			<div className={styles.foot}>
				<span className={styles.goes} data-access-goes="">
					{!draft.sends ? t("noSend") : note ? null : seen.to}
				</span>
				<Button
					data-access-discard=""
					hierarchy="tertiary"
					onClick={() => void action.run(async (ctx) => void (await can.discard({ draft: draft.id }, ctx)))}
				>
					{t("discard")}
				</Button>
				{draft.sends ? (
					<Button data-access-send="" disabled={text.trim() === ""} onClick={send} pending={action.pending}>
						{t(note ? "pass" : "send")}
					</Button>
				) : (
					<Button data-access-copy="" disabled={text.trim() === ""} onClick={() => void copy()}>
						{t(copied ? "copiedNow" : "copy")}
					</Button>
				)}
			</div>
			<ErrorLine text={action.error} />
		</section>
	);
}

/** Pi opened by a plain `http` address has no clipboard of the browser's: then the field itself is copied. */
async function copiedFrom(text: string, field: HTMLTextAreaElement | null): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		field?.select();
		return document.execCommand("copy");
	}
}

function Warn({ text }: { readonly text: string }) {
	return (
		<Notice.Root live semantic="warning">
			<Notice.Icon />
			<Notice.Title>{text}</Notice.Title>
		</Notice.Root>
	);
}

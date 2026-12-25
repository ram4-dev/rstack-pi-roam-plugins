// A draft that waits for its person: whole, with where it goes beside what sends it.

import { Button, Notice, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, SmartToyIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import styles from "./access.module.css";
import { ReadingLine } from "./chat.tsx";
import type { Draft } from "./contract.ts";
import type { Writes } from "./mail.web.ts";
import { messages } from "./messages.ts";
import type { Held } from "./use-access.ts";
import { hidden, sites } from "./warnings.ts";

/** For so long what just came under a finger doesn't answer to it: it was on its way to something else. */
const SETTLE_MS = 800;

export function DraftCard({
	draft,
	can,
	answers,
	onWrite,
}: {
	readonly draft: Draft;
	readonly can: Held["can"];
	/** To the person's own editor, where they send it or not (`Writes`, mail.web.ts). */
	readonly onWrite?: Writes["onWrite"];
	/** The message it was written for; undefined: it isn't known. */
	readonly answers?: string | undefined;
}) {
	const { t } = useMessages(messages);
	/** What the person reads, until they ask for another: nothing takes its place by itself, under their eyes or finger. */
	const [seen, setSeen] = useState(draft);
	const [text, setText] = useState(draft.text);
	const [copied, setCopied] = useState(false);
	/** The one that has been in sight for long enough. By which it is, and not by a yes or no that the next would find. */
	const [ready, setReady] = useState<Draft>();
	const settled = ready === seen;
	const action = useAction();
	const note = draft.kind === "note";
	const newer = draft.revision !== seen.revision || draft.to !== seen.to || draft.sends !== seen.sends;
	// Each draft that comes to show waits again.
	useEffect(() => {
		const timer = setTimeout(() => setReady(seen), SETTLE_MS);
		return () => clearTimeout(timer);
	}, [seen]);
	const show = () => {
		setSeen(draft);
		setText(draft.text);
		setCopied(false);
	};
	// The server says no by itself if it isn't what is seen: what it is now shows as soon as it is known.
	const send = () =>
		void action.run(async (ctx) => {
			await can.send({ draft: seen.id, revision: seen.revision, to: seen.to, text }, ctx);
		});
	/** Once it is there it waits no more here; if it couldn't be taken, it stays. */
	const take = () =>
		void action.run(async (ctx) => {
			if (await onWrite!(text, answers)) await can.discard({ draft: seen.id }, ctx);
		});
	const writes = onWrite !== undefined && !seen.sends && !note;
	const field = useRef<HTMLTextAreaElement>(null);
	const copy = async () => setCopied(await copiedFrom(text, field.current));
	const links = sites(text);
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
			<ReadingLine reading={seen.reading} />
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
			{hidden(text) ? <Warn text={t("hidden")} /> : null}
			{newer ? (
				<Notice.Root data-access-newer="" live semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("newer")}</Notice.Title>
					<Notice.Actions>
						<Notice.Action onClick={show}>{t("showNewer")}</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			) : null}
			<div className={styles.foot}>
				<span className={styles.goes} data-access-goes="">
					{writes ? t("goesToEditor") : !seen.sends ? t("noSend") : note ? null : seen.to}
				</span>
				<Button
					data-access-discard=""
					hierarchy="tertiary"
					onClick={() => void action.run(async (ctx) => void (await can.discard({ draft: draft.id }, ctx)))}
				>
					{t("discard")}
				</Button>
				{writes ? (
					<Button
						data-access-write=""
						disabled={newer || !settled || text.trim() === ""}
						onClick={take}
						pending={action.pending}
					>
						{t("toEditor")}
					</Button>
				) : seen.sends ? (
					<Button
						data-access-send=""
						disabled={newer || !settled || text.trim() === ""}
						onClick={send}
						pending={action.pending}
					>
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

// A mail being written, in its conversation or alone. It goes out by one button and by nothing else, with who it is from
// and whom it goes to in sight above it.

import { Button, IconButton, Input, Notice } from "@earendil-works/elanor-react";
import {
	CloseSmallIcon,
	ConfirmSheet,
	DeleteIcon,
	ErrorLine,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Choice } from "./choice.tsx";
import { type Letter, MOST_BYTES, MOST_PEOPLE, type Sender } from "./contract.ts";
import { Editor } from "./editor.tsx";
import { AttachFileIcon, SendIcon } from "./icons.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { useSendTrouble } from "./parts.tsx";
import { isSame, type Someone, shown } from "./people.ts";
import { PeopleField } from "./people-field.tsx";
import { useLetter, type Words } from "./use-letter.ts";
import { type Held, useAnswer } from "./use-mail.ts";

const TITLES = { new: "newMail", answer: "answer", all: "answerAll", forward: "forward" } as const;
/** What just came under a finger doesn't answer to it: it was on its way to something else. */
const SETTLE_MS = 500;
const NOBODY: readonly Sender[] = [];

export function Composer({
	id,
	begun,
	held,
	focus = 0,
	bringing = false,
	flushes,
	onGone,
}: {
	readonly id: string;
	/** As it was begun, by this page. */
	readonly begun?: Letter | undefined;
	readonly held: Held;
	/** Goes up each time the person asks for it. */
	readonly focus?: number;
	/** Files of the message it hands on are still on their way. */
	readonly bringing?: boolean;
	/** Where it says how to have all of it kept, for whoever is about to write in it too (`useLetter`). */
	readonly flushes?: Map<string, () => Promise<boolean>>;
	/** Sent, or thrown away. */
	readonly onGone: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useSendTrouble();
	const action = useAction();
	const of = useLetter(held, id, begun);
	const { letter, words, saving, gone, turn, change: put, reload, now, settle, flush } = of;
	useEffect(() => {
		flushes?.set(id, flush);
		return () => void flushes?.delete(id);
	});
	const write = held.can.write;
	const [refused, setRefused] = useState<string>();
	/** What stopped it may be mended by this. */
	const change: typeof put = (part) => {
		setRefused(undefined);
		put(part);
	};
	const [more, setMore] = useState(false);
	const [asked, setAsked] = useState<"discard" | "again" | "from">();
	const [attaching, setAttaching] = useState<string>();
	const [settled, setSettled] = useState(false);
	const left = useRef<Record<string, string>>({});
	const picker = useRef<HTMLInputElement>(null);
	const { value: senders = NOBODY } = useAnswer(
		"senders",
		held.data.mine.beat,
		write === undefined ? undefined : (ctx) => write.senders({}, ctx),
	);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(true), SETTLE_MS);
		return () => clearTimeout(timer);
	}, []);
	const over = useRef(onGone);
	over.current = onGone;
	const state = letter?.state;
	const going = state === "queued" || state === "sending" || state === "sent";
	useEffect(() => {
		if (going) over.current();
	}, [going]);
	if (write === undefined || going) return null;
	if (gone) return <p className={styles.muted}>{t("draftGone")}</p>;
	if (letter === undefined || words === undefined) return null;

	const { how, files, quote, instead, trouble, people, code } = letter;
	const { from, account, to, cc, bcc, subject, body, quoted } = words;
	const doubt = state === "unknown";
	/** How what it is from now stands, which may not be what it was from when it was last kept. */
	const known = senders.find((each) => each.account === account && isSame(each.address, from.address));
	const stands = known?.stands ?? (isSame(letter.from.address, from.address) ? letter.stands : "new");
	const kind = held.data.mine.accounts.find((each) => each.id === account)?.kind;
	const main = held.data.mine.accounts.find((each) => each.id === account)?.address ?? letter.main;
	const send = (again: boolean, sure = again) =>
		void action.run(async (ctx) => {
			setRefused(undefined);
			// What was still being typed as an address becomes one, or stops it.
			await new Promise((resolve) => setTimeout(resolve));
			const wrong = Object.values(left.current).filter(Boolean);
			let seen: Pick<Letter, "account" | "from" | "to" | "cc" | "bcc" | "subject"> = letter;
			let at = letter.rev;
			if (!again) {
				if (wrong.length > 0) return setRefused(t("wrongAddress", wrong.join(", ")));
				const missing = lacks(now().words!);
				if (missing !== undefined) return setRefused(t(missing));
				// All of it, also what was written while it was being kept.
				if (!(await flush())) return;
				seen = now().words!;
				at = now().rev;
			}
			const said = await write.send(
				{
					...{ id, rev: at, account: seen.account, from: seen.from.address },
					...{ to: [...seen.to], cc: [...seen.cc], bcc: [...seen.bcc], subject: seen.subject },
					...{ files: files.map((each) => each.id), again, sure },
				},
				ctx,
			);
			if (said.kind === "trouble") return setRefused(say(said.trouble));
			if (said.kind === "unsure") return setAsked("from");
			if (said.kind === "changed") {
				await reload();
				return setRefused(t("changedElsewhere"));
			}
			of.over();
			onGone();
		});
	const discard = async (ctx: Parameters<Parameters<typeof action.run>[0]>[0]) => {
		of.over();
		await write.discard({ id }, ctx);
		onGone();
	};
	const attach = (chosen: readonly File[]) =>
		void action.run(async (ctx) => {
			setRefused(undefined);
			for (const file of chosen) {
				if (files.reduce((sum, { size }) => sum + size, file.size) > MOST_BYTES) return setRefused(t("sBig"));
				setAttaching(file.name);
				try {
					const there = await write.attach({ id, name: file.name.slice(-255) || "archivo", size: file.size }, ctx);
					if (there.kind === "trouble") return setRefused(say(there.trouble));
					const { ok, status } = await fetch(there.url, { method: "PUT", body: file });
					if (!ok) return setRefused(status === 413 ? t("sBig") : t("notAttached", file.name));
					await reload();
				} catch {
					return setRefused(t("notAttached", file.name));
				} finally {
					setAttaching(undefined);
				}
			}
		});
	const reason = trouble === undefined ? undefined : say(trouble, people);
	const told = (title: string, text: ReactNode, acts?: ReactNode) => (
		<Notice.Root data-mail-letter-state={state} live semantic="warning">
			<Notice.Icon />
			<Notice.Title>
				<b>{title}</b> {text}
				{code === "" ? null : ` ${t("sCode", code)}`}
			</Notice.Title>
			{acts === undefined ? null : <Notice.Actions>{acts}</Notice.Actions>}
		</Notice.Root>
	);
	const confirms =
		asked === undefined ? null : asked === "discard" ? (
			<ConfirmSheet
				act={t(doubt ? "forget" : "discardDraft")}
				data={{ "data-mail-ask": "discard" }}
				onClose={() => setAsked(undefined)}
				onConfirm={discard}
				text={t(doubt ? "forgetText" : "discardText")}
				title={t(doubt ? "maybeGone" : "discardTitle")}
			/>
		) : asked === "from" ? (
			<ConfirmSheet
				act={t("send")}
				danger={false}
				data={{ "data-mail-ask": "from" }}
				onClose={() => setAsked(undefined)}
				onConfirm={async () => send(false, true)}
				text={`${stands === "no" ? `${t("fromNo", from.address)} ` : ""}${t(
					kind === "gmail" ? "fromGmail" : "fromApple",
					from.address,
					main,
				)}`}
				title={t("fromTitle", from.address)}
			/>
		) : (
			<ConfirmSheet
				act={t("sendAgain")}
				data={{ "data-mail-ask": "again" }}
				onClose={() => setAsked(undefined)}
				onConfirm={async () => send(true)}
				text={t("sendAgainText")}
				title={t("sendAgainTitle")}
			/>
		);
	const cited =
		quote === null ? null : (
			<details className={styles.cited} data-mail-quote={quoted ? "in" : "out"}>
				<summary>{t("quoted")}</summary>
				<p className={quoted ? styles.quote : `${styles.quote} ${styles.muted}`}>
					{`${quote.head}\n\n${quote.text}`}
				</p>
				{doubt ? null : (
					<Button
						data-mail-quoting=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => change({ quoted: !quoted })}
					>
						{t(quoted ? "noQuote" : "withQuote")}
					</Button>
				)}
			</details>
		);

	// It may have gone: it is only looked at, and nothing in it changes what a second one would say.
	if (doubt)
		return (
			<section aria-label={t(TITLES[how])} className={styles.composer} data-mail-composer={how}>
				{told(
					t("maybeGone"),
					`${reason === undefined || trouble === "network" ? "" : `${reason} `}${t("maybeGoneText")}`,
				)}
				<p className={styles.muted}>{`${t("to")}: ${[...to, ...cc, ...bcc].map(shown).join(", ")}`}</p>
				<p className={styles.name}>{subject === "" ? t("noSubject") : subject}</p>
				<Read html={body} />
				{cited}
				<div className={styles.actions}>
					<Button
						data-mail-again=""
						disabled={action.pending}
						hierarchy="secondary"
						onClick={() => setAsked("again")}
					>
						{t("sendAgain")}
					</Button>
					<Button data-mail-discard="" hierarchy="tertiary" onClick={() => setAsked("discard")}>
						{t("forget")}
					</Button>
				</div>
				<ErrorLine text={refused ?? action.error} />
				{confirms}
			</section>
		);

	const choices = [
		...senders,
		...(from.address === "" || senders.some((each) => each.account === account && isSame(each.address, from.address))
			? []
			: [{ account, ...from, stands }]),
	];
	const keyOf = (each: { readonly account: string; readonly address: string }) => `${each.account} ${each.address}`;
	const names = new Map(held.data.mine.accounts.map((each) => [each.id, each.name]));
	const copies = more || cc.length + bcc.length > 0;
	const titled = how === "new" || how === "forward";
	const whom = (name: "to" | "cc" | "bcc", people: readonly Someone[]) => (
		<PeopleField
			focus={focus > 0 && name === "to" && people.length === 0}
			held={held}
			key={`${name} ${turn}`}
			label={t(name)}
			name={name}
			onChange={(now) => change({ [name]: now })}
			onLeft={(words) => {
				left.current[name] = words;
			}}
			people={people}
		/>
	);
	return (
		<section
			aria-label={t(TITLES[how])}
			className={styles.composer}
			data-mail-composer={how}
			// Written here, an «e» archives nothing in the list this is shown by.
			onKeyDown={(event) => {
				if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
			}}
		>
			<header className={styles.composerHead}>
				<h4 className={styles.name}>{t(TITLES[how])}</h4>
				<output className={styles.muted} data-mail-saving={saving}>
					{saving === "saving" ? t("saving") : saving === "saved" && now().rev > 0 ? t("saved") : ""}
				</output>
				<IconButton
					aria-label={t("discardDraft")}
					data-mail-discard=""
					hierarchy="tertiary"
					onClick={() => {
						if (body === "" && files.length === 0) void action.run(discard);
						else setAsked("discard");
					}}
					title={t("discardDraft")}
				>
					<DeleteIcon />
				</IconButton>
			</header>
			{state === "failed" ? told(t("didntGo"), reason) : null}
			{saving === "clash" ? (
				<Notice.Root data-mail-clash="" live semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("changedElsewhere")}</Notice.Title>
					<Notice.Actions>
						<Notice.Action data-mail-clash-other="" onClick={() => settle(false)}>
							{t("seeOther")}
						</Notice.Action>
						<Notice.Action data-mail-clash-mine="" onClick={() => settle(true)}>
							{t("keepThis")}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			) : null}
			<div className={styles.whom} data-mail-from={from.address}>
				<span className={styles.fieldName}>{t("from")}</span>
				<Choice
					data-mail-sender=""
					groups={[
						{
							id: "senders",
							options: [
								...(from.address === "" ? [{ value: "", name: t("chooseFrom") }] : []),
								...choices.map((each) => ({
									value: keyOf(each),
									name: names.size > 1 ? `${each.address} · ${names.get(each.account) ?? ""}` : each.address,
								})),
							],
						},
					]}
					label={t("from")}
					onChange={(value) => {
						const next = choices.find((each) => keyOf(each) === value);
						if (next !== undefined)
							change({ account: next.account, from: { name: next.name, address: next.address } });
					}}
					value={from.address === "" ? "" : keyOf({ account, address: from.address })}
				/>
				{from.address === "" ? (
					letter.unfit === "" ? null : (
						<p className={styles.aside} data-mail-stands="unfit">
							{t("fromUnfit", letter.unfit)}
						</p>
					)
				) : stands === "yes" ? null : (
					<p className={styles.aside} data-mail-stands={stands}>
						{stands === "taken" ? t("fromTaken") : t(stands === "no" ? "fromNo" : "fromNew", from.address)}
					</p>
				)}
			</div>
			{whom("to", to)}
			{instead === null ||
			!to.some(({ address }) => instead.asked.some((each) => isSame(each.address, address))) ? null : (
				<Notice.Root data-mail-instead={instead.sender.address} live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>
						{t("elsewhereTo", instead.asked.map(({ address }) => address).join(", "), instead.sender.address)}
					</Notice.Title>
					<Notice.Actions>
						<Notice.Action
							data-mail-answer-sender=""
							onClick={() =>
								change({
									to: [
										instead.sender,
										...to.filter(
											({ address }) =>
												!isSame(address, instead.sender.address) &&
												!instead.asked.some((each) => isSame(each.address, address)),
										),
									],
								})
							}
						>
							{t("answerSender", instead.sender.address)}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			)}
			{copies ? (
				<>
					{whom("cc", cc)}
					{whom("bcc", bcc)}
				</>
			) : null}
			{titled || more ? (
				<div className={styles.whom}>
					<span className={styles.fieldName}>{t("subject")}</span>
					<Input
						aria-label={t("subject")}
						data-mail-subject=""
						maxLength={500}
						onValueChange={(value: string) => change({ subject: value })}
						value={subject}
					/>
				</div>
			) : null}
			{copies && (titled || more) ? null : (
				<div className={styles.flush}>
					<Button data-mail-more-people="" density="compact" hierarchy="tertiary" onClick={() => setMore(true)}>
						{t(titled ? "copies" : "moreFields")}
					</Button>
				</div>
			)}
			<Editor focus={to.length > 0 ? focus : 0} html={body} key={turn} onChange={(html) => change({ body: html })}>
				<Button
					data-mail-attach=""
					density="compact"
					disabled={attaching !== undefined || bringing}
					hierarchy="tertiary"
					onClick={() => picker.current?.click()}
				>
					<AttachFileIcon />
					{t("attach")}
				</Button>
			</Editor>
			<input
				hidden
				multiple
				onChange={({ currentTarget }) => {
					const chosen = [...(currentTarget.files ?? [])];
					currentTarget.value = "";
					attach(chosen);
				}}
				ref={picker}
				type="file"
			/>
			{files.map((file) => (
				<div className={styles.attached} data-mail-attached={file.name} key={file.id}>
					<AttachFileIcon />
					<span className={styles.fileName}>{file.name}</span>
					<span className={styles.muted}>{t("size", file.size)}</span>
					<IconButton
						aria-label={t("takeOut", file.name)}
						density="compact"
						hierarchy="tertiary"
						onClick={() =>
							void action.run(async (ctx) => {
								await write.detach({ id, file: file.id }, ctx);
								await reload();
							})
						}
					>
						<CloseSmallIcon />
					</IconButton>
				</div>
			))}
			{attaching !== undefined || bringing ? (
				<output className={styles.muted}>
					{attaching === undefined ? t("bringingFiles") : t("uploading", attaching)}
				</output>
			) : null}
			{cited}
			{saving === "failed" ? <ErrorLine text={t("notSaved")} /> : null}
			<ErrorLine text={refused ?? action.error} />
			<div className={styles.goes}>
				<Button
					data-mail-send=""
					disabled={!settled || bringing || attaching !== undefined || saving === "clash"}
					onClick={() => send(false)}
					pending={action.pending}
				>
					<SendIcon />
					{t("send")}
				</Button>
			</div>
			{confirms}
		</section>
	);
}

/** What it can't go without. */
function lacks({ from, to, cc, bcc }: Words): "toNobody" | "chooseFrom" | "tooManyPeople" | undefined {
	const total = to.length + cc.length + bcc.length;
	if (total === 0) return "toNobody";
	return from.address === "" ? "chooseFrom" : total > MOST_PEOPLE ? "tooManyPeople" : undefined;
}
/** Its words, to look at. */
function Read({ html }: { readonly html: string }) {
	const text = new DOMParser().parseFromString(html.replace(/<(div|li|br)\b/g, "\n<$1"), "text/html").body.textContent;
	return <p className={styles.text}>{(text ?? "").trim()}</p>;
}

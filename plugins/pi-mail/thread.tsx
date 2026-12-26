// A conversation: which account and address it arrived at, its messages, and what to do with it.

import { Button, IconButton, Notice } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArchiveIcon,
	DeleteIcon,
	ErrorLine,
	InboxIcon,
	ReplyIcon,
	SheetFrame,
	useAction,
	useHost,
	useMessages,
	useRegistry,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MailAgentParts } from "./agent-parts.web.ts";
import { Body } from "./body.tsx";
import { Composer } from "./composer.tsx";
import type { ACTIONS, Account, Letter, Message, Thread } from "./contract.ts";
import { AttachFileIcon, DriveFileMoveIcon, LabelIcon, MarkEmailUnreadIcon, StarIcon } from "./icons.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { AccountMark, Hint, useSendTrouble, useTrouble } from "./parts.tsx";
import { unlike } from "./people.ts";
import { threadOf } from "./route.ts";
import { SOURCE, scopeOf } from "./scope.ts";
import { SenderChoice } from "./sender-choice.tsx";
import { addressesOf, type Held, useAnswer, useTongue } from "./use-mail.ts";

/** The keys the board listens to (`KEYS`, board.tsx), by what they do. */
const SHORT: Readonly<Record<string, string>> = { archive: "e", trash: "#", unread: "u", star: "s" };
type Act = (typeof ACTIONS)[number];
/** What was done, and what takes it back. */
export type Done = {
	readonly says: "archived" | "deleted" | "moved" | "tooLate" | "settled";
	readonly undo?: { readonly account: string; readonly thread: string; readonly batch: string };
	/** Only put aside here (`settled`): the conversation, to take it back or say more of who wrote. */
	readonly of?: { readonly account: string; readonly thread: string };
};

export function ThreadView({
	id,
	workspace,
	held,
	place,
	seen,
	look = 0,
	onName,
	onClose,
	onDone,
}: {
	readonly id: string;
	readonly workspace: WorkspaceId;
	readonly held: Held;
	/** Where the person came from: in the trash, what is there is what is meant. */
	readonly place: string;
	/** Whether it is the tab the person looks at. */
	readonly seen: boolean;
	/** Goes up each time the person asks for it, though it was already in sight. */
	readonly look?: number;
	/** What it is about, once it is known. */
	readonly onName?: ((subject: string) => void) | undefined;
	readonly onClose: () => void;
	readonly onDone: (done: Done) => void;
}) {
	const { t } = useMessages(messages);
	const { beat, ready, accounts } = held.data.mine;
	const read = held.can.read;
	const at = threadOf(id);
	const account = accounts.find((each) => each.id === at?.account);
	const asked = at === undefined || account === undefined || read === undefined ? undefined : at;
	const { value: thread, error } = useAnswer(
		id,
		beat,
		asked === undefined ? undefined : (ctx) => read!.thread({ account: asked.account, thread: asked.thread }, ctx),
	);
	if (error !== undefined) return <ErrorLine text={error} />;
	if (!ready || (asked !== undefined && thread === undefined)) return null;
	if (asked === undefined || thread === undefined || "kind" in thread)
		return (
			<div className={styles.thread} data-mail-gone="">
				<p className={styles.muted}>{t("gone")}</p>
				<div className={styles.actions}>
					<Button hierarchy="secondary" onClick={onClose}>
						{t("close")}
					</Button>
				</div>
			</div>
		);
	return (
		<Opened
			account={account!}
			held={held}
			onClose={onClose}
			onDone={onDone}
			onName={onName}
			place={place}
			seen={seen}
			look={look}
			thread={thread}
			threadId={asked.thread}
			workspace={workspace}
		/>
	);
}

function Opened({
	account,
	thread,
	threadId,
	workspace,
	held,
	place,
	seen,
	look = 0,
	onName,
	onClose,
	onDone,
}: {
	readonly account: Account;
	readonly thread: Thread;
	readonly threadId: string;
	readonly workspace: WorkspaceId;
	readonly held: Held;
	readonly place: string;
	readonly seen: boolean;
	/** Goes up each time the person asks for it, though it was already in sight. */
	readonly look?: number;
	/** What it is about, once it is known. */
	readonly onName?: ((subject: string) => void) | undefined;
	readonly onClose: () => void;
	readonly onDone: (done: Done) => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const host = useHost();
	const [refused, setRefused] = useState<string>();
	/** A step of the page's history: Back closes it. */
	const sheet = useSheet();
	const { subject, labels, starred, unread, places, folder } = thread;
	const parts = useRegistry(MailAgentParts);
	const naming = useRef(onName);
	naming.current = onName;
	useEffect(() => naming.current?.(subject), [subject]);
	const write = held.can.write;
	const sayWhy = useSendTrouble();
	const tongue = useTongue();
	/** What was begun from here and nothing was written in yet: with words, it is in the desk's own list. */
	const [begun, setBegun] = useState<{ readonly letter: Letter; readonly times: number }>();
	/** Its own: what is being done with the conversation, or its being marked as read, doesn't swallow an answer. */
	const beginning = useAction();
	const marking = useAction();
	const [cant, setCant] = useState<string>();
	/** The letter whose message nobody could tell. */
	const [guessed, setGuessed] = useState("");
	const flushes = useRef(new Map<string, () => Promise<boolean>>());
	const [bringing, setBringing] = useState(false);
	const waits = held.data.letters
		.filter(
			(line) =>
				line.thread === threadId &&
				line.home === account.id &&
				(line.state === "draft" || line.state === "failed" || line.state === "unknown"),
		)
		.map(({ id }) => id)
		.reverse();
	const going = held.data.letters.some(({ id, state }) => id === begun?.letter.id && state !== "draft");
	const letters =
		begun === undefined || going || waits.includes(begun.letter.id) ? waits : [...waits, begun.letter.id];
	/** `text`: words to begin with; `key`: the message they answer, instead. Answers whether it began. */
	const start = async (
		how: "answer" | "all" | "forward",
		message: Message,
		text?: string,
		key?: string,
	): Promise<boolean> => {
		setCant(undefined);
		let done = false;
		await beginning.run(async (ctx) => {
			// What is being written here goes first: the other words are put above it, and not in its place.
			if (text !== undefined)
				for (const flush of [...flushes.current.values()]) if (!(await flush())) return setCant(t("clashFirst"));
			const letter = await write!.begin(
				{
					...{ account: account.id, how, ...tongue },
					...(key === undefined ? { message: message.id } : { of: { thread: threadId, key } }),
					...(text === undefined ? {} : { text }),
				},
				ctx,
			);
			if ("kind" in letter) return setCant(sayWhy(letter.trouble));
			done = true;
			if (text !== undefined && key === undefined) setGuessed(letter.id);
			setBegun((before) => ({ letter, times: (before?.times ?? 0) + 1 }));
			if (how !== "forward" || letter.files.length > 0 || message.files.length === 0) return;
			setBringing(true);
			try {
				for (const { part } of message.files) {
					const said = await write!.bring({ id: letter.id, message: message.id, part }, ctx);
					if (said.kind === "trouble") return setCant(sayWhy(said.trouble));
				}
			} finally {
				setBringing(false);
			}
		});
		return done;
	};
	const last = thread.messages.at(-1);
	/** This conversation, as agents may be let into it. */
	const of = {
		...{ workspace, source: SOURCE, name: subject === "" ? t("noSubject") : subject },
		scope: scopeOf({ kind: "thread", account: account.id, id: threadId }),
	};
	const read = held.can.read!;
	const act = (what: Act, arg?: number) => {
		if (what === "unread" || what === "archive" || what === "trash" || what === "move") shown.current = undefined;
		setRefused(undefined);
		return new Promise<string | undefined>((resolve) => {
			void action.run(async (ctx) => {
				const answer = await read.act(
					{
						...{ account: account.id, thread: threadId, place, act: what },
						...(arg === undefined ? {} : { arg: String(arg) }),
					},
					ctx,
				);
				if (answer.kind === "trouble") setRefused(say(answer.trouble, account.kind));
				resolve(answer.kind === "trouble" ? undefined : answer.undo);
			});
		});
	};
	/** Takes it from here: the tab closes, and for a moment it can be undone. */
	const away = async (what: "archive" | "trash" | "inbox" | "move", says: Done["says"], arg?: number) => {
		const batch = await act(what, arg);
		if (batch === undefined) return;
		onDone({ says, ...(batch === "" ? {} : { undo: { account: account.id, thread: threadId, batch } }) });
		onClose();
	};
	// Read by being opened, once: marked as unread from here, it stays so.
	const opened = useRef(false);
	const mark = useRef<() => void>(undefined);
	mark.current = () =>
		void marking.run(async (ctx) => {
			const one = { account: account.id, thread: threadId, place, act: "read" } as const;
			const answer = await read.act(one, ctx);
			if (answer.kind === "trouble") setRefused(say(answer.trouble, account.kind));
		});
	const looked = useRef(look);
	/** The last message there was then; `undefined`: what the person did here says how it stays. */
	const shown = useRef<number>(undefined);
	const lastId = thread.messages.at(-1)?.id;
	useEffect(() => {
		if (!seen) opened.current = false;
		else if (!opened.current || looked.current !== look) {
			opened.current = true;
			looked.current = look;
			shown.current = lastId;
			if (unread) mark.current!();
		}
	}, [seen, look, unread, lastId]);
	const leaving = useRef<() => void>(undefined);
	leaving.current = () => {
		// What came while it was in sight was seen too.
		if (shown.current === undefined || shown.current === lastId || !unread) return;
		if (document.visibilityState !== "visible") return;
		const one = { account: account.id, thread: threadId, place, act: "read" } as const;
		host.root((ctx) => read.act(one, ctx), BACKGROUND_CONTEXT).catch(() => undefined);
	};
	useEffect(() => {
		if (seen) return () => leaving.current!();
	}, [seen]);
	/** The letters it is written with are here: another one takes other room. */
	const [lettered, setLettered] = useState(false);
	const head = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		// Asked for where it stands, they begin to come now, if they weren't here.
		void head.current?.offsetHeight;
		if (document.fonts.status === "loaded") return setLettered(true);
		let old = false;
		void document.fonts.ready.then(() => old || setLettered(true));
		return () => {
			old = true;
		};
	}, []);
	const aside = place === "trash" || place === "junk";
	const got = [...new Set(thread.messages.map((each) => each.got).filter((each) => each !== ""))];
	const button = (label: string, key: string, icon: ReactNode, run: () => void) => (
		<Hint text={label} {...(SHORT[key] === undefined ? {} : { keys: SHORT[key].toUpperCase() })}>
			<IconButton
				aria-keyshortcuts={SHORT[key]}
				aria-label={label}
				data-mail-act={key}
				hierarchy="tertiary"
				onClick={run}
			>
				{icon}
			</IconButton>
		</Hint>
	);
	return (
		<div className={styles.thread} data-mail-thread={subject}>
			<div className={styles.tools}>
				{aside || !places.includes("inbox")
					? button(t("doInbox"), "inbox", <InboxIcon />, () => void away("inbox", "moved"))
					: button(t("doArchive"), "archive", <ArchiveIcon />, () => void away("archive", "archived"))}
				{place === "trash"
					? null
					: button(t("doDelete"), "trash", <DeleteIcon />, () => void away("trash", "deleted"))}
				{button(t("doUnread"), "unread", <MarkEmailUnreadIcon />, () => {
					void act("unread").then((done) => done !== undefined && onClose());
				})}
				{button(
					t(starred ? "doUnstar" : "doStar"),
					"star",
					<StarIcon data-on={starred ? "" : undefined} />,
					() => void act(starred ? "unstar" : "star"),
				)}
				{!account.labels && account.own.length === 0
					? null
					: button(
							t(account.labels ? "doLabel" : "doMove"),
							"sort",
							account.labels ? <LabelIcon /> : <DriveFileMoveIcon />,
							() => sheet.open("mail-sort"),
						)}
				{parts === undefined ? null : <parts.Hand {...of} />}
			</div>
			<ErrorLine text={refused ?? action.error} />
			<header className={styles.head} data-mail-moving={lettered ? undefined : ""} ref={head}>
				<h3 className={styles.title}>{subject === "" ? t("noSubject") : subject}</h3>
				<div className={styles.arrived}>
					<span className={styles.muted}>{t("arrivedAt")}</span>
					{/* No address when no mail of it says one: not a guess. */}
					<AccountMark account={account} {...(got.length === 0 ? {} : { address: got.join(", ") })} />
					{labels.map((label) => (
						<span className={styles.label} key={label}>
							{label}
						</span>
					))}
				</div>
				<SenderChoice account={account.id} held={held} thread={threadId} />
			</header>
			<ol className={styles.messages}>
				{thread.messages.map((message, at) => (
					<Item
						held={held}
						key={message.id}
						last={at === thread.messages.length - 1}
						message={message}
						own={[...addressesOf(account), message.got]}
						starting={beginning.pending}
						{...(write === undefined
							? {}
							: { onAnswer: (how: "answer" | "all" | "forward") => void start(how, message) })}
						// A sender of junk is told nothing until the person asks.
						pictures={!places.includes("junk")}
					/>
				))}
			</ol>
			{letters.map((id) => {
				const mine = begun?.letter.id === id ? begun : undefined;
				return (
					<Composer
						begun={mine?.letter}
						bringing={mine !== undefined && bringing}
						flushes={flushes.current}
						focus={mine?.times ?? 0}
						held={held}
						id={id}
						// Asked for again it is the same one, with what is being written in it.
						key={id}
						onGone={() => setBegun(undefined)}
					/>
				);
			})}
			{letters.includes(guessed) ? (
				<Notice.Root data-mail-guessed="" live semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("whichUnknown")}</Notice.Title>
				</Notice.Root>
			) : null}
			<Said text={cant ?? beginning.error} />
			{parts === undefined ? null : (
				<parts.Waiting
					{...of}
					{...(write === undefined || last === undefined
						? {}
						: { onWrite: (text: string, key?: string) => start("answer", last, text, key) })}
				/>
			)}
			{sheet.isOpen("mail-sort") && seen ? (
				<SheetFrame onClose={sheet.close} title={t(account.labels ? "labelIn" : "moveTo", account.name)}>
					<div className={styles.choices} data-mail-sorter="">
						{account.own.length === 0 ? <p className={styles.muted}>{t("noLabels")}</p> : null}
						{account.own.map(({ id, name }) =>
							account.labels ? (
								<label className={styles.choice} key={id}>
									<input
										checked={labels.includes(name)}
										onChange={({ currentTarget }) =>
											void act(currentTarget.checked ? "label" : "unlabel", id)
										}
										type="checkbox"
									/>
									{name}
								</label>
							) : (
								<Button
									disabled={id === folder}
									hierarchy="tertiary"
									key={id}
									onClick={() => {
										// Off the history first: moving away is a step of its own.
										sheet.close();
										setTimeout(() => void away("move", "moved", id), 50);
									}}
								>
									{name}
								</Button>
							),
						)}
						{account.labels ? (
							<div className={styles.actions}>
								<Button onClick={sheet.close}>{t("done")}</Button>
							</div>
						) : null}
					</div>
				</SheetFrame>
			) : null}
		</div>
	);
}

/** Why it couldn't begin, brought in sight: what was pressed may be far from it. */
function Said({ text }: { readonly text: string | undefined }) {
	const at = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (text !== undefined) at.current?.scrollIntoView({ block: "nearest" });
	}, [text]);
	return (
		<div data-mail-cant={text === undefined ? undefined : ""} ref={at}>
			<ErrorLine text={text} />
		</div>
	);
}

const all = (people: Message["to"]): string => people.map(({ address }) => address).join(", ");

function Item({
	message,
	last,
	held,
	pictures,
	own,
	starting,
	onAnswer,
}: {
	readonly message: Message;
	readonly last: boolean;
	readonly held: Held;
	readonly pictures: boolean;
	/** The person's own addresses. */
	readonly own: readonly string[];
	/** One is being begun. */
	readonly starting: boolean;
	readonly onAnswer?: (how: "answer" | "all" | "forward") => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [open, setOpen] = useState(last);
	const [failed, setFailed] = useState<string>();
	const { id, from, to, cc, at, start, files } = message;
	/** Everybody in it but the person. */
	const others = unlike(
		[from, ...to, ...cc].filter(({ address }) => address !== ""),
		own,
	);
	const download = (part: string) => {
		setFailed(undefined);
		void action.run(async (ctx) => {
			const answer = await held.can.read!.file({ message: id, part }, ctx);
			if (answer.kind === "trouble") return setFailed(say(answer.trouble));
			// Saved by the server's word (`attachment`): the page stays.
			const link = document.createElement("a");
			link.href = answer.url;
			link.download = "";
			link.click();
		});
	};
	return (
		<li className={styles.message} data-mail-message={id}>
			<button aria-expanded={open} className={styles.messageHead} onClick={() => setOpen(!open)} type="button">
				<span className={styles.name}>{from.name === "" ? from.address : from.name}</span>
				<span className={styles.address}>{from.address}</span>
				<span className={styles.when}>{t("at", at)}</span>
				<span className={styles.toWhom}>
					{open ? `${t("to")}: ${all(to)}${cc.length === 0 ? "" : ` · ${t("cc")}: ${all(cc)}`}` : start}
				</span>
			</button>
			{open ? <Body held={held} message={id} pictures={pictures} /> : null}
			{open
				? files.map(({ part, name, size, runs }) => (
						<button
							className={styles.file}
							data-mail-file={name}
							disabled={action.pending}
							key={part}
							onClick={() => download(part)}
							title={t("download", name)}
							type="button"
						>
							<AttachFileIcon />
							<span className={styles.fileName}>{name}</span>
							<span className={styles.muted}>
								{runs ? `${t("size", size)} · ${t("risky")}` : t("size", size)}
							</span>
						</button>
					))
				: null}
			<ErrorLine text={failed ?? action.error} />
			{!open || onAnswer === undefined ? null : (
				<div className={`${styles.actions} ${styles.answers}`} data-mail-answers="">
					<Button
						aria-keyshortcuts={last ? "r" : undefined}
						data-mail-answer="answer"
						density="compact"
						disabled={starting}
						hierarchy="tertiary"
						onClick={() => onAnswer("answer")}
					>
						<ReplyIcon />
						{t("answer")}
					</Button>
					{others.length < 2 ? null : (
						<Button
							aria-label={t("answerAll")}
							data-mail-answer="all"
							density="compact"
							disabled={starting}
							hierarchy="tertiary"
							onClick={() => onAnswer("all")}
						>
							{t("toAll")}
						</Button>
					)}
					<Button
						data-mail-answer="forward"
						density="compact"
						disabled={starting}
						hierarchy="tertiary"
						onClick={() => onAnswer("forward")}
					>
						{t("forward")}
					</Button>
				</div>
			)}
		</li>
	);
}

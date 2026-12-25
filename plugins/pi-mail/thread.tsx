// A conversation: which account and address it arrived at, its messages, and what to do with it.

import { Button, IconButton } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArchiveIcon,
	CheckIcon,
	DeleteIcon,
	ErrorLine,
	InboxIcon,
	ReplyIcon,
	SheetFrame,
	useAction,
	useMessages,
	useRegistry,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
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
import { addressesOf, type Held, useAnswer, useTongue } from "./use-mail.ts";

/** The keys the board listens to (`KEYS`, board.tsx), by what they do. */
const SHORT: Readonly<Record<string, string>> = { archive: "e", trash: "#", unread: "u", star: "s" };
type Act = (typeof ACTIONS)[number];
/** What was done, and what takes it back. */
export type Done = {
	readonly says: "archived" | "deleted" | "moved" | "tooLate";
	readonly undo?: { readonly account: string; readonly thread: string; readonly batch: string };
};

export function ThreadView({
	id,
	workspace,
	held,
	place,
	seen,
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
			place={place}
			seen={seen}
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
	readonly onClose: () => void;
	readonly onDone: (done: Done) => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [refused, setRefused] = useState<string>();
	/** A step of the page's history: Back closes it. */
	const sheet = useSheet();
	const { subject, labels, starred, unread, places, folder } = thread;
	const parts = useRegistry(MailAgentParts);
	const write = held.can.write;
	const sayWhy = useSendTrouble();
	const tongue = useTongue();
	/** What was begun from here and nothing was written in yet: with words, it is in the desk's own list. */
	const [begun, setBegun] = useState<{ readonly letter: Letter; readonly times: number }>();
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
	/** `text`: words to begin with. Answers whether it began. */
	const start = async (how: "answer" | "all" | "forward", message: Message, text?: string): Promise<boolean> => {
		setRefused(undefined);
		let done = false;
		await action.run(async (ctx) => {
			const letter = await write!.begin(
				{
					...{ account: account.id, message: message.id, how, ...tongue },
					...(text === undefined ? {} : { text }),
				},
				ctx,
			);
			if ("kind" in letter) return setRefused(sayWhy(letter.trouble));
			done = true;
			setBegun((before) => ({ letter, times: (before?.times ?? 0) + 1 }));
			if (how !== "forward" || letter.files.length > 0 || message.files.length === 0) return;
			setBringing(true);
			try {
				for (const { part } of message.files) {
					const said = await write!.bring({ id: letter.id, message: message.id, part }, ctx);
					if (said.kind === "trouble") return setRefused(sayWhy(said.trouble));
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
	const { value: standing } = useAnswer(`${account.id} ${threadId}`, held.data.mine.beat, (ctx) =>
		read.standing({ account: account.id, thread: threadId }, ctx),
	);
	/** Put aside just now: whether that goes for all that its sender writes. */
	const [settled, setAside] = useState(false);
	const settle = () =>
		void action.run(async (ctx) => {
			await read.settle({ account: account.id, thread: threadId, done: true }, ctx);
			setAside(true);
		});
	const quiet = (on: boolean) =>
		void action.run(async (ctx) => {
			await read.quiet({ account: account.id, from: standing!.from, on }, ctx);
			setAside(false);
		});
	/** Takes it from here: the tab closes, and for a moment it can be undone. */
	const away = async (what: "archive" | "trash" | "inbox" | "move", says: Done["says"], arg?: number) => {
		const batch = await act(what, arg);
		if (batch === undefined) return;
		onDone({ says, ...(batch === "" ? {} : { undo: { account: account.id, thread: threadId, batch } }) });
		onClose();
	};
	// Read by being opened, once: marked as unread from here, it stays so.
	const opened = useRef(false);
	const mark = useRef(act);
	mark.current = act;
	useEffect(() => {
		if (!seen) opened.current = false;
		else if (!opened.current) {
			opened.current = true;
			if (unread) void mark.current("read");
		}
	}, [seen, unread]);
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
				{standing?.waits === true || standing?.first === true
					? button(t("doDone"), "done", <CheckIcon />, settle)
					: null}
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
			{standing === undefined || standing.from === "" || (!standing.quiet && !settled) ? null : (
				<div className={styles.actions} data-mail-sender={standing.quiet ? "quiet" : "asked"}>
					<span className={styles.muted}>
						{standing.quiet ? t("neverWaitsNow", standing.from) : t("noLongerWaits")}
					</span>
					<Button
						data-mail-quiet={standing.quiet ? "off" : "on"}
						density="compact"
						hierarchy="tertiary"
						onClick={() => quiet(!standing.quiet)}
					>
						{t(standing.quiet ? "waitsAgain" : "neverWaits")}
					</Button>
				</div>
			)}
			<header className={styles.head}>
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
			</header>
			<ol className={styles.messages}>
				{thread.messages.map((message, at) => (
					<Item
						held={held}
						key={message.id}
						last={at === thread.messages.length - 1}
						message={message}
						own={[...addressesOf(account), message.got]}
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
						focus={mine !== undefined}
						held={held}
						id={id}
						// Asked for again, it comes into view again.
						key={`${id} ${mine?.times ?? 0}`}
						onGone={() => setBegun(undefined)}
					/>
				);
			})}
			{parts === undefined ? null : (
				<parts.Waiting
					{...of}
					{...(write === undefined || last === undefined
						? {}
						: { onWrite: (text: string) => start("answer", last, text) })}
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

const all = (people: Message["to"]): string => people.map(({ address }) => address).join(", ");

function Item({
	message,
	last,
	held,
	pictures,
	own,
	onAnswer,
}: {
	readonly message: Message;
	readonly last: boolean;
	readonly held: Held;
	readonly pictures: boolean;
	/** The person's own addresses. */
	readonly own: readonly string[];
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
				<div className={`${styles.actions} ${styles.answers}`}>
					<Button
						aria-keyshortcuts={last ? "r" : undefined}
						data-mail-answer="answer"
						density="compact"
						hierarchy="secondary"
						onClick={() => onAnswer("answer")}
					>
						<ReplyIcon />
						{t("answer")}
					</Button>
					{others.length < 2 ? null : (
						<Button data-mail-answer="all" density="compact" hierarchy="tertiary" onClick={() => onAnswer("all")}>
							{t("answerAll")}
						</Button>
					)}
					<Button
						data-mail-answer="forward"
						density="compact"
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

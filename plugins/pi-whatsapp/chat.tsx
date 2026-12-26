// One chat: its messages, its files brought when they are looked at, and the box to write in. A message leaves only by
// the button or Enter there.

import { Button, IconButton, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArchiveIcon,
	ArrowUpwardIcon,
	AutoAwesomeIcon,
	CheckIcon,
	CloseIcon,
	DescriptionIcon,
	ErrorLine,
	ReplyIcon,
	UnarchiveIcon,
	useAction,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Assistant } from "./assistant.tsx";
import type { Item } from "./contract.ts";
import { MuteIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { type Act, type Held, useActs, useAnswer, useKind, useTrouble } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

const PAGE = 50;
/** Brought by themselves as they come in sight; a bigger one, when it is pressed. */
const BY_ITSELF = 4 * 1024 * 1024;

export function ChatView({
	id,
	reach,
	look = 1,
	held,
	drafts,
	workspace,
}: {
	readonly id: string;
	readonly reach: string | undefined;
	/** Goes up each time the person looks at it; 0: out of sight. */
	readonly look?: number | undefined;
	readonly held: Held;
	readonly drafts: Map<string, string>;
	readonly workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const { beat, line } = held.data.mine;
	const read = held.can.read;
	const [limit, setLimit] = useState(PAGE);
	const [ai, setAi] = useState(false);
	const [quote, setQuote] = useState<Item>();
	const [note, setNote] = useState<string>();
	const [draft, setDraft] = useState(drafts.get(id) ?? "");
	const write = (text: string) => {
		setDraft(text);
		drafts.set(id, text);
	};
	const { value: chat, error } = useAnswer(
		id,
		beat + limit,
		read === undefined
			? undefined
			: (ctx) => read.chat({ chat: id, limit, ...(reach === undefined ? {} : { reach }) }, ctx),
	);
	const older = useAction();
	const last = chat?.kind === "chat" ? chat.items.at(-1)?.id : undefined;

	// Showing it tells nobody: only the person's press, or their answer.
	const { value: about } = useAnswer(
		id,
		beat,
		read === undefined ? undefined : (ctx) => read.about({ chat: id }, ctx),
	);
	const row = about?.kind === "chat" ? about.row : undefined;
	const { act } = useActs(held);
	const acting = useAction();
	/** The last message there was when the person looked: what they saw needs them no more, and nobody is told. */
	const [seen, setSeen] = useState<{ readonly look: number; readonly last: string | undefined }>();
	const latest = useRef({ last, seen, act });
	latest.current = { last, seen, act };
	const loaded = chat?.kind === "chat";
	useEffect(() => {
		if (look === 0 || !loaded) return;
		const { act } = latest.current;
		setSeen({ look, last: latest.current.last });
		void act(id, "done").catch(() => undefined);
		return () => {
			// What came while it was in sight was seen too.
			const { last, seen } = latest.current;
			if (seen !== undefined && last !== seen.last && document.visibilityState === "visible")
				void act(id, "done").catch(() => undefined);
		};
	}, [id, look, loaded]);
	const tell = useAction();
	// At the end while the person is there; where they were, when older ones come above.
	const box = useRef<HTMLDivElement>(null);
	const place = useRef({ end: true, height: 0, top: 0 });
	const shown = useRef(false);
	const count = chat?.kind === "chat" ? chat.items.length : 0;
	// biome-ignore lint/correctness/useExhaustiveDependencies: what changes the height.
	useLayoutEffect(() => {
		const element = box.current;
		if (element === null || count === 0) return;
		const sought =
			reach === undefined || shown.current ? null : element.querySelector(`[data-wa-item="${CSS.escape(reach)}"]`);
		if (sought !== null) {
			sought.scrollIntoView({ block: "center" });
			place.current.end = false;
		} else if (place.current.end) element.scrollTop = element.scrollHeight;
		else if (element.scrollTop < 40)
			element.scrollTop = element.scrollHeight - place.current.height + place.current.top;
		shown.current = true;
		place.current.height = element.scrollHeight;
	}, [count, last, ai, quote]);

	if (error !== undefined) return <ErrorLine text={error} />;
	if (chat === undefined) return null;
	if (chat.kind === "gone")
		return (
			<p className={styles.pick} data-wa-gone="">
				{t("gone")}
			</p>
		);
	const button = (
		what: Act,
		name: "doDone" | "doMute" | "doUnmute" | "doArchive" | "doUnarchive",
		icon: ReactNode,
	) => (
		<IconButton
			aria-label={t(name)}
			aria-pressed={what === "unmute" ? true : undefined}
			data-wa-act={what}
			disabled={acting.pending}
			hierarchy="tertiary"
			onClick={() => void acting.run(() => act(id, what))}
			title={t(name)}
		>
			{icon}
		</IconButton>
	);
	return (
		<div className={styles.chat} data-wa-chat={chat.name}>
			<header className={styles.chatHead}>
				<span className={styles.chatName}>
					<h3 className={styles.title}>{chat.name}</h3>
					{chat.phone === "" || chat.phone === chat.name ? null : (
						<span className={styles.muted}>{chat.phone}</span>
					)}
				</span>
				{row === undefined ? null : (
					<span className={styles.chatActs}>
						{row.waits && seen !== undefined && last !== seen.last
							? button("done", "doDone", <CheckIcon />)
							: null}
						{row.muted ? button("unmute", "doUnmute", <MuteIcon />) : button("mute", "doMute", <MuteIcon />)}
						{row.archived
							? button("unarchive", "doUnarchive", <UnarchiveIcon />)
							: button("archive", "doArchive", <ArchiveIcon />)}
					</span>
				)}
				<Button aria-expanded={ai} data-wa-ai="" density="compact" hierarchy="secondary" onClick={() => setAi(!ai)}>
					<AutoAwesomeIcon />
					{t("ai")}
				</Button>
			</header>
			<ErrorLine text={acting.error ?? tell.error} />
			{row === undefined || row.unread === 0 ? null : (
				<div className={styles.untold} data-wa-untold="">
					<span>{chat.group ? t("notToldGroup") : t("notTold", chat.name)}</span>
					<Button
						data-wa-tell=""
						density="compact"
						disabled={line.state !== "on"}
						hierarchy="secondary"
						onClick={() => void tell.run((ctx) => read!.seen({ chat: id }, ctx))}
						pending={tell.pending}
					>
						{t("tell")}
					</Button>
				</div>
			)}
			<div
				className={styles.items}
				data-wa-items=""
				onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
					place.current = {
						end: scrollHeight - scrollTop - clientHeight < 60,
						height: scrollHeight,
						top: scrollTop,
					};
				}}
				ref={box}
			>
				<div className={styles.above}>
					{chat.more ? (
						<Button
							data-wa-earlier=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => setLimit(Math.min(Math.max(limit, count) + PAGE, 1_000))}
						>
							{t("more")}
						</Button>
					) : (
						<Button
							data-wa-older=""
							density="compact"
							disabled={line.state !== "on"}
							hierarchy="tertiary"
							onClick={() =>
								void older.run(async (ctx) => {
									const answer = await read!.older({ chat: id }, ctx);
									setNote(answer.kind === "trouble" ? say(answer.trouble) : t("olderAsked"));
									setLimit(Math.min(Math.max(limit, count) + PAGE, 1_000));
								})
							}
							pending={older.pending}
						>
							{t("older")}
						</Button>
					)}
					{note === undefined ? null : <output className={styles.muted}>{note}</output>}
				</div>
				<ol className={styles.list}>
					{chat.items.map((item, at) => {
						const before = chat.items[at - 1];
						const fresh = before === undefined || t("day", before.at) !== t("day", item.at);
						return (
							<li key={item.id}>
								{fresh ? <p className={styles.day}>{t("day", item.at)}</p> : null}
								<Bubble
									chat={id}
									held={held}
									item={item}
									named={
										chat.group &&
										!item.mine &&
										(fresh || before === undefined || before.mine || before.who !== item.who)
									}
									onReply={chat.writes ? () => setQuote(item) : undefined}
									sought={item.id === reach}
								/>
							</li>
						);
					})}
				</ol>
			</div>
			{ai ? (
				<Assistant
					chat={id}
					held={held}
					onClose={() => setAi(false)}
					{...(chat.writes
						? {
								onDraft: (text: string) => {
									write(text);
									setNote(undefined);
								},
							}
						: {})}
					workspace={workspace}
				/>
			) : null}
			{chat.writes ? (
				<Writer
					chat={id}
					draft={draft}
					held={held}
					onDraft={write}
					onQuote={setQuote}
					onSent={() => {
						place.current.end = true;
					}}
					quote={quote}
				/>
			) : (
				<p className={styles.muted}>{t("cantWrite")}</p>
			)}
		</div>
	);
}

function Writer({
	chat,
	held,
	draft,
	quote,
	onDraft,
	onQuote,
	onSent,
}: {
	readonly chat: string;
	readonly held: Held;
	readonly draft: string;
	readonly quote: Item | undefined;
	readonly onDraft: (text: string) => void;
	readonly onQuote: (item: Item | undefined) => void;
	readonly onSent: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const sayKind = useKind();
	const action = useAction();
	const narrow = useNarrowViewport();
	const [failed, setFailed] = useState<string>();
	const box = useRef<HTMLDivElement>(null);
	const now = useRef(draft);
	now.current = draft;
	const able = held.data.mine.line.state === "on" && draft.trim() !== "" && !action.pending;
	const send = () => {
		if (!able) return;
		setFailed(undefined);
		void action.run(async (ctx) => {
			const text = draft.trim();
			const answer = await held.can.read!.send(
				{ chat, text, ...(quote === undefined ? {} : { quote: quote.id }) },
				ctx,
			);
			// What was written stays when it isn't sure that it went.
			if (answer.kind === "trouble") return setFailed(say(answer.trouble));
			if (now.current === draft) onDraft("");
			onQuote(undefined);
			onSent();
		});
	};
	useEffect(() => {
		if (quote !== undefined) box.current?.querySelector("textarea")?.focus();
	}, [quote]);
	return (
		<div className={styles.writer} ref={box}>
			<ErrorLine text={failed ?? action.error} />
			{quote === undefined ? null : (
				<div className={styles.quoting} data-wa-quoting="">
					<span className={styles.quote}>
						<b>{quote.mine ? t("you") : quote.who}</b>
						<span>{quote.kind === "text" ? quote.text : sayKind(quote.kind)}</span>
					</span>
					<IconButton
						aria-label={t("cancelReply")}
						hierarchy="tertiary"
						onClick={() => onQuote(undefined)}
						title={t("cancelReply")}
					>
						<CloseIcon />
					</IconButton>
				</div>
			)}
			<div className={styles.writing}>
				<TextArea
					aria-label={t("write")}
					className={styles.box!}
					data-wa-write=""
					maxLength={20_000}
					onKeyDown={(event) => {
						// On a phone Enter is a new line, as in WhatsApp.
						if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || narrow) return;
						event.preventDefault();
						send();
					}}
					onValueChange={(value: string) => onDraft(value)}
					placeholder={t("write")}
					rows={Math.min(Math.max(draft.split("\n").length, Math.ceil(draft.length / 80), 1), 8)}
					value={draft}
				/>
				<IconButton aria-label={t("send")} data-wa-send="" disabled={!able} onClick={send} title={t("send")}>
					<ArrowUpwardIcon />
				</IconButton>
			</div>
		</div>
	);
}

/** Its addresses to press; each says where it goes, as it is its own words. */
function Words({ text }: { readonly text: string }) {
	const pieces = text.split(/(https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?()[\]{}*_])/i);
	return pieces.map((piece, at) =>
		at % 2 === 0 ? (
			piece
		) : (
			// biome-ignore lint/suspicious/noArrayIndexKey: a text's pieces never move.
			<a className={styles.link} href={piece} key={at} rel="noopener noreferrer" target="_blank">
				{piece}
			</a>
		),
	);
}

function Bubble({
	chat,
	item,
	held,
	named,
	sought,
	onReply,
}: {
	readonly chat: string;
	readonly item: Item;
	readonly held: Held;
	readonly named: boolean;
	readonly sought: boolean;
	readonly onReply: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const sayKind = useKind();
	const { id, mine, who, hue, at, kind, text, file, quote, reactions, status, edited } = item;
	const quiet = kind === "deleted" || kind === "waiting" || kind === "other" || kind === "call";
	const marks = ["s0", "s1", "s2", "s3", "s4"] as const;
	return (
		<article
			className={styles.bubble}
			data-kind={kind}
			data-mine={mine ? "" : undefined}
			data-sought={sought ? "" : undefined}
			data-wa-item={id}
		>
			{named ? (
				<span className={styles.sender} data-hue={hue}>
					{who}
				</span>
			) : null}
			{quote === undefined ? null : (
				<span className={styles.quote}>
					<b>{quote.who}</b>
					<span>{quote.kind === "text" || quote.text !== "" ? quote.text : sayKind(quote.kind)}</span>
				</span>
			)}
			{file === undefined ? null : <FileView chat={chat} file={file} held={held} item={item} />}
			{quiet ? <em className={styles.quiet}>{sayKind(kind)}</em> : null}
			{text === "" ? null : (
				<p className={styles.text}>
					<Words text={text} />
				</p>
			)}
			<span className={styles.foot}>
				{reactions.map(({ emoji, count }) => (
					<span className={styles.reaction} key={emoji}>
						{emoji}
						{count > 1 ? ` ${count}` : ""}
					</span>
				))}
				<span className={styles.time}>
					{edited ? `${t("edited")} · ` : ""}
					{t("hour", at)}
				</span>
				{mine && kind !== "deleted" ? (
					<span
						aria-label={t(marks[status] ?? "s2")}
						className={styles.mark}
						data-status={status}
						role="img"
						title={t(marks[status] ?? "s2")}
					>
						{status === 0 ? "!" : status === 1 ? "…" : status === 2 ? "✓" : "✓✓"}
					</span>
				) : null}
				{onReply === undefined || quiet ? null : (
					<button
						aria-label={t("reply")}
						className={styles.replyTo}
						data-wa-reply={id}
						onClick={onReply}
						title={t("reply")}
						type="button"
					>
						<ReplyIcon />
					</button>
				)}
			</span>
		</article>
	);
}

function FileView({
	chat,
	item,
	file,
	held,
}: {
	readonly chat: string;
	readonly item: Item;
	readonly file: NonNullable<Item["file"]>;
	readonly held: Held;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const sayKind = useKind();
	const action = useAction();
	const [url, setUrl] = useState<string>();
	const [failed, setFailed] = useState<string>();
	const here = useRef<HTMLButtonElement>(null);
	const { id } = item;
	const kind = item.kind === "text" ? "document" : item.kind;
	const { name, size, seconds, small, shows, width, height } = file;
	const bring = (then?: (url: string) => void) => {
		setFailed(undefined);
		void action.run(async (ctx) => {
			const answer = await held.can.read!.file({ chat, message: id }, ctx);
			if (answer.kind === "trouble") return setFailed(say(answer.trouble));
			if (then === undefined) setUrl(answer.url);
			else then(answer.url);
		});
	};
	const latest = useRef(bring);
	latest.current = bring;
	const picture = kind === "image" || kind === "sticker";
	const alone = picture && shows && size < BY_ITSELF && url === undefined && failed === undefined;
	useEffect(() => {
		const element = here.current;
		if (!alone || element === null) return;
		const seen = new IntersectionObserver((entries) => {
			if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
			seen.disconnect();
			latest.current();
		});
		seen.observe(element);
		return () => seen.disconnect();
	}, [alone]);
	const save = () =>
		bring((address) => {
			const link = document.createElement("a");
			link.href = address;
			link.download = name;
			link.click();
		});
	const wrap = (inside: ReactNode) => (
		<div className={styles.fileBox}>
			{inside}
			<ErrorLine text={failed ?? action.error} />
		</div>
	);
	// An address lasts an hour: asked for again if it stopped working, once it is pressed.
	const worn = () => setUrl(undefined);
	const ratio = width > 0 && height > 0 ? { aspectRatio: `${width} / ${height}` } : {};
	if (url !== undefined && picture)
		return wrap(
			<a href={url} rel="noopener noreferrer" target="_blank" title={t("openFile", sayKind(kind))}>
				<img
					alt={item.text === "" ? sayKind(kind) : item.text}
					className={styles.picture}
					data-kind={kind}
					data-wa-picture={id}
					onError={() => {
						worn();
						setFailed(t("tMedia"));
					}}
					src={url}
					style={ratio}
				/>
			</a>,
		);
	if (url !== undefined && kind === "video")
		return wrap(
			// biome-ignore lint/a11y/useMediaCaption: WhatsApp's have none.
			<video className={styles.picture} controls data-wa-video={id} onError={worn} src={url} style={ratio} />,
		);
	if (url !== undefined && (kind === "audio" || kind === "voice"))
		return wrap(
			// biome-ignore lint/a11y/useMediaCaption: WhatsApp's have none.
			<audio autoPlay className={styles.sound} controls data-wa-sound={id} onError={worn} src={url} />,
		);
	const plays = shows && kind !== "document";
	const about = [
		kind === "document" ? undefined : sayKind(kind),
		seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : undefined,
		size > 0 && kind !== "sticker" ? t("size", size) : undefined,
	].filter(Boolean);
	return wrap(
		<button
			aria-label={plays ? t("openFile", sayKind(kind)) : t("download", name)}
			className={small !== "" && plays ? styles.small : styles.file}
			data-wa-file={id}
			disabled={action.pending}
			onClick={() => (plays ? bring() : save())}
			ref={here}
			style={small !== "" && plays ? ratio : {}}
			type="button"
		>
			{small !== "" && plays ? <img alt="" src={small} /> : null}
			{plays ? null : <DescriptionIcon />}
			<span className={styles.fileName}>{plays ? about.join(" · ") : [name, ...about].join(" · ")}</span>
		</button>,
	);
}

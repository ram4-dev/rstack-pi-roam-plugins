// The first tab: every account's mail together, or one's; what is common to all by the same name, and what is each
// one's own under it.

import { Button, IconButton, Notice, Search, SegmentedControl, Skeleton } from "@earendil-works/elanor-react";
import {
	ArchiveIcon,
	CheckIcon,
	DeleteIcon,
	DraftIcon,
	EditIcon,
	ErrorLine,
	FolderIcon,
	InboxIcon,
	SettingsIcon,
	SmartToyIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, type ReactNode, useState } from "react";
import { AddButtons } from "./accounts.tsx";
import { Choice } from "./choice.tsx";
import {
	type Account,
	type LetterLine,
	type Reason,
	ROLES,
	type Role,
	type Row,
	VIEWS,
	type View,
} from "./contract.ts";
import { AttachFileIcon, LabelIcon, ReportIcon, SendIcon, StarIcon } from "./icons.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { AccountMark, Hint, REASON_WORDS, useTrouble } from "./parts.tsx";
import type { Kind } from "./provider-kinds.ts";
import type { Done } from "./thread.tsx";
import { addressesOf, type Held, needsPerson, useAnswer } from "./use-mail.ts";

/** `account` `""`: every one; `place`: a role, or `folder:<id>`; `got` `""`: whichever the address. */
export type Filter = {
	readonly account: string;
	readonly place: string;
	readonly got: string;
	readonly words: string;
	readonly limit: number;
	/** Of the inbox. */
	readonly view: View;
};
export const PAGE = 50;
export const FIRST: Filter = { account: "", place: "inbox", got: "", words: "", limit: PAGE, view: "all" };
const EVERY = "every";
const NO_FIRSTS: readonly Row[] = [];
const NO_REASONS: readonly { account: string; thread: string; why: Reason }[] = [];
const VIEW_NAMES = { all: "viewAll", waits: "viewWaits", unread: "viewUnread" } as const;
const ICONS: Readonly<Record<Role, ComponentType>> = {
	inbox: InboxIcon,
	starred: StarIcon,
	drafts: DraftIcon,
	sent: SendIcon,
	archive: ArchiveIcon,
	junk: ReportIcon,
	trash: DeleteIcon,
};

export function List({
	held,
	filter,
	canAdd,
	onFilter,
	onOpen,
	onDone,
	onAccounts,
	agents,
	onAgents,
	onWrite,
	onLetter,
	writing,
}: {
	readonly held: Held;
	readonly filter: Filter;
	/** Whether this person may add accounts. */
	readonly canAdd: boolean;
	readonly onFilter: (filter: Filter) => void;
	readonly onOpen: (row: Row) => void;
	readonly onDone: (done: Done) => void;
	/** To the accounts; `kind`: to add one of it. */
	readonly onAccounts: (kind?: Kind) => void;
	/** How many drafts of agents wait; undefined without the plugin that has them. */
	readonly agents: ReactNode | undefined;
	readonly onAgents: () => void;
	/** A new one. */
	readonly onWrite: () => void;
	/** On with one begun. */
	readonly onLetter: (line: LetterLine) => void;
	/** One is being begun. */
	readonly writing: boolean;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const { ready, beat, accounts } = held.data.mine;
	const read = held.can.read;
	// The one it was on may have gone.
	const chosen = accounts.find(({ id }) => id === filter.account);
	const { place, got, words, limit } = filter;
	const account = chosen?.id ?? "";
	/** By who waits, or what isn't read: of the inbox as it is. */
	const views = place === "inbox" && words.trim() === "" && (chosen === undefined || got === "");
	const view = views ? filter.view : "all";
	const asked = { account, place, got: chosen === undefined ? "" : got, words, limit };
	const { value: page, error } = useAnswer(
		JSON.stringify({ ...asked, view, limit: 0 }),
		beat + limit,
		read === undefined || accounts.length === 0
			? undefined
			: async (ctx) => {
					if (view === "all") return read.list(asked, ctx);
					return { ...(await read.rows({ account, view, words: "", people: [], limit }, ctx)), older: false };
				},
	);
	/** Only what isn't sure, told apart: in the list with a word, and folded under who waits. */
	const { value: firsts = NO_FIRSTS } = useAnswer(
		`firsts ${account}`,
		beat,
		read === undefined || accounts.length === 0 ? undefined : (ctx) => read.firstRows({ account, limit: 1_000 }, ctx),
	);
	const { value: reasons = NO_REASONS } = useAnswer(
		"reasons",
		beat,
		read === undefined || accounts.length === 0 ? undefined : (ctx) => read.reasons({}, ctx),
	);
	const whyOf = new Map(reasons.map(({ account, thread, why }) => [`${account} ${thread}`, why]));
	const isFirst = new Set(firsts.map((row) => `${row.account} ${row.thread}`));
	const [searched, setSearched] = useState<{ words: string; all: boolean }>();
	const narrow = (part: Partial<Filter>) => onFilter({ ...filter, limit: PAGE, ...part });
	const [refused, setRefused] = useState<string>();
	/** Takes a conversation from the list, without opening it. */
	const away = (row: Row, act: "archive" | "trash") => {
		setRefused(undefined);
		action.run(async (ctx) => {
			const one = { account: row.account, thread: row.thread };
			const from = words.trim() === "" ? place : "";
			const answer = await read!.act({ ...one, place: from, act }, ctx);
			if (answer.kind === "trouble") return setRefused(say(answer.trouble, byId.get(row.account)?.kind));
			onDone({
				says: act === "archive" ? "archived" : "deleted",
				...(answer.undo === "" ? {} : { undo: { ...one, batch: answer.undo } }),
			});
		});
	};
	/** Nothing of it needs attention, until something else comes. */
	const settle = ({ account, thread }: Row) =>
		void action.run(async (ctx) => {
			await read!.settle({ account, thread, done: true }, ctx);
			// Done with is read too, there as well.
			await read!.act({ account, thread, place: "inbox", act: "read" }, ctx);
			onDone({ says: "settled", of: { account, thread } });
		});
	if (!ready)
		return (
			<div className={styles.main} data-mail-list="starting">
				<Waiting />
			</div>
		);
	if (accounts.length === 0)
		return (
			<div className={styles.main} data-mail-list="none">
				<p className={styles.muted}>{t(canAdd ? "noAccounts" : "notAdmin")}</p>
				{canAdd ? <AddButtons onAdd={onAccounts} /> : null}
			</div>
		);
	const byId = new Map(accounts.map((each) => [each.id, each]));
	const searching = words.trim() !== "";
	const rows = page?.rows ?? [];
	/** Those begun here: the mail server doesn't have them. */
	const own =
		place !== "drafts" || searching
			? []
			: held.data.letters.filter(
					(line) =>
						(line.state === "draft" || needsPerson(line)) &&
						(account === "" || line.account === account || line.account === ""),
				);
	const drawn = (row: Row) => (
		<ListRow
			account={byId.get(row.account)}
			key={`${row.account} ${row.thread}`}
			{...(place === "inbox" || searching ? { onArchive: () => away(row, "archive") } : {})}
			{...(place === "trash" ? {} : { onDelete: () => away(row, "trash") })}
			{...(place === "inbox" && whyOf.has(`${row.account} ${row.thread}`)
				? { why: whyOf.get(`${row.account} ${row.thread}`)!, onSettle: () => settle(row) }
				: {})}
			busy={action.pending}
			first={place === "inbox" && isFirst.has(`${row.account} ${row.thread}`)}
			onOpen={() => onOpen(row)}
			row={row}
		/>
	);
	const troubled = accounts.filter(({ trouble, id }) => trouble !== undefined && (account === "" || id === account));
	return (
		<div className={styles.main} data-mail-list="">
			<div className={styles.accounts}>
				{accounts.length === 1 ? (
					<AccountMark account={accounts[0]!} address={accounts[0]!.address} />
				) : (
					<SegmentedControl.Root
						aria-label={t("account")}
						onValueChange={([value]) => {
							if (value === undefined) return;
							// A label, a folder or an address is one account's: changing accounts goes back to what all have.
							narrow({
								account: value === EVERY ? "" : value,
								got: "",
								place: place.startsWith("folder:") ? "inbox" : place,
							});
						}}
						value={[account === "" ? EVERY : account]}
					>
						{[undefined, ...accounts].map((each) => {
							const unread = each?.unread ?? accounts.reduce((sum, one) => sum + one.unread, 0);
							return (
								<SegmentedControl.Item
									data-mail-filter={each?.name ?? EVERY}
									key={each?.id ?? EVERY}
									value={each?.id ?? EVERY}
								>
									<span className={styles.filter}>
										{each === undefined ? t("all") : <AccountMark account={each} />}
										{unread === 0 ? null : <span title={t("unreadCount", unread)}>{unread}</span>}
									</span>
								</SegmentedControl.Item>
							);
						})}
					</SegmentedControl.Root>
				)}
				{agents === undefined ? null : (
					<Hint text={t("agents")}>
						<IconButton
							aria-label={t("agents")}
							className={styles.end!}
							data-mail-agents=""
							hierarchy="tertiary"
							onClick={onAgents}
						>
							<SmartToyIcon />
						</IconButton>
					</Hint>
				)}
				{agents}
				<IconButton
					aria-label={t("accounts")}
					className={agents === undefined ? styles.end! : styles.still!}
					data-mail-accounts=""
					hierarchy="tertiary"
					onClick={() => onAccounts()}
					title={t("accounts")}
				>
					<SettingsIcon />
				</IconButton>
			</div>
			<div className={styles.bar}>
				{held.can.write === undefined ? null : (
					<Button data-mail-write="" disabled={writing} hierarchy="secondary" onClick={onWrite}>
						<EditIcon />
						{t("write")}
					</Button>
				)}
				<Choice
					data-mail-place=""
					groups={[
						{ id: "roles", options: ROLES.map((role) => ({ value: role, name: t(role), Icon: ICONS[role] })) },
						...(chosen === undefined ? accounts : [chosen])
							.filter(({ own }) => own.length > 0)
							.map(({ id, name, labels, own }) => ({
								id,
								label: t(labels ? "labelsOf" : "foldersOf", name),
								Icon: labels ? LabelIcon : FolderIcon,
								options: own.map((each) => ({ value: `folder:${each.id}`, name: each.name })),
							})),
					]}
					label={t("place")}
					onChange={(value) => narrow({ place: value, words: "" })}
					value={place}
				/>
				{chosen === undefined || chosen.others.length === 0 || searching || place === "starred" ? null : (
					<Choice
						data-mail-got=""
						groups={[
							{
								id: "addresses",
								options: [
									{ value: "", name: t("everyAddress") },
									...addressesOf(chosen).map((address) => ({ value: address.toLowerCase(), name: address })),
								],
							},
						]}
						label={t("address")}
						onChange={(value) => narrow({ got: value })}
						value={got}
					/>
				)}
				<Search
					aria-label={t("search")}
					data-mail-search=""
					onValueChange={(value) => narrow({ words: value })}
					placeholder={t("search")}
					rootClassName={styles.search!}
					value={words}
				/>
			</div>
			{own.length === 0 ? null : (
				<ul className={styles.list}>
					{own.map((line) => (
						<li className={styles.item} key={line.id}>
							<button
								className={styles.row}
								data-mail-draft={line.subject}
								onClick={() => onLetter(line)}
								type="button"
							>
								<span className={styles.who}>
									<span className={styles.whoName}>{line.to}</span>
								</span>
								{byId.get(line.account) === undefined ? null : (
									<AccountMark account={byId.get(line.account)!} />
								)}
								<span className={styles.when}>{t("at", line.changed)}</span>
								<span className={styles.what}>
									{needsPerson(line) ? (
										<span className={styles.label}>
											{t(line.state === "failed" ? "didntGo" : "maybeGone")}
										</span>
									) : null}
									<span className={styles.subject}>{line.subject === "" ? t("noSubject") : line.subject}</span>
									<span className={styles.start}>{line.start}</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
			{views ? (
				<SegmentedControl.Root
					aria-label={t("show")}
					onValueChange={([value]) => value !== undefined && narrow({ view: value as View })}
					value={[view]}
				>
					{VIEWS.map((each) => (
						<SegmentedControl.Item data-mail-view={each} key={each} value={each}>
							{each === "waits" ? (
								<>
									<span className={styles.long}>{t("viewWaits")}</span>
									<span aria-label={t("viewWaits")} className={styles.short} role="img">
										{t("viewWaitsShort")}
									</span>
								</>
							) : (
								t(VIEW_NAMES[each])
							)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
			) : null}
			{troubled.map(({ id, name, kind, trouble, state }) => (
				<Notice.Root data-mail-trouble={trouble} key={id} live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>
						{`${name}: ${say(trouble!, kind)}${state === "stopped" ? "" : ` ${t("retrying")}`}`}
					</Notice.Title>
					{state === "stopped" ? (
						<Notice.Actions>
							<Notice.Action onClick={() => onAccounts()}>{t("solve")}</Notice.Action>
						</Notice.Actions>
					) : null}
				</Notice.Root>
			))}
			{accounts
				.filter(({ refused }) => refused > 0)
				.map(({ id, name }) => (
					<Notice.Root data-mail-refused="" key={id} live={false} semantic="warning">
						<Notice.Icon />
						<Notice.Title>{t("refused", name)}</Notice.Title>
						<Notice.Actions>
							<Notice.Action onClick={() => action.run((ctx) => read!.noted({ account: id }, ctx))}>
								{t("seen")}
							</Notice.Action>
						</Notice.Actions>
					</Notice.Root>
				))}
			{accounts.some(({ filling, synced, state }) => filling || (synced === 0 && state !== "stopped")) ? (
				<div className={styles.filling} data-mail-filling="">
					<output className={styles.muted}>{t("filling")}</output>
					<span aria-hidden="true" className={styles.pixels} />
				</div>
			) : null}
			<ErrorLine text={error ?? refused ?? action.error} />
			{page === undefined && error === undefined ? <Waiting /> : null}
			<ul className={styles.list}>{rows.map(drawn)}</ul>
			{page !== undefined && rows.length + own.length === 0 ? (
				<p className={styles.muted} data-mail-empty="">
					{t(searching ? "nothingFound" : view === "waits" ? "nobodyWaits" : "empty")}
				</p>
			) : null}
			{view !== "waits" || firsts.length === 0 ? null : (
				<details className={styles.fold} data-mail-firsts={firsts.length}>
					<summary>{t("firsts", firsts.length)}</summary>
					<div className={styles.folded}>
						<p className={styles.muted}>{t("firstsLine")}</p>
						<ul className={styles.list}>{firsts.map(drawn)}</ul>
					</div>
				</details>
			)}
			<div className={styles.actions}>
				{page?.more === true ? (
					<Button
						data-mail-more=""
						hierarchy="tertiary"
						onClick={() => onFilter({ ...filter, limit: limit + PAGE })}
					>
						{t("more")}
					</Button>
				) : null}
				{page?.more === false && page.older ? (
					<Button
						data-mail-older=""
						hierarchy="tertiary"
						onClick={() => {
							action.run((ctx) => read!.older({ account, place }, ctx));
							onFilter({ ...filter, limit: limit + PAGE });
						}}
						pending={action.pending}
					>
						{t("older")}
					</Button>
				) : null}
				{searching && searched?.words !== words ? (
					<Button
						data-mail-find=""
						hierarchy="tertiary"
						onClick={() =>
							action.run(async (ctx) => {
								const all = await read!.find({ account, words: words.trim() }, ctx);
								setSearched({ words, all });
							})
						}
						pending={action.pending}
					>
						{t("searchServer")}
					</Button>
				) : null}
			</div>
			{searching && searched?.words === words && !searched.all ? (
				<p className={styles.muted}>{t("searchedSome")}</p>
			) : null}
		</div>
	);
}

/** The shape of the rows on their way. */
function Waiting() {
	return (
		<div aria-hidden="true" className={styles.waitingRows}>
			{["14rem", "22rem", "18rem"].map((width) => (
				<Skeleton key={width} style={{ inlineSize: width, maxInlineSize: "100%" }}>
					{"\u00a0"}
				</Skeleton>
			))}
		</div>
	);
}

function ListRow({
	row,
	account,
	first,
	why,
	onSettle,
	busy,
	onOpen,
	onArchive,
	onDelete,
}: {
	readonly row: Row;
	readonly account: Account | undefined;
	/** Somebody new, who may be a person. */
	readonly first: boolean;
	/** Why it needs attention, if it does. */
	readonly why?: Reason;
	readonly onSettle?: () => void;
	readonly busy: boolean;
	readonly onOpen: () => void;
	readonly onArchive?: () => void;
	readonly onDelete?: () => void;
}) {
	const { t } = useMessages(messages);
	const { who, subject, start, at, count, unread, starred, files, labels, got } = row;
	const act = (label: string, key: string, icon: ReactNode, run: (() => void) | undefined) =>
		run === undefined ? null : (
			<Hint text={label}>
				<IconButton
					aria-label={`${label}: ${subject === "" ? t("noSubject") : subject}`}
					data-mail-row-act={key}
					disabled={busy}
					hierarchy="tertiary"
					onClick={run}
				>
					{icon}
				</IconButton>
			</Hint>
		);
	return (
		<li className={styles.item}>
			<button
				className={styles.row}
				data-mail-row={subject}
				data-unread={unread ? "" : undefined}
				data-waits={why === undefined ? undefined : ""}
				onClick={onOpen}
				type="button"
			>
				<span className={styles.who}>
					{unread ? <span aria-label={t("unread")} className={styles.dot} role="img" /> : null}
					<span className={styles.whoName}>{who}</span>
					{count > 1 ? <span className={styles.many}>{count}</span> : null}
				</span>
				{account === undefined ? null : <AccountMark account={account} />}
				<span className={styles.when}>
					{files ? <AttachFileIcon aria-label={t("files")} /> : null}
					{starred ? <StarIcon aria-label={t("starred")} /> : null}
					{t("at", at)}
				</span>
				<span className={styles.what}>
					{why === undefined ? null : (
						<span className={styles.why} data-mail-why={why}>
							{t(REASON_WORDS[why])}
						</span>
					)}
					{first ? (
						<span className={styles.label} data-mail-first="">
							{t("firstContact")}
						</span>
					) : null}
					{got === "" ? null : (
						<span className={styles.label} data-mail-row-got={got} title={`${t("arrivedAt")} ${got}`}>
							{got}
						</span>
					)}
					{labels.map((label) => (
						<span className={styles.label} key={label}>
							{label}
						</span>
					))}
					<span className={styles.subject}>{subject === "" ? t("noSubject") : subject}</span>
					<span className={styles.start}>{start}</span>
				</span>
			</button>
			<div className={styles.rowActs}>
				{act(t("doDone"), "done", <CheckIcon />, onSettle)}
				{act(t("doArchive"), "archive", <ArchiveIcon />, onArchive)}
				{act(t("doDelete"), "trash", <DeleteIcon />, onDelete)}
			</div>
		</li>
	);
}

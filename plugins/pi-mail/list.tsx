// The first tab: every account's mail together, or one's; what is common to all by the same name, and what is each
// one's own under it.

import { Button, IconButton, Notice, Search, SegmentedControl } from "@earendil-works/elanor-react";
import { ErrorLine, SettingsIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { AddButtons } from "./accounts.tsx";
import { type Account, ROLES, type Row } from "./contract.ts";
import { AttachFileIcon, StarIcon } from "./icons.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { AccountMark, useTrouble } from "./parts.tsx";
import type { Kind } from "./provider-kinds.ts";
import { addressesOf, type Held, useAnswer } from "./use-mail.ts";

/** `account` `""`: every one; `place`: a role, or `folder:<id>`; `got` `""`: whichever the address. */
export type Filter = {
	readonly account: string;
	readonly place: string;
	readonly got: string;
	readonly words: string;
	readonly limit: number;
};
export const PAGE = 50;
export const FIRST: Filter = { account: "", place: "inbox", got: "", words: "", limit: PAGE };
const EVERY = "every";

export function List({
	held,
	filter,
	canAdd,
	onFilter,
	onOpen,
	onAccounts,
}: {
	readonly held: Held;
	readonly filter: Filter;
	/** Whether this person may add accounts. */
	readonly canAdd: boolean;
	readonly onFilter: (filter: Filter) => void;
	readonly onOpen: (row: Row) => void;
	/** To the accounts; `kind`: to add one of it. */
	readonly onAccounts: (kind?: Kind) => void;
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
	const asked = { account, place, got: chosen === undefined ? "" : got, words, limit };
	const { value: page, error } = useAnswer(
		JSON.stringify({ ...asked, limit: 0 }),
		beat + limit,
		read === undefined || accounts.length === 0 ? undefined : (ctx) => read.list(asked, ctx),
	);
	const [searched, setSearched] = useState<{ words: string; all: boolean }>();
	const narrow = (part: Partial<Filter>) => onFilter({ ...filter, limit: PAGE, ...part });
	if (!ready) return <div className={styles.main} data-mail-list="starting" />;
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
				<IconButton
					aria-label={t("accounts")}
					className={styles.end!}
					data-mail-accounts=""
					hierarchy="tertiary"
					onClick={() => onAccounts()}
					title={t("accounts")}
				>
					<SettingsIcon />
				</IconButton>
			</div>
			<div className={styles.bar}>
				<select
					aria-label={t("place")}
					className={styles.select}
					data-mail-place=""
					onChange={({ currentTarget }) => narrow({ place: currentTarget.value, words: "" })}
					value={place}
				>
					{ROLES.map((role) => (
						<option key={role} value={role}>
							{t(role)}
						</option>
					))}
					{(chosen === undefined ? accounts : [chosen])
						.filter(({ own }) => own.length > 0)
						.map(({ id, name, labels, own }) => (
							<optgroup key={id} label={t(labels ? "labelsOf" : "foldersOf", name)}>
								{own.map((each) => (
									<option key={each.id} value={`folder:${each.id}`}>
										{each.name}
									</option>
								))}
							</optgroup>
						))}
				</select>
				{chosen === undefined || chosen.others.length === 0 || searching || place === "starred" ? null : (
					<select
						aria-label={t("address")}
						className={styles.select}
						data-mail-got=""
						onChange={({ currentTarget }) => narrow({ got: currentTarget.value })}
						value={got}
					>
						<option value="">{t("everyAddress")}</option>
						{addressesOf(chosen).map((address) => (
							<option key={address} value={address.toLowerCase()}>
								{address}
							</option>
						))}
					</select>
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
				<output className={styles.muted} data-mail-filling="">
					{t("filling")}
				</output>
			) : null}
			<ErrorLine text={error ?? action.error} />
			<ul className={styles.list}>
				{rows.map((row) => (
					<ListRow
						account={byId.get(row.account)}
						key={`${row.account} ${row.thread}`}
						onOpen={() => onOpen(row)}
						row={row}
					/>
				))}
			</ul>
			{page !== undefined && rows.length === 0 ? (
				<p className={styles.muted} data-mail-empty="">
					{t(searching ? "nothingFound" : "empty")}
				</p>
			) : null}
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

function ListRow({
	row,
	account,
	onOpen,
}: {
	readonly row: Row;
	readonly account: Account | undefined;
	readonly onOpen: () => void;
}) {
	const { t } = useMessages(messages);
	const { who, subject, start, at, count, unread, starred, files, labels, got } = row;
	return (
		<li>
			<button
				className={styles.row}
				data-mail-row={subject}
				data-unread={unread ? "" : undefined}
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
		</li>
	);
}

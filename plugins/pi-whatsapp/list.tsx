// The chats, newest first, and what is found in them; above, what the AI says of the ones not read.

import { Button, IconButton, Search, SegmentedControl } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AutoAwesomeIcon, ErrorLine, KeepIcon, SettingsIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { Assistant } from "./assistant.tsx";
import { type Row as Listed, ROW_VIEWS, type RowView } from "./contract.ts";
import { messages } from "./messages.ts";
import { type Held, useAnswer, useKind } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

export type Filter = { readonly view: RowView; readonly words: string; readonly limit: number };
const PAGE = 50;
export const FIRST: Filter = { view: "all", words: "", limit: PAGE };

export function List({
	held,
	workspace,
	filter,
	open,
	onFilter,
	onOpen,
	onPhone,
}: {
	readonly held: Held;
	readonly workspace: WorkspaceId;
	readonly filter: Filter;
	readonly open: string;
	readonly onFilter: (filter: Filter) => void;
	readonly onOpen: (chat: string, reach?: string) => void;
	readonly onPhone: () => void;
}) {
	const { t } = useMessages(messages);
	const { beat, line } = held.data.mine;
	const { view, words, limit } = filter;
	const read = held.can.read;
	const [ai, setAi] = useState(false);
	const { value: page, error } = useAnswer(
		JSON.stringify([view, words]),
		beat + limit,
		read === undefined ? undefined : (ctx) => read.rows({ ...filter, people: [], pins: true }, ctx),
	);
	const searching = words.trim() !== "";
	return (
		<div className={styles.main} data-wa-list="">
			<div className={styles.bar}>
				<Search
					aria-label={t("search")}
					data-wa-search=""
					onValueChange={(value) => onFilter({ ...filter, limit: PAGE, words: value })}
					placeholder={t("search")}
					rootClassName={styles.search!}
					value={words}
				/>
				<IconButton
					aria-expanded={ai}
					aria-label={t("aiPending")}
					data-wa-ai-all=""
					hierarchy="tertiary"
					onClick={() => setAi(!ai)}
					title={t("aiPending")}
				>
					<AutoAwesomeIcon />
				</IconButton>
				<IconButton
					aria-label={t("settings")}
					data-wa-settings=""
					hierarchy="tertiary"
					onClick={onPhone}
					title={t("settings")}
				>
					<SettingsIcon />
				</IconButton>
			</div>
			{searching ? null : (
				<div className={styles.views}>
					<SegmentedControl.Root
						aria-label={t("show")}
						onValueChange={([value]) => {
							if (value !== undefined) onFilter({ ...filter, limit: PAGE, view: value as RowView });
						}}
						value={[view]}
					>
						{ROW_VIEWS.map((each) => (
							<SegmentedControl.Item data-wa-view={each} key={each} value={each}>
								{t(each)}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
				</div>
			)}
			{ai ? <Assistant chat="" held={held} onClose={() => setAi(false)} workspace={workspace} /> : null}
			{line.state === "waiting" ? <p className={styles.bad}>{t("tNetwork")}</p> : null}
			{line.filling ? (
				<output className={styles.muted} data-wa-filling="">
					{t("filling")}
				</output>
			) : null}
			<ErrorLine text={error} />
			{searching && page !== undefined && page.rows.length > 0 ? (
				<h3 className={styles.group}>{t("chats")}</h3>
			) : null}
			<ul className={styles.list}>
				{page?.rows.map((chat) => (
					<Row chat={chat} key={chat.id} onOpen={() => onOpen(chat.id)} open={chat.id === open} />
				))}
			</ul>
			{page === undefined || page.found.length === 0 ? null : (
				<>
					<h3 className={styles.group}>{t("found")}</h3>
					<ul className={styles.list}>
						{page.found.map(({ chat, id, name, at, who, text }) => (
							<li key={`${chat} ${id}`}>
								<button
									className={styles.row}
									data-wa-found={id}
									onClick={() => onOpen(chat, id)}
									type="button"
								>
									<span className={styles.name}>{name}</span>
									<span className={styles.when}>{t("when", at)}</span>
									<span className={styles.last}>{who === "" ? text : `${who}: ${text}`}</span>
								</button>
							</li>
						))}
					</ul>
				</>
			)}
			{page !== undefined && page.rows.length + page.found.length === 0 && !line.filling ? (
				<p className={styles.muted} data-wa-empty="">
					{t(searching ? "nothingFound" : "empty")}
				</p>
			) : null}
			{page?.more === true ? (
				<div className={styles.actions}>
					<Button
						data-wa-more=""
						hierarchy="tertiary"
						onClick={() => onFilter({ ...filter, limit: Math.min(limit + PAGE, 1_000) })}
					>
						{t("more")}
					</Button>
				</div>
			) : null}
		</div>
	);
}

function Row({ chat, open, onOpen }: { readonly chat: Listed; readonly open: boolean; readonly onOpen: () => void }) {
	const { t } = useMessages(messages);
	const sayKind = useKind();
	const { name, at, who, mine, kind, text, unread, pinned, muted, waits, group } = chat;
	const by = mine ? t("you") : who;
	const said = kind === "text" ? text : [sayKind(kind), text].filter(Boolean).join(" · ");
	return (
		<li>
			<button
				aria-current={open ? "true" : undefined}
				className={styles.row}
				data-muted={muted ? "" : undefined}
				data-unread={unread === 0 ? undefined : ""}
				data-wa-row={name}
				data-waits={waits ? "" : undefined}
				onClick={onOpen}
				type="button"
			>
				<span className={styles.name}>{name}</span>
				<span className={styles.when}>
					{pinned ? <KeepIcon aria-label={t("pinned")} /> : null}
					{t("when", at)}
				</span>
				<span className={styles.last}>{by === "" ? said : `${by}: ${said}`}</span>
				{waits ? <span className={styles.why}>{t(group ? "whyNamed" : "whyDirect")}</span> : null}
				{unread === 0 ? null : (
					<span aria-label={t("messagesUnread", unread)} className={styles.count} role="img">
						{unread < 0 ? "" : unread > 99 ? "99+" : unread}
					</span>
				)}
			</button>
		</li>
	);
}

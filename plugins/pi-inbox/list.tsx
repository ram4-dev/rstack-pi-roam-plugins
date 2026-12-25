// The one list: what every service has, newest first. Each row says who, through what and which account; red is only for
// what waits for the person.

import { Button, IconButton, Notice, Search, SegmentedControl } from "@earendil-works/elanor-react";
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ArchiveIcon, CheckIcon, DeleteIcon, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, Fragment, useEffect, useRef, useState } from "react";
import { PiInboxLink } from "./agents.tsx";
import type { Answers, Apart, Service } from "./feeds.tsx";
import { AttachFileIcon, MarkEmailReadIcon, MarkEmailUnreadIcon, MuteIcon, StarIcon } from "./icons.tsx";
import styles from "./inbox.module.css";
import { merged, type Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { AGENTS, VIEWS, type View } from "./services.ts";
import type { LaterAct, SourceAct } from "./source.web.ts";

export type Filter = {
	readonly view: View;
	readonly words: string;
	/** `""`: every one. */
	readonly service: string;
	readonly limit: number;
};
export const PAGE = 50;

export type Act = SourceAct | LaterAct;
const ACT_ICONS: Readonly<Record<Act, ComponentType>> = {
	...{ quiet: CheckIcon, done: CheckIcon, archive: ArchiveIcon, trash: DeleteIcon, mute: MuteIcon, unmute: MuteIcon },
	...{ read: MarkEmailReadIcon, unread: MarkEmailUnreadIcon, always: CheckIcon },
};
/** The keys that press them, in the row one is at (`KEYS`, board.tsx). */
const SHORT: Partial<Record<Act, string>> = { archive: "E", trash: "#", read: "U", unread: "U" };
const WHY = { direct: "whyDirect", mention: "whyMention", agent: "whyAgent" } as const;

/** A service's own section: its settings, and all that isn't in this list. */
function Home({ workspace, desk, title }: { workspace: WorkspaceId; desk: ThingId; title: string }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<a className={styles.link} data-inbox-home={title} href={links.href({ kind: "thing", workspace, thing: desk })}>
			{t("open", title)}
		</a>
	);
}

export function List({
	workspace,
	services,
	apart,
	answers,
	filter,
	open,
	onFilter,
	onOpen,
	onAct,
}: {
	readonly workspace: WorkspaceId;
	readonly services: readonly Service[];
	readonly apart: readonly Apart[];
	readonly answers: Answers;
	readonly filter: Filter;
	/** The one shown beside it: `<source> <id>`. */
	readonly open: string;
	readonly onFilter: (part: Partial<Filter>) => void;
	readonly onOpen: (row: Row) => void;
	readonly onAct: (row: Row, act: Act) => void;
}) {
	const { t } = useMessages(messages);
	const { view, words, limit } = filter;
	const byId = new Map(services.map((each) => [each.id, each]));
	// The one used last may be off now.
	const chosen = byId.get(filter.service);
	const asked = chosen === undefined ? services : [chosen];
	const given = Object.fromEntries(asked.flatMap(({ id }) => (answers[id] === undefined ? [] : [[id, answers[id]]])));
	const { rows, more } = merged(given);
	const waits = Object.values(answers).reduce((sum, each) => sum + each.waits, 0);
	const waited = asked.filter(({ id }) => answers[id] === undefined || answers[id].state === "starting");
	const firsts = merged(
		Object.fromEntries(
			Object.entries(given).flatMap(([id, { firsts }]) =>
				firsts === undefined ? [] : [[id, { rows: firsts.rows, more: false }]],
			),
		),
	).rows;
	const firstCount = Object.values(given).reduce((sum, each) => sum + (each.firsts?.count ?? 0), 0);
	const drawn = (row: Row) => {
		const { title, source } = byId.get(row.source)!;
		return (
			<ListRow
				account={(row.account ?? answers[row.source]!.account).name}
				Icon={source.Icon}
				key={`${row.source} ${row.id} ${row.reach ?? ""}`}
				onAct={(act) => onAct(row, act)}
				onOpen={() => onOpen(row)}
				open={open === `${row.source} ${row.id}`}
				row={row}
				service={title}
			/>
		);
	};
	return (
		<div className={styles.list} data-inbox-list="">
			<div className={styles.top}>
				<Search
					aria-label={t("search")}
					data-inbox-search=""
					onValueChange={(value) => onFilter({ words: value })}
					placeholder={t("search")}
					rootClassName={styles.search!}
					value={words}
				/>
				<SegmentedControl.Root
					aria-label={t("show")}
					onValueChange={([value]) => value !== undefined && onFilter({ view: value as View })}
					value={[view]}
				>
					{VIEWS.map((each) => (
						<SegmentedControl.Item data-inbox-view={each} key={each} value={each}>
							<span className={styles.viewName}>
								{each === "waits" ? (
									<>
										<span className={styles.long}>{t("waits")}</span>
										<span aria-label={t("waits")} className={styles.short} role="img">
											{t("waitsShort")}
										</span>
									</>
								) : (
									t(each)
								)}
								{each === "waits" && waits > 0 ? <span className={styles.count}>{waits}</span> : null}
							</span>
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
				<fieldset aria-label={t("services")} className={styles.services}>
					{services.map(({ id, title, source: { Icon } }) => (
						<button
							aria-pressed={chosen?.id === id}
							className={styles.service}
							data-inbox-service={id}
							key={id}
							onClick={() => onFilter({ service: chosen?.id === id ? "" : id })}
							type="button"
						>
							<Icon />
							{title}
						</button>
					))}
				</fieldset>
				{chosen === undefined ? null : (
					<p className={styles.home}>
						{chosen.id === AGENTS ? (
							<PiInboxLink workspace={workspace} />
						) : chosen.desk === undefined ? null : (
							<Home desk={chosen.desk} title={chosen.title} workspace={workspace} />
						)}
					</p>
				)}
			</div>
			{asked.map(({ id, title, desk }) => {
				const state = answers[id]?.state;
				if (state === undefined || state === "on" || state === "starting") return null;
				// Nothing linked is no trouble: it is said quietly.
				if (state === "off")
					return (
						<p className={styles.apart} data-inbox-off={id} key={id}>
							{t("off", title)}{" "}
							{desk === undefined ? null : <Home desk={desk} title={title} workspace={workspace} />}
						</p>
					);
				return (
					<Notice.Root data-inbox-trouble={id} key={id} live={false} semantic="warning">
						<Notice.Icon />
						<Notice.Title>{id === AGENTS ? t("agentsLate") : t(state, title)}</Notice.Title>
						<Notice.Actions>
							{id === AGENTS ? (
								<PiInboxLink workspace={workspace} />
							) : desk === undefined ? null : (
								<Home desk={desk} title={title} workspace={workspace} />
							)}
						</Notice.Actions>
					</Notice.Root>
				);
			})}
			{chosen !== undefined
				? null
				: apart.map(({ id, title, desk }) => (
						<p className={styles.apart} data-inbox-apart={id} key={id}>
							{t("apart", title)} <Home desk={desk} title={title} workspace={workspace} />
						</p>
					))}
			<ul className={styles.rows}>
				{rows.map((row, at) => {
					const before = rows[at - 1];
					const fresh = before === undefined || t("day", before.at) !== t("day", row.at);
					return (
						<Fragment key={`${row.source} ${row.id} ${row.reach ?? ""}`}>
							{fresh ? <li className={styles.day}>{t("day", row.at)}</li> : null}
							{drawn(row)}
						</Fragment>
					);
				})}
			</ul>
			{rows.length > 0 ? null : (
				<p className={styles.muted} data-inbox-empty={waited.length > 0 ? "starting" : ""}>
					{t(
						waited.length > 0
							? "starting"
							: words.trim() !== ""
								? "nothingFound"
								: view === "waits"
									? "allDone"
									: "empty",
					)}
				</p>
			)}
			{view !== "waits" || words.trim() !== "" || firstCount === 0 ? null : (
				<details className={styles.firsts} data-inbox-firsts={firstCount}>
					<summary>{t("firsts", firstCount)}</summary>
					<p className={styles.apart}>{t("firstsLine")}</p>
					<ul className={styles.rows}>{firsts.map(drawn)}</ul>
				</details>
			)}
			{more && limit < 1_000 ? (
				<Button data-inbox-more="" hierarchy="tertiary" onClick={() => onFilter({ limit: limit + PAGE })}>
					{t("more")}
				</Button>
			) : null}
		</div>
	);
}

/**
 * One row, the same for every service: who, what and when, and in the background through where it came. In one line where
 * there is room and in two where there isn't (inbox.module.css), so what is told in chips there is told in words here.
 */
function ListRow({
	row,
	Icon,
	service,
	account,
	open,
	onOpen,
	onAct,
}: {
	readonly row: Row;
	readonly Icon: ComponentType;
	readonly service: string;
	readonly account: string;
	readonly open: boolean;
	readonly onOpen: () => void;
	readonly onAct: (act: Act) => void;
}) {
	const { t } = useMessages(messages);
	const { who, subject = "", start, at, unread, waits, why = "direct", first, muted, draft, acts, also = [] } = row;
	const reason = row.reason ?? t(WHY[why]);
	const { count = 0, starred, files, labels = [], got = "" } = row;
	const isUnread = unread !== 0 && !muted;
	/** Drawn from the first time somebody comes near: three buttons a row are most of what a list costs. */
	const [near, setNear] = useState(false);
	const item = useRef<HTMLLIElement>(null);
	// Opening one makes the list narrower and its rows taller: the open one stays in sight.
	useEffect(() => {
		if (open) item.current?.scrollIntoView({ block: "nearest" });
	}, [open]);
	const told = [
		...(first === true ? [t("firstContact")] : []),
		...(draft === true ? [t("draft")] : []),
		...(muted ? [t("muted")] : []),
	];
	// One this Inbox doesn't know, of a service that came after it, is left out.
	const all: readonly Act[] = [
		...acts.filter((act) => act === "done"),
		...also,
		...acts.filter((act) => act !== "done" && act !== "quiet"),
	].filter((act) => act in ACT_ICONS && act !== "always");
	const via = row.account?.name || service;
	const name = subject === "" ? who : subject;
	return (
		<li className={styles.item} onFocus={() => setNear(true)} onPointerEnter={() => setNear(true)} ref={item}>
			<button
				aria-current={open ? "true" : undefined}
				className={styles.row}
				data-inbox-row={name}
				data-muted={muted ? "" : undefined}
				data-source={row.source}
				data-unread={isUnread ? "" : undefined}
				data-waits={waits ? "" : undefined}
				onClick={onOpen}
				type="button"
			>
				<span className={styles.dot}>
					{isUnread || waits ? (
						<span aria-label={t(waits ? "attention" : "notRead")} data-inbox-dot="" role="img" />
					) : null}
				</span>
				<span className={styles.icon} title={service}>
					<Icon />
				</span>
				<span className={styles.who}>
					<span className={styles.name}>{who}</span>
					{count > 1 ? <span className={styles.size}>{count}</span> : null}
				</span>
				<span className={styles.via} title={[service, account, got].filter(Boolean).join(" · ")}>
					{waits ? <b className={styles.told}>{reason} · </b> : null}
					{via}
					<span className={styles.told}>
						{[...told, got, ...labels].filter(Boolean).map((each) => ` · ${each}`)}
					</span>
				</span>
				<span className={styles.when}>{t("when", at)}</span>
				<span className={styles.what}>
					{subject === "" ? null : <span className={styles.subject}>{subject}</span>}
					<span className={styles.start}>{start}</span>
				</span>
				<span className={styles.marks}>
					{waits ? <span className={styles.why}>{reason}</span> : null}
					<span className={styles.chips}>
						{told.map((each) => (
							<span className={styles.chip} data-inbox-first={first === true ? "" : undefined} key={each}>
								{each}
							</span>
						))}
						{got === "" ? null : (
							<span className={styles.chip} data-inbox-got={got} title={t("cameTo", got)}>
								{got}
							</span>
						)}
						{labels.map((label) => (
							<span className={styles.chip} data-inbox-label={label} key={label}>
								{label}
							</span>
						))}
					</span>
					{files === true ? <AttachFileIcon aria-label={t("files")} /> : null}
					{starred === true ? <StarIcon aria-label={t("starred")} /> : null}
					{subject !== "" || unread <= 0 ? null : (
						<span aria-label={t("unreadMessages", unread)} className={styles.many} role="img">
							{unread > 99 ? "99+" : unread}
						</span>
					)}
				</span>
			</button>
			<div className={styles.acts}>
				{(near ? all : []).map((act) => {
					const ActIcon = ACT_ICONS[act];
					const key = SHORT[act];
					const label = t(act === "unread" ? "markUnread" : act);
					return (
						<IconButton
							aria-label={`${label}: ${name}`}
							data-inbox-act={act}
							hierarchy="tertiary"
							key={act}
							onClick={() => onAct(act)}
							title={key === undefined ? label : `${label} · ${key}`}
						>
							<ActIcon />
						</IconButton>
					);
				})}
			</div>
		</li>
	);
}

// The one list: what every service has, newest first. Each row says who, through what and which account; red is only for
// what waits for the person.

import { Button, IconButton, Notice, Search, SegmentedControl } from "@earendil-works/elanor-react";
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ArchiveIcon, CheckIcon, DeleteIcon, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, Fragment, type SVGProps, useState } from "react";
import { PiInboxLink } from "./agents.tsx";
import type { Answers, Apart, Service } from "./feeds.tsx";
import styles from "./inbox.module.css";
import { merged, type Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { AGENTS, VIEWS, type View } from "./services.ts";
import type { SourceAct } from "./source.web.ts";

export type Filter = {
	readonly view: View;
	readonly words: string;
	/** `""`: every one. */
	readonly service: string;
	readonly limit: number;
};
export const PAGE = 50;

/** Google Material Symbols, Apache-2.0: `volume_off`, which Pi's page doesn't export. */
const MuteIcon = (props: SVGProps<SVGSVGElement>) => (
	<svg aria-hidden="true" fill="currentColor" height={20} viewBox="0 0 24 24" width={20} {...props}>
		<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
	</svg>
);
const ACT_ICONS: Readonly<Record<SourceAct, ComponentType>> = {
	...{ quiet: CheckIcon, done: CheckIcon, archive: ArchiveIcon, trash: DeleteIcon, mute: MuteIcon, unmute: MuteIcon },
};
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
	readonly onAct: (row: Row, act: SourceAct) => void;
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
								{t(each)}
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
			{chosen === undefined ? null : (
				<p className={styles.apart}>
					{chosen.id === AGENTS ? (
						<PiInboxLink workspace={workspace} />
					) : chosen.desk === undefined ? null : (
						<Home desk={chosen.desk} title={chosen.title} workspace={workspace} />
					)}
				</p>
			)}
		</div>
	);
}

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
	readonly onAct: (act: SourceAct) => void;
}) {
	const { t } = useMessages(messages);
	const { who, subject = "", start, at, unread, waits, why, first, muted, draft, acts } = row;
	/** Drawn from the first time somebody comes near: three buttons a row are most of what a list costs. */
	const [near, setNear] = useState(false);
	return (
		<li className={styles.item} onFocus={() => setNear(true)} onPointerEnter={() => setNear(true)}>
			<button
				aria-current={open ? "true" : undefined}
				className={styles.row}
				data-inbox-row={subject === "" ? who : subject}
				data-muted={muted ? "" : undefined}
				data-source={row.source}
				data-unread={unread === 0 || muted ? undefined : ""}
				data-waits={waits ? "" : undefined}
				onClick={onOpen}
				type="button"
			>
				<span className={styles.icon} title={service}>
					<Icon />
				</span>
				<span className={styles.who}>{who}</span>
				<span className={styles.when}>{t("when", at)}</span>
				<span className={styles.what}>
					{subject === "" ? null : <span className={styles.subject}>{subject}</span>}
					<span className={styles.start}>{start}</span>
				</span>
				{subject !== "" || unread === 0 ? null : (
					<span aria-label={t("unreadMessages", unread)} className={styles.many} role="img">
						{unread < 0 ? "" : unread > 99 ? "99+" : unread}
					</span>
				)}
				<span className={styles.by}>
					<span className={styles.account}>{[service, account].filter(Boolean).join(" · ")}</span>
					{waits && why !== undefined ? <span className={styles.why}>{t(WHY[why])}</span> : null}
					{first === true ? <span data-inbox-first="">{t("firstContact")}</span> : null}
					{draft === true ? <span>{t("draft")}</span> : null}
					{muted ? <span>{t("muted")}</span> : null}
				</span>
			</button>
			<div className={styles.acts}>
				{(near ? acts.filter((act) => act !== "quiet") : []).map((act) => {
					const ActIcon = ACT_ICONS[act];
					return (
						<IconButton
							aria-label={`${t(act)}: ${subject === "" ? who : subject}`}
							data-inbox-act={act}
							hierarchy="tertiary"
							key={act}
							onClick={() => onAct(act)}
							title={t(act)}
						>
							<ActIcon />
						</IconButton>
					);
				})}
			</div>
		</li>
	);
}

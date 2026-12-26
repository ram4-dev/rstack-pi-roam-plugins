// The one list: what every service has, newest first. Each row says who, through what and which account; red is only for
// what waits for the person.

import { Button, IconButton, Notice, Search, SegmentedControl } from "@earendil-works/elanor-react";
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArchiveIcon,
	CheckIcon,
	CloseIcon,
	DeleteIcon,
	ErrorLine,
	KeyboardArrowDownIcon,
	SettingsIcon,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { PiInboxLink } from "./agents.tsx";
import { type Answers, type Apart, needing, needsOf, type Service } from "./feeds.tsx";
import { useHold } from "./hold.ts";
import { AttachFileIcon, FilterIcon, MarkEmailReadIcon, MarkEmailUnreadIcon, MuteIcon, StarIcon } from "./icons.tsx";
import styles from "./inbox.module.css";
import { merged, type Row } from "./merge.ts";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import { type Drawn, grouped } from "./notices.ts";
import { AGENTS, VIEWS, type View } from "./services.ts";
import type { LaterAct, SourceAct } from "./source.web.ts";

/** What is looked for: only while the person looks for it. Without one, everything there is. */
export type Filter = {
	readonly view: View;
	readonly words: string;
	/** `""`: every one. */
	readonly service: string;
	readonly limit: number;
};
export const NO_FILTER = { view: "all", words: "", service: "" } as const satisfies Partial<Filter>;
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

/** What of a service needs the person: which account, what happened, and what puts it right. */
function Need({
	service,
	need,
	workspace,
}: {
	service: Service;
	need: SourceNeed | undefined;
	workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { id, title, desk } = service;
	const { who = "", says = t("stopped", title), fix } = need ?? {};
	return (
		<Notice.Root
			data-inbox-need={need?.id ?? ""}
			data-inbox-trouble={id}
			data-quiet={need?.quiet ? "" : undefined}
			live={false}
			semantic="warning"
		>
			<Notice.Icon />
			<Notice.Title>
				<b>{[title, who].filter(Boolean).join(" · ")}</b>
				{`: ${says}`}
				<ErrorLine text={action.error} />
			</Notice.Title>
			<Notice.Actions>
				{fix === undefined ? (
					desk === undefined ? null : (
						<Home desk={desk} title={title} workspace={workspace} />
					)
				) : fix.href === undefined ? (
					<Notice.Action data-inbox-fix="" disabled={action.pending} onClick={() => action.run(() => fix.run!())}>
						{fix.label}
					</Notice.Action>
				) : (
					<a className={styles.link} data-inbox-fix="" href={fix.href}>
						{fix.label}
					</a>
				)}
			</Notice.Actions>
		</Notice.Root>
	);
}

export function List({
	workspace,
	services,
	apart,
	answers,
	attention,
	filter,
	open,
	onFilter,
	onOpen,
	onAct,
	onAll,
}: {
	readonly workspace: WorkspaceId;
	readonly services: readonly Service[];
	readonly apart: readonly Apart[];
	/** What the filter gives; and, whatever it is, all that needs attention. */
	readonly answers: Answers;
	readonly attention: Answers;
	readonly filter: Filter;
	/** The one shown beside it: `<source> <id>`. */
	readonly open: string;
	readonly onFilter: (part: Partial<Filter>) => void;
	readonly onOpen: (row: Row) => void;
	readonly onAct: (row: Row, act: Act) => void;
	/** Done with, all of them at once. */
	readonly onAll: (rows: readonly Row[]) => void;
}) {
	const { t } = useMessages(messages);
	const { view, words, limit } = filter;
	const byId = new Map(services.map((each) => [each.id, each]));
	// The one used last may be off now.
	const chosen = byId.get(filter.service);
	const asked = chosen === undefined ? services : [chosen];
	const of = (all: Answers): Answers =>
		Object.fromEntries(asked.flatMap(({ id }) => (all[id] === undefined ? [] : [[id, all[id]]])));
	const given = of(answers);
	const found = merged(given);
	const { more } = found;
	const waited = asked.filter(({ id }) => answers[id] === undefined || answers[id].state === "starting");
	/** One list of all there is: first what needs attention, and the rest by its time. Looking for something, only that. */
	const whole = view !== "unread" && words.trim() === "";
	const top = whole ? of(attention) : {};
	const waiting = merged(top).rows.filter(({ waits }) => waits);
	const waits = Object.values(top).reduce((sum, each) => sum + each.waits, 0);
	const keyOf = (row: Row) => `${row.source} ${row.id} ${row.reach ?? ""}`;
	const above = new Set(waiting.map(keyOf));
	const rows = view === "waits" ? [] : found.rows.filter((row) => !whole || (!above.has(keyOf(row)) && !row.waits));
	const firsts = merged(
		Object.fromEntries(
			Object.entries(top).flatMap(([id, { firsts }]) =>
				firsts === undefined ? [] : [[id, { rows: firsts.rows, more: false }]],
			),
		),
	).rows;
	const firstCount = Object.values(top).reduce((sum, each) => sum + (each.firsts?.count ?? 0), 0);
	const filtered = [
		...(view === "all" ? [] : [t(view)]),
		...(chosen === undefined ? [] : [chosen.title]),
		...(words.trim() === "" ? [] : [`«${words.trim()}»`]),
	];
	const [choosing, setChoosing] = useState(false);
	/** Whether the ways into each service's section are in sight. */
	const [going, setGoing] = useState(false);
	/** Of every service, whatever is looked for: nothing else says them. */
	const needs = services.flatMap((service) =>
		needsOf(attention[service.id]).map((need) => ({
			quiet: need?.quiet === true,
			drawn: <Need key={`${service.id} ${need?.id}`} need={need} service={service} workspace={workspace} />,
		})),
	);
	const asking = needs.filter(({ quiet }) => !quiet);
	const counted = waits + needing(attention);
	/** The one whose choices are open, and whether all are about to be done with. */
	const [chosenRow, setChosenRow] = useState<string>();
	const [sure, setSure] = useState(false);
	const drawn = (row: Row) => {
		const key = keyOf(row);
		const { title, source } = byId.get(row.source)!;
		return (
			<ListRow
				account={(row.account ?? answers[row.source]!.account).name}
				Icon={source.Icon}
				key={key}
				asked={chosenRow === key}
				onAct={(act) => {
					setChosenRow(undefined);
					onAct(row, act);
				}}
				onAsk={(on) => setChosenRow(on ? key : undefined)}
				onOpen={() => onOpen(row)}
				open={open === `${row.source} ${row.id}`}
				row={row}
				service={title}
			/>
		);
	};
	/** Those of one origin that are open, one by one. */
	const [spread, setSpread] = useState<ReadonlySet<string>>(new Set());
	const shown = ({ key, rows }: Drawn<Row>) => {
		const [first] = rows;
		if (rows.length === 1) return drawn(first);
		const { title, source } = byId.get(first.source)!;
		const isOpen = spread.has(key);
		return (
			<GroupRow
				Icon={source.Icon}
				key={key}
				onAll={() => onAll(rows)}
				onSpread={() => {
					const next = new Set(spread);
					if (!next.delete(key)) next.add(key);
					setSpread(next);
				}}
				open={isOpen}
				rows={rows}
				service={title}
			>
				{isOpen ? <ul className={styles.rows}>{rows.map(drawn)}</ul> : null}
			</GroupRow>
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
				<IconButton
					aria-expanded={going}
					aria-label={t("places")}
					data-inbox-places=""
					hierarchy="tertiary"
					onClick={() => setGoing(!going)}
					title={t("places")}
				>
					<SettingsIcon />
				</IconButton>
				<IconButton
					aria-expanded={choosing}
					aria-label={t("filter")}
					data-inbox-filter=""
					hierarchy="tertiary"
					onClick={() => setChoosing(!choosing)}
					title={t("filter")}
				>
					<FilterIcon />
				</IconButton>
			</div>
			{going ? (
				<nav aria-label={t("places")} className={styles.places} data-inbox-ways="">
					{services.map(({ id, title, desk, source: { Icon } }) => {
						const { places } = (attention[id] ?? {}) as Partial<AnswerWithNeeds>;
						return desk === undefined ? null : (
							<div key={id}>
								<span className={styles.placesOf}>
									<Icon />
									{title}
								</span>
								{places === undefined ? (
									<Home desk={desk} title={title} workspace={workspace} />
								) : (
									places.map(({ id: place, name, href }) => (
										<a className={styles.link} data-inbox-way={`${id} ${place}`} href={href} key={place}>
											{name}
										</a>
									))
								)}
							</div>
						);
					})}
				</nav>
			) : null}
			{choosing ? (
				<div className={styles.filters} data-inbox-filters="">
					<SegmentedControl.Root
						aria-label={t("show")}
						onValueChange={([value]) => value !== undefined && onFilter({ view: value as View })}
						value={[view]}
					>
						{VIEWS.map((each) => (
							<SegmentedControl.Item data-inbox-view={each} key={each} value={each}>
								{t(each === "waits" ? "waitsShort" : each)}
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
			) : null}
			{filtered.length === 0 ? null : (
				<div className={styles.filtered} data-inbox-filtered={filtered.join(" · ")}>
					<span>{t("only", filtered.join(" · "))}</span>
					<Button
						data-inbox-unfilter=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							setChoosing(false);
							onFilter(NO_FILTER);
						}}
					>
						<CloseIcon />
						{t("unfilter")}
					</Button>
					{chosen === undefined ? null : (
						<span className={styles.home}>
							{chosen.id === AGENTS ? (
								<PiInboxLink workspace={workspace} />
							) : chosen.desk === undefined ? null : (
								<Home desk={chosen.desk} title={chosen.title} workspace={workspace} />
							)}
						</span>
					)}
				</div>
			)}
			{needs.map(({ quiet, drawn }) => (quiet ? drawn : null))}
			{asked.map(({ id, title, desk }) => {
				// What a service says of itself is told by it (`needs`).
				if (answers[id]?.state !== "late" || needsOf(attention[id]).length > 0) return null;
				return (
					<Notice.Root data-inbox-trouble={id} key={id} live={false} semantic="warning">
						<Notice.Icon />
						<Notice.Title>{id === AGENTS ? t("agentsLate") : t("late", title)}</Notice.Title>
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
			{waiting.length + asking.length === 0 ? null : (
				<section aria-label={t("waits")} data-inbox-attention={counted}>
					<header className={styles.section}>
						<h3 className={styles.sectionName}>{t("waits")}</h3>
						<span className={styles.count}>{counted > 99 ? "99+" : counted}</span>
						{waiting.length < 2 ? null : (
							<div className={styles.all} data-inbox-all={sure ? "sure" : ""}>
								{sure ? (
									<>
										<span>{t("sureAll", waiting.length)}</span>
										<Button
											data-inbox-all-yes=""
											density="compact"
											onClick={() => {
												setSure(false);
												onAll(waiting);
											}}
										>
											{t("yesAll")}
										</Button>
										<Button density="compact" hierarchy="tertiary" onClick={() => setSure(false)}>
											{t("cancel")}
										</Button>
									</>
								) : (
									<Button
										data-inbox-all-ask=""
										density="compact"
										hierarchy="tertiary"
										onClick={() => setSure(true)}
									>
										<CheckIcon />
										<span className={styles.long}>{t("doneAll")}</span>
										<span aria-label={t("doneAll")} className={styles.short} role="img">
											{t("doneAllShort")}
										</span>
									</Button>
								)}
							</div>
						)}
					</header>
					{asking.map(({ drawn }) => drawn)}
					<ul className={styles.rows}>{grouped(waiting).map(shown)}</ul>
				</section>
			)}
			{view !== "waits" || firstCount === 0 ? null : (
				<details className={styles.firsts} data-inbox-firsts={firstCount}>
					<summary>{t("firsts", firstCount)}</summary>
					<p className={styles.apart}>{t("firstsLine")}</p>
					<ul className={styles.rows}>{firsts.map(drawn)}</ul>
				</details>
			)}
			<ul className={styles.rows}>
				{grouped(rows, (row) => t("day", row.at)).map((each, at, all) => {
					const [{ at: now }] = each.rows;
					const before = all[at - 1]?.rows[0].at;
					const fresh = before === undefined || t("day", before) !== t("day", now);
					return (
						<Fragment key={each.key}>
							{fresh ? <li className={styles.day}>{t("day", now)}</li> : null}
							{shown(each)}
						</Fragment>
					);
				})}
			</ul>
			{rows.length > 0 || waiting.length + asking.length > 0 ? null : (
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
			{more && view !== "waits" && limit < 1_000 ? (
				<Button data-inbox-more="" hierarchy="tertiary" onClick={() => onFilter({ limit: limit + PAGE })}>
					{t("more")}
				</Button>
			) : null}
			{/* Quietly, at the end: neither is any trouble. */}
			{asked.map(({ id, title, desk }) =>
				answers[id]?.state !== "off" ? null : (
					<p className={styles.apart} data-inbox-off={id} key={id}>
						{t("off", title)}{" "}
						{desk === undefined ? null : <Home desk={desk} title={title} workspace={workspace} />}
					</p>
				),
			)}
			{chosen !== undefined
				? null
				: apart.map(({ id, title, desk }) => (
						<p className={styles.apart} data-inbox-apart={id} key={id}>
							{t("apart", title)} <Home desk={desk} title={title} workspace={workspace} />
						</p>
					))}
		</div>
	);
}

/** Several of a program that repeats itself, as one: pressed, each shows under it. */
function GroupRow({
	rows,
	Icon,
	service,
	open,
	onSpread,
	onAll,
	children,
}: {
	readonly rows: readonly [Row, ...Row[]];
	readonly Icon: ComponentType;
	readonly service: string;
	readonly open: boolean;
	readonly onSpread: () => void;
	readonly onAll: () => void;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const [{ who, subject = "", start, at, account }] = rows;
	const waits = rows.some((row) => row.waits);
	const unread = rows.some((row) => row.unread !== 0);
	const name = t("some", rows.length, who);
	return (
		<li className={styles.item} data-inbox-group={rows.length} data-ready={waits ? "" : undefined}>
			<button
				aria-expanded={open}
				className={styles.row}
				data-inbox-origin={who}
				data-unread={unread ? "" : undefined}
				data-waits={waits ? "" : undefined}
				onClick={onSpread}
				title={t("showThem")}
				type="button"
			>
				<span className={styles.dot}>
					{unread || waits ? (
						<span aria-label={t(waits ? "attention" : "notRead")} data-inbox-dot="" role="img" />
					) : null}
				</span>
				<span className={styles.icon} title={service}>
					<Icon />
				</span>
				<span className={styles.who}>
					<span className={styles.name}>{name}</span>
				</span>
				<span className={styles.via}>{account?.name || service}</span>
				<span className={styles.when}>{t("when", at)}</span>
				<span className={styles.what}>
					{subject === "" ? null : <span className={styles.subject}>{subject}</span>}
					<span className={styles.start}>{start}</span>
				</span>
				<span className={styles.marks}>
					<KeyboardArrowDownIcon aria-hidden="true" className={styles.chevron} />
				</span>
			</button>
			{waits ? (
				<button
					aria-label={`${t("done")}: ${name}`}
					className={styles.ready}
					data-inbox-act="done"
					data-waits=""
					onClick={onAll}
					type="button"
				>
					<CheckIcon />
					<span>{t("done")}</span>
				</button>
			) : null}
			{open ? <div className={styles.spread}>{children}</div> : null}
		</li>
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
	asked,
	onOpen,
	onAsk,
	onAct,
}: {
	readonly row: Row;
	readonly Icon: ComponentType;
	readonly service: string;
	readonly account: string;
	readonly open: boolean;
	/** All that can be done with it is in sight, in words. */
	readonly asked: boolean;
	readonly onOpen: () => void;
	readonly onAsk: (on: boolean) => void;
	readonly onAct: (act: Act) => void;
}) {
	const { t } = useMessages(messages);
	const {
		who,
		subject = "",
		start,
		at,
		unread,
		waits,
		why = "direct",
		first,
		muted,
		draft,
		acts,
		also = [],
		note,
	} = row;
	const words = row.reason ?? t(WHY[why]);
	/** Said once, if that is all there is to say. */
	const reason = words === subject ? undefined : words;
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
		...(note === undefined ? [] : [note]),
	];
	// One this Inbox doesn't know, of a service that came after it, is left out.
	const known = [...also, ...acts].filter((act) => act in ACT_ICONS);
	const ready = known.includes("done");
	const quick = known.filter((act) => act !== "done" && act !== "quiet" && act !== "always");
	const every = [...(ready ? (["done"] as const) : []), ...known.filter((act) => act !== "done")];
	const nameOf = (act: Act) => t(act !== "unread" ? act : row.source === AGENTS ? "asBefore" : "markUnread");
	const hold = useHold(() => onAsk(!asked));
	/** A link where it goes somewhere else, for whoever opens it in another tab. */
	const Press = (row.href === undefined ? "button" : "a") as "button";
	const via = row.account?.name || service;
	const name = subject === "" ? who : subject;
	return (
		<li
			className={styles.item}
			data-asked={asked ? "" : undefined}
			data-ready={ready ? "" : undefined}
			onFocus={() => setNear(true)}
			onPointerEnter={() => setNear(true)}
			ref={item}
		>
			<Press
				{...hold}
				{...(row.href === undefined ? { type: "button" as const } : { href: row.href })}
				aria-current={open ? "true" : undefined}
				className={styles.row}
				data-inbox-row={name}
				data-muted={muted ? "" : undefined}
				data-source={row.source}
				data-unread={isUnread ? "" : undefined}
				data-waits={waits ? "" : undefined}
				onClick={onOpen}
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
					{waits && reason !== undefined ? <b className={styles.told}>{reason} · </b> : null}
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
					{waits && reason !== undefined ? <span className={styles.why}>{reason}</span> : null}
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
			</Press>
			<div className={styles.acts}>
				{(near && !asked ? quick : []).map((act) => {
					const ActIcon = ACT_ICONS[act];
					const key = SHORT[act];
					const label = nameOf(act);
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
			{/* Always in sight, for a finger too: one press, and it needs no more. */}
			{ready ? (
				<button
					aria-label={`${t("done")}: ${name}`}
					className={styles.ready}
					data-inbox-act="done"
					data-waits={waits ? "" : undefined}
					onClick={() => onAct("done")}
					type="button"
				>
					<CheckIcon />
					<span>{t("done")}</span>
				</button>
			) : null}
			{asked ? (
				<div className={styles.choices} data-inbox-choices="">
					{every.map((act) => {
						const ActIcon = ACT_ICONS[act];
						return (
							<Button
								data-inbox-choice={act}
								density="compact"
								hierarchy="secondary"
								key={act}
								onClick={() => onAct(act)}
							>
								<ActIcon />
								{nameOf(act)}
							</Button>
						);
					})}
					<Button density="compact" hierarchy="tertiary" onClick={() => onAsk(false)}>
						{t("close")}
					</Button>
				</div>
			) : null}
		</li>
	);
}

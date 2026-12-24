// The captain's memory in the panel: its index as the captain has it, each page a press away.

import { Button, EmptyState } from "@earendil-works/elanor-react";
import type { EpochMs, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMe, useMessages, usePeople } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import styles from "./captains.module.css";
import type { Book } from "./contract.ts";
import { messages } from "./messages.ts";
import type { useLogbook } from "./use-logbook.ts";
import type { PageBy, PageLine } from "./wiki-contract.ts";
import { isOver, marksOf, wholePages } from "./wiki-marks.ts";

export const MEMORY_READ = ["wiki"] as const;
export type MemoryHeld = Extract<ReturnType<typeof useLogbook<typeof MEMORY_READ>>, { kind: "ready" }>["held"];

/** Who wrote, as a person reads it. */
export function Writer({ by, home }: { readonly by: PageBy; readonly home: WorkspaceId }) {
	const { t } = useMessages(messages);
	const me = useMe();
	const people = usePeople(home);
	if (by.kind !== "person")
		return t(by.kind === "captain" ? "byCaptain" : by.kind === "before" ? "byBefore" : "byServer");
	if (me?.kind === "person" && me.person === by.person) return t("byYou");
	const row =
		people.kind === "ready"
			? people.rows.find(({ party }) => party.kind === "person" && party.person === by.person)
			: undefined;
	return row === undefined || row.name === "" ? t("bySomeone") : row.name;
}

/** What a page needs seeing to, each in a word. */
export function Marks({ page, whole }: { readonly page: PageLine; readonly whole: ReadonlySet<string> }) {
	const { t } = useMessages(messages);
	const pin = !page.pinned
		? undefined
		: whole.has(page.key)
			? "pinned"
			: page.sources.length > 0
				? "pinnedOthers"
				: "pinnedNoRoom";
	return [
		pin === undefined ? null : (
			<span className={styles.pageMark} data-captain-page-pin={pin} key="pin">
				{t(pin)}
			</span>
		),
		...marksOf(page, Date.now()).map((mark) => (
			<span className={styles.pageMark} data-captain-page-mark={mark} key={mark}>
				{mark === "like" ? t("markLike", page.like ?? "") : t(MARKS[mark])}
			</span>
		)),
	];
}
const MARKS = { old: "markOld", long: "markLong", undescribed: "markUndescribed" } as const;

export function MemoryList({
	book,
	held,
	home,
	readOnly,
	open,
	onNew,
}: {
	readonly book: Book;
	readonly held: MemoryHeld;
	readonly home: WorkspaceId;
	readonly readOnly: boolean;
	readonly open: (key: string) => void;
	readonly onNew: () => void;
}) {
	const { t } = useMessages(messages);
	const { wiki } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(edit);
	const whole = wholePages(book, wiki, Date.now());
	const [showsGone, setShowsGone] = useState(false);
	const bring = async (key: string, rev: number) => {
		if (edit === undefined) return;
		await action.run((ctx) => edit.restorePage({ key, rev }, ctx));
	};
	return (
		<div className={styles.memory} data-captain-memory="">
			{isOver(book) ? (
				<p className={styles.callout} data-tone="warning">
					{t("tooLong")}
				</p>
			) : null}
			{wiki.pages.length === 0 ? (
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={3}>{t("noPagesTitle")}</EmptyState.Title>
							<EmptyState.Description>{t("noPages")}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : (
				<ul className={styles.rows}>
					{wiki.pages.map((page) => (
						<li className={`${styles.row} ${styles.pageRow}`} key={page.key}>
							<span className={styles.rowBody}>
								<button
									className={styles.rowMain}
									data-captain-page-row={page.name}
									onClick={() => open(page.key)}
									type="button"
								>
									<span className={styles.rowTitle}>{page.name}</span>
								</button>
								{page.about === "" ? null : <span className={styles.rowText}>{page.about}</span>}
								<span className={styles.rowMeta}>
									{page.at === 0 ? null : <TimeAgo at={page.at as EpochMs} />}
									<Marks page={page} whole={whole} />
									{page.sources.length === 0 ? null : <span>{t("hasData")}</span>}
								</span>
							</span>
						</li>
					))}
				</ul>
			)}
			{edit === undefined ? null : (
				<div>
					<Button data-captain-page-new="" hierarchy="secondary" onClick={onNew}>
						{t("newPage")}
					</Button>
				</div>
			)}
			{wiki.gone.length === 0 ? null : (
				<section>
					<button
						aria-expanded={showsGone}
						className={styles.groupHead}
						data-captain-pages-gone=""
						onClick={() => setShowsGone(!showsGone)}
						type="button"
					>
						{t("gonePages", wiki.gone.length)}
					</button>
					{showsGone ? (
						<ul className={styles.rows}>
							{wiki.gone.map(({ key, name, rev, at, by }) => (
								<li className={`${styles.row} ${styles.pageRow}`} key={key}>
									<span className={styles.rowBody}>
										<span className={styles.rowTitle}>{name}</span>
										<span className={styles.rowMeta}>
											<Writer by={by} home={home} />
											<TimeAgo at={at as EpochMs} />
										</span>
									</span>
									{edit === undefined ? null : (
										<Button
											data-captain-page-back={name}
											density="compact"
											hierarchy="secondary"
											onClick={() => bring(key, rev)}
											pending={action.pending}
										>
											{t("bringBack")}
										</Button>
									)}
								</li>
							))}
						</ul>
					) : null}
				</section>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}
